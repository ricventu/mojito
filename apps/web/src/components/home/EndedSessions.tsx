import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { toast } from "sonner";
import type { SessionMeta } from "@mojito/shared";
import { ProjectGroupHeading } from "@/components/board/ProjectGroupHeading";
import { StateBadge } from "@/components/StateBadge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useRemoveSession } from "@/hooks/useRemoveSession";
import { useResume } from "@/hooks/useResume";
import { apiFetch } from "@/lib/api";
import { byProject, startedLabel, TODO_CAP } from "@/lib/board";
import { canResume, endLook } from "@/lib/endReason";
import { sessionHref } from "@/lib/host";
import { qk } from "@/lib/queryKeys";
import { sessionName } from "@/lib/sidebar";
import { cn } from "@/lib/utils";
import { ShowMore } from "./ShowMore";

/** How long "Remove all" waits for the confirming second tap. */
const CONFIRM_MS = 4000;

/**
 * An ended session: its name opens the ended terminal; Resume starts claude again on the same
 * conversation, Remove forgets it, with an Undo while its toast lasts (it sits one tap from Resume).
 * Its state is named only when the end was not the human's doing.
 */
function EndedRow({ session }: { session: SessionMeta }) {
  const navigate = useNavigate();
  const href = sessionHref(null, session.id);
  const remove = useRemoveSession();
  const resume = useResume(session.id, () => navigate(href));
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

/** One project's, the latest few first: a project with twenty must not push the next one off the screen. */
function EndedGroup({ project, sessions }: { project: string; sessions: SessionMeta[] }) {
  const [opened, setOpened] = useState(false);
  const shown = opened ? sessions : sessions.slice(0, TODO_CAP);
  const more = sessions.length - shown.length;
  return (
    <section aria-label={`Ended in ${project}`} className="flex flex-col gap-2">
      <ProjectGroupHeading project={project} count={sessions.length} />
      <ul className="overflow-hidden rounded-lg border bg-card">
        {shown.map((s) => (
          <EndedRow key={s.id} session={s} />
        ))}
      </ul>
      {more > 0 && <ShowMore count={more} onClick={() => setOpened(true)} />}
    </section>
  );
}

/**
 * The ended sessions, folded: open, under their projects (one is looked for by its project first:
 * as one list by date, 45 of them were impossible to search), newest first in each. Each can be
 * resumed or removed, and "Remove all" forgets every one, those behind "Show N more" too: two taps,
 * the second saying how many, since a removed session can no longer be resumed.
 */
export function EndedSessions({ ended }: { ended: SessionMeta[] }) {
  const qc = useQueryClient();
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!confirming) return;
    const timer = setTimeout(() => setConfirming(false), CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [confirming]);

  const removeAll = useMutation({
    mutationFn: async (ids: string[]) => {
      const results = await Promise.allSettled(
        ids.map((id) => apiFetch<unknown>(`/api/sessions/${encodeURIComponent(id)}`, { method: "DELETE" })),
      );
      return results.filter((r) => r.status === "rejected").length;
    },
    onSuccess: (failed, ids) => {
      if (failed > 0) toast.error(`${failed} of ${ids.length} sessions could not be removed`);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Remove failed"),
    onSettled: () => {
      setConfirming(false);
      return qc.invalidateQueries({ queryKey: qk.sessions });
    },
  });

  if (ended.length === 0) return null;
  return (
    <Collapsible className="group/ended">
      <CollapsibleTrigger className="flex min-h-8 items-center gap-1 rounded-sm text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-coarse:min-h-10">
        <ChevronRight size={16} className="shrink-0 transition-transform group-data-[state=open]/ended:rotate-90 motion-reduce:transition-none" />
        {ended.length} ended {ended.length === 1 ? "session" : "sessions"}
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-6 pt-2">
        {byProject(ended).map(({ project, sessions }) => (
          <EndedGroup key={project ?? ""} project={project ?? "General"} sessions={sessions} />
        ))}
        <Button
          variant={confirming ? "destructive" : "ghost"}
          size="sm"
          className={cn("self-end", !confirming && "text-muted-foreground")}
          disabled={removeAll.isPending}
          onClick={() => (confirming ? removeAll.mutate(ended.map((s) => s.id)) : setConfirming(true))}
        >
          <Trash2 size={14} />
          {confirming ? `Remove ${ended.length}?` : "Remove all"}
        </Button>
      </CollapsibleContent>
    </Collapsible>
  );
}
