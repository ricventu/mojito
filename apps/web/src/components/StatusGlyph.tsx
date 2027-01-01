import { cn } from "@/lib/utils";

/** How much of the ring is filled, and its colour: the further along, the fuller. */
const LOOK: Record<string, { part: number; className: string }> = {
  "In Progress": { part: 0.5, className: "text-progress" },
  "In Review": { part: 0.78, className: "text-review" },
};

const R = 2.5;
const ROUND = 2 * Math.PI * R;

/**
 * A ticket's Linear status as a ring: dashed for Backlog, empty for Todo (and a custom status), part filled
 * In Progress and In Review. A session's state is a solid dot, so the two never read alike. Decorative: the
 * caller names it.
 */
export function StatusGlyph({ status, className }: { status: string; className?: string }) {
  const look = LOOK[status];
  return (
    <svg aria-hidden width={14} height={14} viewBox="0 0 14 14" className={cn("shrink-0", look?.className ?? "text-muted-foreground", className)}>
      <circle cx={7} cy={7} r={5.75} fill="none" stroke="currentColor" strokeWidth={1.5} strokeDasharray={status === "Backlog" ? "2 1.9" : undefined} />
      {look && (
        // A stroke as wide as its circle is a pie: the filled part starts at twelve.
        <circle cx={7} cy={7} r={R / 1.25} fill="none" stroke="currentColor" strokeWidth={4} strokeDasharray={`${(ROUND / 1.25) * look.part} ${ROUND}`} transform="rotate(-90 7 7)" />
      )}
    </svg>
  );
}
