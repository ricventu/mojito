import { ArrowDownToLine, ArrowUpFromLine, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useGitSync } from "@/hooks/useGitSync";

export const GIT_OPS = [
  { op: "pull", label: "Pull", Icon: ArrowDownToLine },
  { op: "push", label: "Push", Icon: ArrowUpFromLine },
] as const;

/** A project's Pull and Push as buttons (the desk's rail); both wait on whichever runs. */
export function GitButtons({ project }: { project: string }) {
  const sync = useGitSync(project);
  return GIT_OPS.map(({ op, label, Icon }) => (
    <Button
      key={op}
      variant="ghost"
      size="icon-sm"
      aria-label={`${label} ${project}`}
      title={label}
      disabled={sync.isPending}
      onClick={() => sync.mutate(op)}
    >
      {sync.isPending && sync.variables === op ? <Loader2 size={16} className="animate-spin" /> : <Icon size={16} />}
    </Button>
  ));
}
