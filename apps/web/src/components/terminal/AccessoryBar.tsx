import { Fragment, useRef, type ReactNode } from "react";
import type { Terminal } from "@xterm/xterm";
import { Copy, Paperclip, SquarePen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTouchKeys } from "@/hooks/useTouchKeys";
import { ACCESSORY_SLOTS, slotsInOrder, type AccessorySlot } from "@/lib/terminal/accessoryKeys";
import { ATTACHMENT_ACCEPT } from "@/lib/terminal/attachments";
import { cn } from "@/lib/utils";

interface Props {
  term: Terminal | null;
  /** Open the composer. */
  onCompose(): void;
  /** The quick prompts button, drawn in its slot; null where there is none (a shell). */
  quickPrompts: ReactNode;
  /** Open the buffer copy overlay. */
  onCopy(): void;
  /** Files picked for claude. */
  onAttach(files: File[]): void;
  /** Is the mobile keyboard up? Then the bar's bottom edge is the keyboard's, not the home indicator's. */
  keyboardOpen: boolean;
}

/**
 * The touch key row under the terminal, in the human's order (Settings → Touch keys, RIC-659; the
 * shipped one is `ACCESSORY_SLOTS`'): the first ten or so never need a swipe — the row scrolls. Shown only on a coarse pointer; a desktop has a keyboard,
 * and pastes or drops its files on the terminal instead.
 *
 * Keys go through `term.input`, which fires `onData` exactly as a typed key does, so they
 * reach the pty by the same socket path. It pays the bottom safe-area inset itself —
 * except with the keyboard up, where paying it would spend rows on nothing.
 */
export function AccessoryBar({ term, onCompose, quickPrompts, onCopy, onAttach, keyboardOpen }: Props) {
  const picker = useRef<HTMLInputElement>(null);
  const { order } = useTouchKeys();

  const slot = (s: AccessorySlot) => {
    switch (s.kind) {
      case "compose":
        return (
          <Button
            key="compose"
            type="button"
            variant="outline"
            size="icon"
            className="shrink-0"
            aria-label="Compose"
            title="Compose (dictation, paste, moving the caret)"
            onClick={onCompose}
          >
            <SquarePen size={16} aria-hidden="true" />
          </Button>
        );
      case "prompts":
        return <Fragment key="prompts">{quickPrompts}</Fragment>;
      case "copy":
        return (
          <Button
            key="copy"
            type="button"
            variant="outline"
            size="icon"
            className="shrink-0"
            aria-label="Copy text"
            title="Copy text (long-press to copy)"
            onClick={onCopy}
          >
            <Copy size={16} aria-hidden="true" />
          </Button>
        );
      case "attach":
        return (
          <Button
            key="attach"
            type="button"
            variant="outline"
            size="icon"
            className="shrink-0"
            disabled={!term}
            aria-label="Attach file"
            title="Attach file (image or PDF)"
            onClick={() => picker.current?.click()}
          >
            <Paperclip size={16} aria-hidden="true" />
          </Button>
        );
      case "key":
        return (
          <Button
            key={s.label}
            type="button"
            variant="outline"
            disabled={!term}
            className="shrink-0 font-mono font-semibold"
            onClick={() => term?.input(s.bytes)}
          >
            {s.label}
          </Button>
        );
    }
  };

  return (
    <div
      className={cn(
        "hidden gap-1.5 overflow-x-auto border-t bg-background px-2 pt-2 pointer-coarse:flex",
        keyboardOpen ? "pb-2" : "pb-[calc(0.5rem+var(--sab))]",
      )}
    >
      {order ? (
        slotsInOrder(order).map(slot)
      ) : (
        // Until the order is known the row keeps its height (no pty re-fit) but shows no key to tap.
        <div aria-hidden="true" className="invisible flex gap-1.5">
          {ACCESSORY_SLOTS.map(slot)}
        </div>
      )}
      <input
        ref={picker}
        type="file"
        accept={ATTACHMENT_ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          onAttach(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
    </div>
  );
}
