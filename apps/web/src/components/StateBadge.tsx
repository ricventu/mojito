import { dotSaysState, stateLook, type Stateful } from "@/lib/sessionState";
import { cn } from "@/lib/utils";

/**
 * A session's state as one coloured word (`stateLook`), or as its dot alone when that says enough
 * (`dotSaysState`); a row that draws the dot itself leaves the badge out then. Only Needs you is a filled pill: the one
 * that asks something of the human, and a border on the others read as a button. An ended one's
 * tooltip says how it ended.
 */
export function StateBadge({ session, className }: { session: Stateful; className?: string }) {
  const look = stateLook(session);
  if (dotSaysState(session)) {
    return <span role="img" aria-label={look.word} className={cn("size-2 shrink-0 rounded-full", look.dot, className)} />;
  }
  const blocked = session.state === "needs-input";
  return (
    <span
      title={look.description}
      className={cn(
        "inline-flex max-w-full min-w-0 items-center gap-1 text-xs font-medium whitespace-nowrap",
        blocked && "rounded-full bg-attention px-2 py-0.5",
        look.text,
        className,
      )}
    >
      {look.word}
    </span>
  );
}
