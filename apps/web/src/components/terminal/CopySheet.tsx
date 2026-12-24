import { useLayoutEffect, useRef, useState } from "react";
import type { Terminal } from "@xterm/xterm";
import { Loader2, X } from "lucide-react";
import { MessageList } from "@/components/terminal/MessageList";
import { CENTRED_ON_WIDE_CLASS } from "@/components/sheets/styles";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { useMessages } from "@/hooks/useMessages";
import { messagesProblem } from "@/lib/terminal/messages";
import { bufferText } from "@/lib/terminal/terminalText";
import { cn } from "@/lib/utils";

interface Props {
  /** The peer the session lives on; null is this instance. */
  host: string | null;
  sessionId: string;
  /** A shell has no messages: its screen alone. */
  shell: boolean;
  /** The peer is offline: nothing is asked (the relay would answer 502). */
  offline: boolean;
  term: Terminal;
  open: boolean;
  onOpenChange(open: boolean): void;
}

type View = "messages" | "screen";
const VIEWS: { view: View; label: string }[] = [
  { view: "messages", label: "Messages" },
  { view: "screen", label: "Screen" },
];

/**
 * The terminal's own text, for what is no message (a tool's output, a dialog), on a surface iOS will
 * let you long-press and select from (`terminalText.ts` says why the terminal cannot be). A `<pre>`,
 * deliberately not a `<textarea>`: focusing one raises the keyboard.
 */
function ScreenText({ text }: { text: string }) {
  const body = useRef<HTMLPreElement>(null);
  // Open at the bottom: the newest output is what a copy is almost always after.
  useLayoutEffect(() => {
    const el = body.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);
  return (
    <pre
      ref={body}
      className={cn(
        "m-0 min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-3 pb-[max(1rem,var(--sab))] font-mono text-xs leading-[1.45] break-words whitespace-pre-wrap select-text",
        !text && "text-muted-foreground",
      )}
    >
      {text || "No text on screen"}
    </pre>
  );
}

function CopyContent({ host, sessionId, shell, offline, term }: Omit<Props, "open" | "onOpenChange">) {
  // Both views are snapshots of the moment the sheet opened: the pty keeps writing behind it, and
  // text that moves under a half-placed selection cannot be copied.
  const [screen] = useState(() => bufferText(term.buffer.active, term.cols));
  const messages = useMessages(host, sessionId, !shell && !offline);
  const [picked, setPicked] = useState<View>("messages");

  const problem = shell
    ? null
    : offline && !messages.data
      ? `${host} is offline`
      : messages.isFetching
        ? null
        : messages.error
          ? messagesProblem(messages.error, host)
          : messages.data?.messages.length === 0
            ? "No messages yet"
            : null;
  // Without messages the screen stands in for them, under the reason.
  const view = shell || problem !== null ? "screen" : picked;

  return (
    <>
      <div className="flex shrink-0 items-center gap-2 border-b py-2 pr-2 pl-4">
        <SheetTitle className="min-w-0 flex-1">Copy</SheetTitle>
        <SheetDescription className="sr-only">What claude said and what is on screen, as text to copy.</SheetDescription>
        {!shell && (
          <div role="group" aria-label="What to copy from" className="flex h-9 rounded-md border p-0.5 pointer-coarse:h-10">
            {VIEWS.map((v) => (
              <button
                key={v.view}
                type="button"
                aria-pressed={view === v.view}
                disabled={v.view === "messages" && offline && !messages.data}
                onClick={() => {
                  setPicked(v.view);
                  if (v.view === "messages" && problem !== null) void messages.refetch();
                }}
                className={cn(
                  "rounded-[5px] px-3 text-sm outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-focus disabled:opacity-50",
                  view === v.view ? "bg-secondary font-medium text-secondary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {v.label}
              </button>
            ))}
          </div>
        )}
        <SheetClose asChild>
          <Button variant="ghost" size="icon-sm" aria-label="Close">
            <X size={16} />
          </Button>
        </SheetClose>
      </div>
      {problem !== null && (
        <p role="status" className="shrink-0 border-b px-4 py-2 text-xs text-muted-foreground">
          {problem}. This is the text on screen.
        </p>
      )}
      {view === "screen" ? (
        <ScreenText text={screen} />
      ) : messages.data && !messages.isFetching ? (
        <MessageList {...messages.data} />
      ) : (
        <div role="status" aria-label="Reading the messages" className="flex flex-1 items-center justify-center text-muted-foreground">
          <Loader2 size={20} className="animate-spin" />
        </div>
      )}
    </>
  );
}

/**
 * The Copy key's sheet: claude's last messages as it wrote them, each and each code block copied
 * whole with a tap, or the screen's text. Over the terminal, never beside it: the pty keeps its size.
 */
export function CopySheet({ open, onOpenChange, ...content }: Props) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        className={cn("h-[92dvh] gap-0 overflow-hidden rounded-t-xl sm:h-[85dvh] sm:max-w-2xl", CENTRED_ON_WIDE_CLASS)}
        // Radix gives the focus back to what had it, often the terminal: on a touch screen that raises
        // the keyboard, and the pty is sized again.
        onCloseAutoFocus={(e) => {
          if (!window.matchMedia("(pointer: fine)").matches) e.preventDefault();
        }}
        // A tap on a toast ("Copied") is no tap outside.
        onInteractOutside={(e) => {
          const target = e.target instanceof Element ? e.target : null;
          if (target?.closest("[data-sonner-toaster]")) e.preventDefault();
        }}
      >
        <CopyContent {...content} />
      </SheetContent>
    </Sheet>
  );
}
