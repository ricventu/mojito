import { ChevronRight } from "lucide-react";
import type { PeerSnapshot } from "@mojito/shared";
import { ProjectGroupHeading } from "@/components/board/ProjectGroupHeading";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import type { BoardSession } from "@/lib/board";
import { sessionGroups } from "@/lib/homeSessions";
import { EndedList } from "./EndedList";

/** The ended sessions, folded: open, under their projects, newest first in each. */
export function EndedSessions({ ended, self, peers }: { ended: BoardSession[]; self: string; peers: PeerSnapshot[] }) {
  if (ended.length === 0) return null;
  return (
    <Collapsible className="group/ended">
      <CollapsibleTrigger className="flex min-h-8 items-center gap-1 rounded-sm text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-coarse:min-h-10">
        <ChevronRight size={16} className="shrink-0 transition-transform group-data-[state=open]/ended:rotate-90 motion-reduce:transition-none" />
        {ended.length} ended {ended.length === 1 ? "session" : "sessions"}
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-6 pt-2">
        {sessionGroups(ended, self, peers).map(({ project, machines }) => (
          <section key={project ?? ""} aria-label={`Ended in ${project ?? "General"}`} className="flex flex-col gap-2">
            <ProjectGroupHeading project={project ?? "General"} count={machines.reduce((n, m) => n + m.sessions.length, 0)} />
            <EndedList machines={machines} />
          </section>
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}
