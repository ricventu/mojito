import { Monitor } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The machine a session runs on, behind the icon the top bar's menu gives a machine: in the same
 * small grey as the project or the title beside it, the name alone read as more of that text.
 */
export function MachineName({ name, className }: { name: string; className?: string }) {
  return (
    <span className={cn("flex min-w-0 items-center gap-1 text-xs text-muted-foreground", className)}>
      <Monitor aria-hidden size={12} className="shrink-0" />
      <span className="min-w-0 truncate">{name}</span>
    </span>
  );
}
