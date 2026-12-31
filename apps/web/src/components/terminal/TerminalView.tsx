import { useEffect, useLayoutEffect, useRef } from "react";
import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import { SESSION_GONE_CODE, type NoteBody } from "@mojito/shared";
import { copyWithToast } from "@/components/terminal/copyWithToast";
import { claudeInputHeight } from "@/lib/terminal/claudeInput";
import { echoFilter, osc52Text } from "@/lib/terminal/copySelection";
import { dragHasFiles } from "@/lib/images";
import { pastedAttachments } from "@/lib/terminal/attachments";
import { terminalKeyHandler } from "@/lib/terminal/keyHandler";
import { terminalLinkProvider, type PickedLink } from "@/lib/terminal/links";
import { xtermThinksItIsNode } from "@/lib/terminal/platform";
import { syncGeometry } from "@/lib/terminal/terminalFit";
import { noteFromSelection } from "@/lib/notes";
import { terminalOptions } from "@/lib/terminal/terminalOptions";
import { computeTouchScroll, wheelSequences } from "@/lib/terminal/touchScroll";
import { ptyPath } from "@/lib/host";
import { getToken } from "@/lib/token";

const RECONNECT_MS = 1500;
const encoder = new TextEncoder();

function ptyUrl(host: string | null, sessionId: string): string {
  const scheme = window.location.protocol === "https:" ? "wss" : "ws";
  return `${scheme}://${window.location.host}${ptyPath(host, sessionId)}?token=${encodeURIComponent(getToken())}`;
}

interface Props {
  /** The peer the session lives on (reached through this server's relay); null is this instance. */
  host: string | null;
  sessionId: string;
  /** Is the mobile keyboard up? (`useKeyboardOpen`) — the terminal keeps its rows while it is. */
  keyboardOpen: boolean;
  /** The tmux session is gone for good (close code `SESSION_GONE_CODE`); nothing is retried after it. */
  onExit(): void;
  /** The live `Terminal` once it exists, `null` when it is torn down (the keys, composer and copy overlay drive it). */
  onReady?(term: Terminal | null): void;
  /** Files pasted or dropped on the terminal, for claude (`attachments.ts`). */
  onFiles?(files: File[]): void;
  /** Are markdown paths links? Off, they are plain text (`links.ts`); image paths always are. */
  docLinks: boolean;
  /** A clicked or tapped link, with the pointer's position: the page offers Open / Keep / Copy. */
  onLink(link: PickedLink): void;
  /** Keeps a selection as a note; set only where notes are reachable. The "Copied" toast then offers Keep. */
  onKeepText?(body: NoteBody): void;
}

/**
 * The browser terminal: xterm (DOM renderer) attached to `/ws/pty/<id>` (a peer's through the relay, `/ws/peers/<name>/pty/<id>`). Keystrokes go
 * out as binary frames, the geometry as `{resize:{cols,rows}}` — on every (re)connect
 * unconditionally and on every change of the box, through `syncGeometry` (RIC-258). Any
 * close but `SESSION_GONE_CODE` reconnects every 1.5s while mounted. The terminal is
 * anchored to the bottom of its box, so rows the keyboard costs come off the top and
 * claude's input line stays on screen.
 */
export function TerminalView({ host, sessionId, keyboardOpen, onExit, onReady, onFiles, docLinks, onLink, onKeepText }: Props) {
  const holder = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  // Read by the geometry pass, so it must be current within the commit that changed it —
  // before the ResizeObserver reports the box that commit produced.
  const kbdRef = useRef(keyboardOpen);
  const syncRef = useRef<() => void>(() => {});
  const onExitRef = useRef(onExit);
  const onReadyRef = useRef(onReady);
  const onFilesRef = useRef(onFiles);
  const docLinksRef = useRef(docLinks);
  const onLinkRef = useRef(onLink);
  const onKeepTextRef = useRef(onKeepText);
  useLayoutEffect(() => {
    kbdRef.current = keyboardOpen;
    onExitRef.current = onExit;
    onReadyRef.current = onReady;
    onFilesRef.current = onFiles;
    docLinksRef.current = docLinks;
    onLinkRef.current = onLink;
    onKeepTextRef.current = onKeepText;
  });

  useEffect(() => {
    // StrictMode mounts, tears down and remounts this effect in one macrotask. xterm's
    // Viewport (built by `term.open`) arms a `setTimeout` that `dispose` does not cancel,
    // and it throws when it fires on a disposed renderer — so the whole setup waits a
    // macrotask, and the transient mount cancels before any terminal exists.
    let torn = false;
    let teardown: (() => void) | null = null;

    const start = () => {
      if (torn || !holder.current) return;
      const el = holder.current;
      const term = new Terminal(terminalOptions());
      // Vite leaves xterm's platform detection alone (see platform.ts); this says so loudly
      // in dev if a dependency ever starts shimming `process` and breaks the Option key.
      if (import.meta.env.DEV && xtermThinksItIsNode()) {
        console.warn("xterm thinks it is running in node: Option-key composition is broken on a Mac");
      }
      const fit = new FitAddon();
      term.loadAddon(fit);
      // http(s) URLs, markdown paths and image paths are links, joined across the rows claude
      // wrapped them over, which WebLinksAddon cannot do against tmux (links.ts). A click or tap
      // hands the link up with the pointer's position; the page decides what it does.
      const links = term.registerLinkProvider(
        terminalLinkProvider(term, () => ({
          docs: docLinksRef.current,
          images: true,
          pick: (link) => onLinkRef.current(link),
        })),
      );
      term.open(el);
      fit.fit();
      termRef.current = term;
      onReadyRef.current?.(term);

      // send() on a CONNECTING socket throws; every write goes through this guard.
      const sendBytes = (data: string) => {
        if (wsRef.current?.readyState === WebSocket.OPEN) wsRef.current.send(encoder.encode(data));
      };
      const sendResize = () => {
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ resize: { cols: term.cols, rows: term.rows } }));
        }
      };
      const sync = () => {
        syncGeometry({
          keyboardOpen: kbdRef.current,
          propose: () => fit.proposeDimensions(),
          refit: () => fit.fit(),
          send: sendResize,
        });
      };
      syncRef.current = sync;

      // Shift+Enter is claude's newline, sent as LF (keyHandler.ts).
      term.attachCustomKeyEventHandler(terminalKeyHandler(sendBytes));
      const onData = term.onData(sendBytes);

      // Both mouse selections reach the clipboard here (copySelection.ts): claude's own,
      // which it sends as an OSC 52, and xterm's Shift/Option one, copied on release
      // because the next mouse move would clear it — on window, after xterm's own
      // document-level mouseup has finalized it.
      // The toast offers Keep when notes are reachable and the selection can be a note.
      const copySelected = (text: string) => {
        const onKeep = onKeepTextRef.current;
        const note = onKeep ? noteFromSelection(text) : null;
        copyWithToast(text, { keep: onKeep && note ? () => onKeep(note) : undefined });
      };
      const freshCopy = echoFilter(500);
      const onOsc52 = term.parser.registerOscHandler(52, (data) => {
        const text = osc52Text(data);
        if (text && freshCopy(text, Date.now())) copySelected(text);
        return true;
      });
      let selectionChanged = false;
      const onSelection = term.onSelectionChange(() => {
        selectionChanged = true;
      });
      const onMouseUp = () => {
        if (!selectionChanged) return;
        selectionChanged = false;
        const text = term.getSelection();
        if (text) copySelected(text);
      };
      window.addEventListener("mouseup", onMouseUp);

      let closed = false;
      let retry: ReturnType<typeof setTimeout> | undefined;
      const connect = () => {
        const ws = new WebSocket(ptyUrl(host, sessionId));
        ws.binaryType = "arraybuffer";
        wsRef.current = ws;
        // Unconditional: the server attaches at 80x24 and this is the only thing that
        // corrects it, keyboard up or not (RIC-258).
        ws.onopen = () => {
          if (!closed) sync();
        };
        ws.onmessage = (m) => {
          if (!closed) term.write(typeof m.data === "string" ? m.data : new Uint8Array(m.data as ArrayBuffer));
        };
        ws.onclose = (ev) => {
          if (closed) return;
          if (ev.code === SESSION_GONE_CODE) {
            onExitRef.current();
            return;
          }
          retry = setTimeout(connect, RECONNECT_MS);
        };
      };
      connect();

      // How much of the terminal's foot is claude's input box, for the toasts to stay above it
      // (App.tsx). Touch screens only: a desktop's toasts sit in a corner.
      const root = document.documentElement;
      let inputHeight = 0;
      const publishInput = () => {
        const height = claudeInputHeight(term.buffer.active, {
          rowHeight: (term.element?.clientHeight ?? 0) / term.rows,
          visible: el.clientHeight,
        });
        if (height === inputHeight) return;
        inputHeight = height;
        root.style.setProperty("--claude-input", `${height}px`);
      };
      const onRender = window.matchMedia("(pointer: coarse)").matches ? term.onRender(publishInput) : null;

      // Every box change — window resize, the keyboard's band, the header coming and
      // going — lands here. The xterm element is absolutely positioned, so fitting it
      // never resizes the observed box back.
      const observer = new ResizeObserver(() => {
        sync();
        term.scrollToBottom();
        if (onRender) publishInput();
      });
      observer.observe(el);

      teardown = () => {
        closed = true;
        clearTimeout(retry);
        observer.disconnect();
        onData.dispose();
        onSelection.dispose();
        onOsc52.dispose();
        onRender?.dispose();
        root.style.removeProperty("--claude-input");
        links.dispose();
        window.removeEventListener("mouseup", onMouseUp);
        wsRef.current?.close();
        wsRef.current = null;
        syncRef.current = () => {};
        onReadyRef.current?.(null);
        term.dispose();
        termRef.current = null;
      };
    };

    const startTimer = setTimeout(start, 0);
    return () => {
      torn = true;
      clearTimeout(startTimer);
      teardown?.();
    };
  }, [host, sessionId]);

  // The header unmounts while the keyboard is up; publish the geometry either way.
  useEffect(() => {
    syncRef.current();
    termRef.current?.scrollToBottom();
  }, [keyboardOpen]);

  // The terminal replaces the page: nothing behind it may pan or bounce.
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prev = { html: html.style.overflow, body: body.style.overflow, overscroll: body.style.overscrollBehavior };
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    body.style.overscrollBehavior = "none";
    return () => {
      html.style.overflow = prev.html;
      body.style.overflow = prev.body;
      body.style.overscrollBehavior = prev.overscroll;
    };
  }, []);

  // Touch scroll. claude's TUI runs in the alternate buffer, which has no scrollback, so a
  // drag is forwarded as SGR mouse-wheel events — what a trackpad would send — and only
  // while the foreground app has mouse tracking on; otherwise the bytes would arrive as
  // keystrokes. Capture phase + stopPropagation keep xterm's handler and the page pan out.
  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    let lastY = 0;
    let acc = 0;
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      lastY = e.touches[0].clientY;
      acc = 0;
      e.stopPropagation();
    };
    const onMove = (e: TouchEvent) => {
      const term = termRef.current;
      if (!term || e.touches.length !== 1) return;
      const y = e.touches[0].clientY;
      acc += lastY - y;
      lastY = y;
      // The terminal, not its box: with the keyboard up the terminal is taller than the
      // box it is anchored in, and the box would overstate a row's height.
      const termHeight = term.element?.clientHeight ?? el.clientHeight;
      const rowHeightPx = term.rows > 0 ? termHeight / term.rows : 0;
      const { lines, remainderPx } = computeTouchScroll(acc, rowHeightPx);
      if (lines !== 0 && term.modes.mouseTrackingMode !== "none") {
        const seq = wheelSequences(lines);
        if (seq && wsRef.current?.readyState === WebSocket.OPEN) wsRef.current.send(encoder.encode(seq));
        acc = remainderPx;
      }
      e.stopPropagation();
      e.preventDefault();
    };
    el.addEventListener("touchstart", onStart, { passive: true, capture: true });
    el.addEventListener("touchmove", onMove, { passive: false, capture: true });
    return () => {
      el.removeEventListener("touchstart", onStart, { capture: true });
      el.removeEventListener("touchmove", onMove, { capture: true });
    };
  }, []);

  // Files pasted or dropped here go to claude by path (attachments.ts): xterm would paste
  // nothing of them. The paste listener is the holder's capture phase, so xterm's own, on its
  // textarea inside, never sees a file paste — and still gets every paste with text.
  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    const onPaste = (e: ClipboardEvent) => {
      const files = e.clipboardData ? pastedAttachments(e.clipboardData) : [];
      if (files.length === 0) return;
      e.preventDefault();
      e.stopPropagation();
      onFilesRef.current?.(files);
    };
    // A drop only fires where dragover was cancelled; and a file dropped there must not
    // become the page the browser navigates to.
    const onDragOver = (e: DragEvent) => {
      if (dragHasFiles(e.dataTransfer?.types)) e.preventDefault();
    };
    const onDrop = (e: DragEvent) => {
      if (!e.dataTransfer) return;
      e.preventDefault();
      const files = Array.from(e.dataTransfer.files);
      if (files.length > 0) onFilesRef.current?.(files);
    };
    el.addEventListener("paste", onPaste, { capture: true });
    el.addEventListener("dragover", onDragOver);
    el.addEventListener("drop", onDrop);
    return () => {
      el.removeEventListener("paste", onPaste, { capture: true });
      el.removeEventListener("dragover", onDragOver);
      el.removeEventListener("drop", onDrop);
    };
  }, []);

  return (
    <div
      ref={holder}
      className="relative min-h-0 flex-1 overflow-hidden bg-[#08090a] [&_.xterm]:absolute [&_.xterm]:inset-x-0 [&_.xterm]:bottom-0 [&_.xterm]:touch-none"
    />
  );
}
