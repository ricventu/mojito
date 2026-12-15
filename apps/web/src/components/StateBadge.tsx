import { stateLook, type Stateful } from "@/lib/sessionState";
import { cn } from "@/lib/utils";

/**
 * A session's state as one coloured word (`stateLook`). Only Needs you is a filled pill: the one
 * that asks something of the human, and a border on the others read as a button. An ended one's
 * tooltip says how it ended. `host`, when given, follows the state muted (`Working · mac`).
 */
export function StateBadge({ session, host, className }: { session: Stateful; host?: string | null; className?: string }) {
  const look = stateLook(session);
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
      {host && <span className={cn("truncate font-normal", !blocked && "text-muted-foreground")}>· {host}</span>}
    </span>
  );
}
