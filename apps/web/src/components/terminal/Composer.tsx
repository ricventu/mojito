import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { flushSync } from "react-dom";
import type { Terminal } from "@xterm/xterm";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { dragHasFiles } from "@/lib/images";
import { insertIntoDraft } from "@/lib/quickPrompts";
import { pastedAttachments } from "@/lib/terminal/attachments";
import { composerHeight } from "@/lib/terminal/composerHeight";

/** Grow to five lines, then scroll: the field grows into the terminal's box. */
const MAX_LINES = 5;

/** What the page asks of an open composer: a quick prompt picked meanwhile goes into its draft, or is made of it. */
export interface ComposerHandle {
  insert(text: string): void;
  focus(): void;
  draft(): string;
}

interface Props {
  ref?: Ref<ComposerHandle>;
  term: Terminal;
  onClose(): void;
  /** Files pasted or dropped on the field: uploaded and sent to claude, as the paperclip does. */
  onAttach(files: File[]): void;
}

/**
 * A real `<textarea>` to write in, injected into the terminal through xterm's own paste
 * path. The terminal is not a text field — xterm's hidden helper textarea is one cell
 * wide, cleared on Enter/Ctrl-C/blur, and never reconciled with what the pty holds — so
 * iOS's "Paste" is missing, the space-hold caret trackpad slides a caret around a
 * scratch buffer and sends nothing, and dictation arrives twice. In a plain textarea all
 * three work natively, and a dictated prompt can be read back before it reaches claude.
 * Not a paste box: do not simplify it into one.
 *
 * Inserting sends no CR: a dictation mangles names and code tokens, so the review step
 * is claude's own input line, one `⏎` away in the bar.
 *
 * It is also where a phone pastes an image (RIC-644): the terminal offers no Paste. A paste
 * with files and no text (`pastedAttachments`), or a drop of files, goes to `onAttach` — their
 * paths reach claude at once — and the field stays open with its draft, which Insert then adds
 * after them. The path never enters the draft: inside other text, claude may not take it as an
 * image.
 */
export function Composer({ ref, term, onClose, onAttach }: Props) {
  const [draft, setDraft] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);

  // Size the field to its content. Runs on every change, since a dictated phrase lands
  // as one change and would otherwise stay clipped to the height the field opened at.
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    // Collapse first: `scrollHeight` never reports less than the height already pinned.
    el.style.height = "auto";
    const style = getComputedStyle(el);
    const px = (v: string) => parseFloat(v) || 0;
    const height = composerHeight({
      scrollHeight: el.scrollHeight,
      // Not `px()`: a "normal" line-height must stay NaN so composerHeight declines.
      lineHeight: parseFloat(style.lineHeight),
      verticalPadding: px(style.paddingTop) + px(style.paddingBottom),
      verticalBorder: px(style.borderTopWidth) + px(style.borderBottomWidth),
      maxLines: MAX_LINES,
    });
    // "" hands the box back to the CSS min-height.
    el.style.height = height === null ? "" : `${height}px`;
  }, [draft]);

  // The field keeps its selection while a menu has the focus.
  useImperativeHandle(ref, () => ({
    insert: (text) => {
      const el = input.current;
      if (!el) return;
      const next = insertIntoDraft(el.value, el.selectionStart, el.selectionEnd, text);
      // Written to the field now, as React's write moves the caret to the end.
      flushSync(() => setDraft(next.draft));
      el.setSelectionRange(next.caret, next.caret);
    },
    focus: () => input.current?.focus(),
    draft: () => input.current?.value ?? "",
  }));

  const insert = () => {
    // Whitespace-only is a no-op that keeps the field open; a real insert is verbatim.
    if (draft.trim().length === 0) return;
    term.paste(draft);
    setDraft("");
    onClose();
  };

  return (
    <div className="flex items-end gap-1.5 border-t bg-background p-2">
      {/* autoFocus: ready for the dictation key, a long-press → Paste, or a caret drag.
          `field-sizing-fixed` and the explicit `leading-5` after the font: the height is
          pinned from JS, which reads the line-height back (a "normal" one is not a number). */}
      <Textarea
        autoFocus
        ref={input}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onPaste={(e) => {
          const files = pastedAttachments(e.clipboardData);
          if (files.length === 0) return;
          e.preventDefault();
          onAttach(files);
        }}
        onDragOver={(e) => {
          if (dragHasFiles(e.dataTransfer.types)) e.preventDefault();
        }}
        onDrop={(e) => {
          const files = Array.from(e.dataTransfer.files);
          if (files.length === 0) return;
          e.preventDefault();
          onAttach(files);
        }}
        placeholder="Dictate, paste or type, then Insert"
        className="field-sizing-fixed min-h-10 min-w-0 flex-1 resize-none overflow-y-auto leading-5"
      />
      <Button type="button" onClick={insert}>
        Insert
      </Button>
      <Button type="button" variant="outline" size="icon" aria-label="Close" onClick={onClose}>
        <X size={16} aria-hidden="true" />
      </Button>
    </div>
  );
}
