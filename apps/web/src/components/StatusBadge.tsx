import { Badge } from "@/components/ui/badge";

const NEUTRAL = "bg-secondary text-secondary-foreground hover:bg-secondary/80 dark:bg-secondary dark:hover:bg-secondary/80";

/**
 * Filled tints, so a status never reads as a label (a name after a dot) or as a session state (a dot, or
 * amber/red when it calls for attention). Violet and blue (the `review`/`progress` tokens of
 * `index.css`) because emerald, sky, amber and red mean a session's state. Literal class names:
 * Tailwind only generates what it finds in the source.
 */
const LOOK: Record<string, string> = {
  "In Review":
    "bg-review-fill/15 text-review hover:bg-review-fill/25 dark:bg-review-fill/25 dark:hover:bg-review-fill/35",
  "In Progress":
    "bg-progress-fill/15 text-progress hover:bg-progress-fill/25 dark:bg-progress-fill/25 dark:hover:bg-progress-fill/35",
};

/** The colour of a Linear status; Todo, Backlog and any custom status stay neutral. */
export const statusClass = (status: string): string => LOOK[status] ?? NEUTRAL;

/** A ticket's Linear status as a coloured pill. */
export function StatusBadge({ status }: { status: string }) {
  return <Badge className={statusClass(status)}>{status}</Badge>;
}
