import { ChevronRight } from "lucide-react";
import type { DockerContainer } from "@mojito/shared";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { countLabel, stackActions, stackSummary, type DockerStack } from "@/lib/docker";
import { cn } from "@/lib/utils";
import { ContainerRow } from "./ContainerRow";
import { DockerActions } from "./DockerActions";

interface Props {
  host: string | null;
  stack: DockerStack;
  all: DockerContainer[];
}

/** A stack, closed by default: its counts and actions; open, the folder it came from and its containers. */
export function StackRow({ host, stack, all }: Props) {
  return (
    <Collapsible asChild>
      <li className="border-b last:border-b-0">
        <div className="flex items-center gap-1 py-1.5 pr-1">
          <CollapsibleTrigger className="group flex min-w-0 flex-1 items-center gap-2 rounded-md py-1.5 pl-1 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <ChevronRight size={16} className="shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-90" />
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-sm font-semibold">{stack.name}</span>
              <span className={cn("text-xs", stack.live > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground")}>
                {stackSummary(stack)}
              </span>
            </span>
          </CollapsibleTrigger>
          <DockerActions
            host={host}
            target={{ kind: "stack", name: stack.name }}
            label={stack.name}
            actions={stackActions(stack)}
            targets={stack.containers}
            all={all}
            detail={countLabel(stack.containers.length)}
          />
        </div>
        <CollapsibleContent className="pb-2 pl-6">
          {stack.workdir && <p className="pb-1 pl-3 font-mono text-xs wrap-anywhere text-muted-foreground">{stack.workdir}</p>}
          <ul className="divide-y">
            {stack.containers.map((c) => (
              <ContainerRow key={c.id} host={host} container={c} all={all} />
            ))}
          </ul>
        </CollapsibleContent>
      </li>
    </Collapsible>
  );
}
