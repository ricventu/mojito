import { Ellipsis, OctagonAlert } from "lucide-react";
import { cn } from "@/lib/utils";

/** Filled bars for High, Medium and Low; the rest stay as faint slots so Low still reads as a scale. */
const BARS: Record<number, number> = { 2: 3, 3: 2, 4: 1 };

/**
 * Linear's priority as a small mark: Urgent an alert (in the foreground colour), High/Medium/Low
 * three signal bars with 3/2/1 filled (lucide's own Low is one 2px bar, which read as a stray dot),
 * No priority a dashed ellipsis. Neutral on purpose — emerald, sky, amber and red mean a session's
 * state. Decorative: the caller names it.
 */
export function PriorityIcon({ priority, size = 12, className }: { priority: number; size?: number; className?: string }) {
  if (priority === 1) return <OctagonAlert aria-hidden size={size} className={cn("shrink-0 text-foreground", className)} />;
  const filled = BARS[priority];
  if (filled === undefined) return <Ellipsis aria-hidden size={size} className={cn("shrink-0 text-muted-foreground", className)} />;
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 12 12" className={cn("shrink-0 text-muted-foreground", className)}>
      {[0, 1, 2].map((i) => (
        <rect
          key={i}
          x={1 + i * 3.75}
          y={8 - i * 3}
          width={2.5}
          height={3 + i * 3}
          rx={0.75}
          fill="currentColor"
          opacity={i < filled ? 1 : 0.3}
        />
      ))}
    </svg>
  );
}
