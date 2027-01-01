import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ArrowUp, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useReply } from "@/hooks/useReply";
import { keepReplyDraft, REPLY_MAX, replyDraft } from "@/lib/reply";

interface Props {
  host: string | null;
  sessionId: string;
  /** The row's `looseKey`, which its draft is kept under. */
  draftKey: string;
  /** Who it answers, for a screen reader. */
  name: string;
  /** Opened by a tap on Reply, rather than always there (a phone). */
  autoFocus?: boolean;
  onClose?: () => void;
}

/**
 * Answers claude from the list. Enter sends with a keyboard, Shift-Enter is a line; on a touch screen Return is a
 * line, as in any chat there, and Send sends. What is typed survives the row: claude may start a turn of
 * its own meanwhile.
 */
export function ReplyField({ host, sessionId, draftKey, name, autoFocus, onClose }: Props) {
  const [text, setText] = useState(() => replyDraft(draftKey));
  const type = (next: string) => {
    setText(next);
    keepReplyDraft(draftKey, next);
  };
  const reply = useReply(host, sessionId, () => {
    type("");
    onClose?.();
  });
  const form = useRef<HTMLFormElement>(null);
  // Opened at the list's foot, it would be cut by the window's edge.
  useEffect(() => {
    if (autoFocus) form.current?.scrollIntoView({ block: "nearest" });
  }, [autoFocus]);
  const ready = text.trim() !== "" && !reply.isPending;
  const send = () => ready && reply.mutate(text);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") onClose?.();
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    if (!e.metaKey && !e.ctrlKey && !window.matchMedia("(pointer: fine)").matches) return;
    e.preventDefault();
    send();
  };

  return (
    <form
      ref={form}
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
      className="relative z-10 flex scroll-my-3 items-end gap-1 rounded-md border border-input bg-background p-1 transition-[border-color,box-shadow] duration-150 focus-within:border-ring focus-within:ring-[3px] focus-within:ring-focus"
    >
      <textarea
        autoFocus={autoFocus}
        data-reply=""
        rows={1}
        maxLength={REPLY_MAX}
        aria-label={`Reply to ${name}`}
        placeholder="Reply…"
        value={text}
        // Read-only, not disabled, while it is sent: disabled, it would drop the phone's keyboard.
        readOnly={reply.isPending}
        onChange={(e) => type(e.target.value)}
        onKeyDown={onKeyDown}
        // 16px on a touch screen: iOS zooms the page into any smaller field.
        className="field-sizing-content max-h-40 min-h-7 min-w-0 flex-1 resize-none bg-transparent px-2 py-1 text-base leading-5 outline-none placeholder:text-muted-foreground pointer-coarse:min-h-10 pointer-coarse:py-2.5 lg:text-sm"
      />
      <Button
        type="submit"
        size="icon-sm"
        variant={ready ? "default" : "ghost"}
        aria-label="Send"
        disabled={!ready}
        className="size-7 shrink-0 pointer-coarse:size-10"
      >
        {reply.isPending ? <Loader2 className="animate-spin" /> : <ArrowUp />}
      </Button>
    </form>
  );
}
