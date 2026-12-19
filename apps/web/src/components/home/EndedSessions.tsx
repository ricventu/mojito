import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { toast } from "sonner";
import type { PeerSnapshot } from "@mojito/shared";
import { ProjectGroupHeading } from "@/components/board/ProjectGroupHeading";
import { StateBadge } from "@/components/StateBadge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { forgetSession, useRemoveSession } from "@/hooks/useRemoveSession";
import { useResume } from "@/hooks/useResume";
import { looseKey, startedLabel, TODO_CAP, type BoardSession } from "@/lib/board";
import { endedActionError, removeAllLabel } from "@/lib/endedSessions";
import { canResume, endLook } from "@/lib/endReason";
import { sessionGroups, type MachineGroup } from "@/lib/homeSessions";
import { sessionHref } from "@/lib/host";
import { qk } from "@/lib/queryKeys";
import { sessionName } from "@/lib/sidebar";
import { cn } from "@/lib/utils";
import { ShowMore } from "./ShowMore";

/** How long "Remove all" waits for the confirming second tap. */
const CONFIRM_MS = 4000;

/**
 * An ended session: its name opens the ended terminal; Resume starts claude again on the same
 * conversation, Remove forgets it, both on the node it ran on, with an Undo while its toast lasts (it sits one tap from Resume).
 * Its state is named only when the end was not the human's doing.
 */
function EndedRow({ session }: { session: BoardSession }) {
  const navigate = useNavigate();
  const host = session.host ?? null;
  const href = sessionHref(host, session.id);
  const remove = useRemoveSession();
  const resume = useResume(host, session.id, () => navigate(href));
  const isTicket = session.kind === "ticket" && session.ticket !== null;
  return (
    <li className="flex items-center gap-1 border-b pr-1 last:border-b-0">
      <Link
        to={href}
        className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3 py-2 outline-none hover:bg-accent/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      >
        <span className={cn("min-w-0 truncate text-sm font-medium", isTicket && "font-mono")}>
          {isTicket ? session.ticket : sessionName(session)}
        </span>
        <span className="flex min-w-0 items-baseline gap-2 text-xs text-muted-foreground">
          <span className="shrink-0">{startedLabel(session.createdAt)}</span>
          {endLook(session.endReason).abnormal && <StateBadge session={session} className="shrink-0" />}
        </span>
      </Link>
      {canResume(session) && (
        <Button
          variant="ghost"
          size="sm"
          className="shrink-0 text-muted-foreground pointer-coarse:min-w-10"
          disabled={resume.isPending}
          aria-label="Resume"
          title="Resume"
          onClick={() => resume.mutate()}
        >
          <RotateCcw size={14} />
          <span className="max-sm:hidden">Resume</span>
        </Button>
      )}
      <Button
        variant="ghost"
        size="sm"
        className="shrink-0 text-muted-foreground pointer-coarse:min-w-10"
        aria-label="Remove"
        title="Remove"
        onClick={() => remove(session)}
      >
        <Trash2 size={14} />
        <span className="max-sm:hidden">Remove</span>
      </Button>
    </li>
  );
}

/** One machine's in a project, the latest few first: twenty must not push the next ones off the screen. */
function EndedMachine({ machine, sessions }: MachineGroup) {
  const [opened, setOpened] = useState(false);
  const shown = opened ? sessions : sessions.slice(0, TODO_CAP);
  const more = sessions.length - shown.length;
  return (
    <div className="flex flex-col gap-1.5">
      {machine && <h5 className="truncate text-xs text-muted-foreground">{machine}</h5>}
      <ul className="overflow-hidden rounded-lg border bg-card">
        {shown.map((s) => (
          <EndedRow key={looseKey(s)} session={s} />
        ))}
      </ul>
      {more > 0 && <ShowMore count={more} onClick={() => setOpened(true)} />}
    </div>
  );
}

/**
 * The ended sessions, folded: open, under their projects (one is looked for by its project first:
 * as one list by date, 45 of them were impossible to search), in it under the machine they ran on,
 * newest first in each. Each can be resumed or removed, and "Remove all" forgets every one, the
 * peers' and those behind "Show N more" too: two taps, the second saying how many and where, since a
 * removed session can no longer be resumed.
 */
export function EndedSessions({ ended, self, peers }: { ended: BoardSession[]; self: string; peers: PeerSnapshot[] }) {
  const qc = useQueryClient();
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!confirming) return;
    const timer = setTimeout(() => setConfirming(false), CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [confirming]);

  const removeAll = useMutation({
    mutationFn: async (sessions: BoardSession[]) => {
      const results = await Promise.allSettled(sessions.map((s) => forgetSession(qc, s)));
      return results.flatMap((r, i) => (r.status === "rejected" ? [endedActionError(r.reason, sessions[i].host ?? null)] : []));
    },
    onSuccess: (failures, sessions) => {
      if (failures.length === 0) return;
      toast.error(`${failures.length} of ${sessions.length} sessions could not be removed: ${failures[0]}`);
      void qc.invalidateQueries({ queryKey: qk.sessions });
      void qc.invalidateQueries({ queryKey: qk.peers });
    },
    onSettled: () => setConfirming(false),
  });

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
            {machines.map((m) => (
              <EndedMachine key={m.machine ?? ""} {...m} />
            ))}
          </section>
        ))}
        <Button
          variant={confirming ? "destructive" : "ghost"}
          size="sm"
          className={cn("self-end", !confirming && "text-muted-foreground")}
          disabled={removeAll.isPending}
          onClick={() => (confirming ? removeAll.mutate(ended) : setConfirming(true))}
        >
          <Trash2 size={14} />
          {confirming ? removeAllLabel(ended) : "Remove all"}
        </Button>
      </CollapsibleContent>
    </Collapsible>
  );
}
