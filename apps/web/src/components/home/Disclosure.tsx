import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** What opens a closed part of a project (its ended sessions, its backlog), saying how much is in it. */
export function Disclosure({ open, onToggle, children }: { open: boolean; onToggle: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className="flex min-h-8 items-center gap-1 self-start rounded-sm text-sm text-muted-foreground tabular-nums outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-coarse:min-h-10"
    >
      <ChevronRight size={16} className={cn("shrink-0 transition-transform motion-reduce:transition-none", open && "rotate-90")} />
      {children}
    </button>
  );
}
