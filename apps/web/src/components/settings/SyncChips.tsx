import { cn } from "@/lib/utils";
import { syncChip, type SyncCell } from "@/lib/commandSync";

const TONE = { plain: "text-muted-foreground", warning: "text-warning", dim: "text-muted-foreground opacity-60" } as const;

/** A command's state on each node, one chip per host (this node first). */
export function SyncChips({ cells, now, className }: { cells: SyncCell[]; now: Date; className?: string }) {
  return (
    <span className={cn("flex flex-wrap gap-x-3 gap-y-0.5", className)}>
      {cells.map((cell) => {
        const chip = syncChip(cell, now);
        return (
          <span key={cell.host ?? ""} className={cn("text-xs whitespace-nowrap", TONE[chip.tone])}>
            {chip.text}
          </span>
        );
      })}
    </span>
  );
}
