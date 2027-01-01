import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import type { Command, TicketSummary } from "@mojito/shared";
import { RunCommandSheet } from "@/components/sheets/RunCommandSheet";
import { Button } from "@/components/ui/button";
import { useBoardFilters } from "@/hooks/useBoardFilters";
import { useFolds } from "@/hooks/useFolds";
import { useQuickDone } from "@/hooks/useQuickDone";
import { useTasks } from "@/hooks/useTasks";
import { isEditable, keyboardTaken } from "@/hooks/useShortcuts";
import { useWork } from "@/hooks/useWork";
import { capsTodo, linearBanner, looseKey, refreshBanner, type BoardSession } from "@/lib/board";
import { isFiltered, NO_FILTERS } from "@/lib/filters";
import { machineOf, offlineLine, ticketTitle } from "@/lib/homeSessions";
import { pickProject } from "@/lib/projectLine";
import { isCurrent, type CurrentSession } from "@/lib/sidebar";
import { ticketHref } from "@/lib/ticketHref";
import type { WorkGroup } from "@/lib/workList";
import { Disclosure } from "./Disclosure";
import { ListHeader } from "./ListHeader";
import { Banner, errorText, LoadError } from "./notices";
import { ProjectGroup } from "./ProjectGroup";
import { SessionRow } from "./SessionRow";
import { TaskStrip } from "./TaskStrip";
import { TicketRow } from "./TicketRow";

interface Props {
  /** What is open beside the list. */
  session?: CurrentSession;
  ticket?: string;
  wide: boolean;
  onHide?: () => void;
}

/**
 * All the work there is, one row each, by project: every live session, here and on the peers, and every ticket
 * nobody is on. Sessions and tickets load and fail apart: a Linear that does not answer must not hide an
 * agent waiting for a reply.
 */
export function WorkList({ session: current, ticket: currentTicket, wide, onHide }: Props) {
  const tasks = useTasks();
  const [filters, setFilters] = useBoardFilters();
  const navigate = useNavigate();

  const onDone = useQuickDone();
  const { tickets, sessions, projects, ticketList, projectList, peers, self, live, loading, settled, ticketsFailed, work } = useWork(filters);
  const byId = useMemo(() => new Map(ticketList.map((t) => [t.identifier, t])), [ticketList]);

  const banner = tickets.data ? linearBanner(tickets.data) : null;
  // A failed refetch keeps the last data on screen; only a query that never had any is fatal, to its own part.
  const queries = [tickets, sessions, projects, tasks];
  const stale = queries.find((q) => q.data !== undefined && q.error);
  const never = (q: { data: unknown; error: unknown }) => q.data === undefined && q.error !== null;
  const retry = () => {
    for (const q of queries) if (q.error) void q.refetch();
  };
  const offline = offlineLine(peers);

  const folds = useFolds(filters);
  const capped = capsTodo(filters);
  const alone = filters.projects.length === 1;
  const only = alone && projectList.some((p) => p.name === filters.projects[0]) ? filters.projects[0] : undefined;
  const [quietOpen, setQuietOpen] = useState(false);
  // Held here, not by the group it was opened from: a poll moving the project's last ticket would close it.
  const [running, setRunning] = useState<{ project: string; command: Command } | null>(null);

  const opened = current !== undefined || currentTicket !== undefined;
  // What is open has its row on screen: reached from the palette, a link or a toast, it may be far down the
  // list. Once per opening, when its row is there and nothing more is coming in above it: never under the reader.
  const list = useRef<HTMLDivElement>(null);
  const shown = useRef<string>(undefined);
  const openKey = current ? `${current.host ?? ""}/${current.id}` : currentTicket;
  useEffect(() => {
    if (!wide || !settled || shown.current === openKey) return;
    const row = openKey && list.current?.querySelector('li [aria-current="page"]')?.closest("li");
    if (openKey && !row) return;
    shown.current = openKey;
    if (row) row.scrollIntoView({ block: "nearest" });
  }, [wide, settled, openKey, work]);
  // `r` with no answerable row under the focus (which takes it itself) replies to the one open, else the first.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "r" || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || isEditable(e.target) || keyboardTaken()) return;
      const find = (selector: string) => list.current?.querySelector<HTMLElement>(selector);
      const mine = find('li:has([aria-current="page"]) [data-reply]') ?? find("[data-reply]");
      if (!mine || mine.getClientRects().length === 0) return;
      e.preventDefault();
      if (mine instanceof HTMLTextAreaElement) mine.focus();
      else mine.click();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  const sessionRow = (where?: boolean) => (s: BoardSession): ReactNode => (
    <SessionRow
      key={looseKey(s)}
      session={s}
      ticket={s.ticket === null ? undefined : byId.get(s.ticket)}
      title={ticketTitle(s, ticketList, peers)}
      machine={machineOf(s, self, peers)}
      project={where ? (s.project ?? "General") : undefined}
      current={isCurrent(current, s.host ?? null, s.id)}
      replace={opened}
      wide={wide}
      onDone={onDone}
    />
  );
  const ticketRow = (t: TicketSummary): ReactNode => (
    <TicketRow key={t.identifier} ticket={t} current={t.identifier === currentTicket} replace={opened} wide={wide} onDone={onDone} />
  );
  const group = (g: WorkGroup) => (
    <ProjectGroup
      key={g.project ?? ""}
      group={g}
      capped={capped}
      alone={alone}
      folded={folds.folded(g.project)}
      onToggleFold={() => folds.toggle(g.project)}
      onPick={() => g.project !== null && setFilters({ ...filters, projects: pickProject(filters.projects, g.project) })}
      onRun={(project, command) => setRunning({ project, command })}
      session={sessionRow()}
      ticket={ticketRow}
    />
  );
  const nothing = work.groups.length === 0 && work.elsewhere.length === 0;

  return (
    <>
      <ListHeader filters={filters} setFilters={setFilters} project={only} live={live} onReveal={(project) => folds.folded(project) && folds.toggle(project)} onHide={onHide} />
      <div ref={list} className="flex flex-1 flex-col pt-1 max-lg:pr-[var(--sar)] max-lg:pl-[var(--sal)]">
        <div className="flex flex-col gap-2 px-3 py-2 empty:hidden">
          {banner && <Banner text={banner} />}
          {stale?.error && <Banner text={refreshBanner(errorText(stale.error, "error"), stale.dataUpdatedAt)} onRetry={retry} />}
          {never(tasks) && <Banner text={`Background tasks unavailable: ${errorText(tasks.error, "error")}.`} onRetry={retry} />}
          {never(sessions) && <LoadError what={peers.length > 0 ? `The sessions on ${self}` : "The sessions"} error={sessions.error} onRetry={retry} />}
          {never(projects) && <LoadError what="The projects" error={projects.error} onRetry={retry} />}
          {never(tickets) && <LoadError what="The tickets" error={tickets.error} onRetry={retry} />}
          <TaskStrip
            tasks={tasks.data ?? []}
            tickets={ticketList}
            selectedTicket={currentTicket}
            onOpenTicket={(t) => void navigate(ticketHref(t.identifier), { replace: opened })}
          />
        </div>
        {loading && live.length === 0 ? (
          <Skeleton />
        ) : (
          <>
            {work.groups.map(group)}
            {/* A project pick narrows the list, never what is going on. */}
            {work.elsewhere.length > 0 && (
              <section aria-label="Agents in other projects" className="border-t px-1.5 pt-2 pb-4">
                <h2 className="px-2.5 py-1.5 text-sm font-semibold">Agents in other projects</h2>
                <ul className="flex flex-col gap-px max-lg:gap-1.5">{work.elsewhere.map(sessionRow(true))}</ul>
              </section>
            )}
            {nothing && !loading && projectList.length > 0 && (
              <div className="flex flex-col items-start gap-2 px-4 py-3">
                {isFiltered(filters) ? (
                  <>
                    <p className="text-sm text-muted-foreground">No ticket matches these filters.</p>
                    <Button variant="outline" size="sm" onClick={() => setFilters(NO_FILTERS)}>
                      Clear filters
                    </Button>
                  </>
                ) : (
                  !ticketsFailed && (
                    <p className="text-sm text-muted-foreground">
                      No open tickets and no agents at work. Write a ticket, or start a session to try something out.
                    </p>
                  )
                )}
              </div>
            )}
            {projects.data?.length === 0 && (
              <div className="flex flex-col items-start gap-2 px-4 py-3">
                <p className="text-sm text-muted-foreground">
                  Mojito lists the tickets of the projects you map: a Linear project and its folder on this machine.
                </p>
                <Button asChild size="sm">
                  <Link to="/settings#projects">Add a project</Link>
                </Button>
              </div>
            )}
            {work.quiet.length > 0 && (
              <div className="border-t pt-2 pb-3">
                <div className="px-3">
                  <Disclosure open={quietOpen} onToggle={() => setQuietOpen(!quietOpen)}>
                    {`${work.quiet.length} ${work.quiet.length === 1 ? "project" : "projects"} with nothing open`}
                  </Disclosure>
                </div>
                {quietOpen && work.quiet.map(group)}
              </div>
            )}
          </>
        )}
        {offline && <p className="mt-auto border-t px-4 py-3 text-xs text-muted-foreground">{offline}</p>}
      </div>
      {running && <RunCommandSheet {...running} onClose={() => setRunning(null)} />}
    </>
  );
}

/** The list's own shape while it loads, so nothing shifts when it lands. */
function Skeleton() {
  return (
    <div role="status" aria-label="Loading" className="flex animate-pulse flex-col gap-4 px-4 pt-3 motion-reduce:animate-none">
      {[0.35, 0.8, 0.6, 0.7, 0.3, 0.75, 0.55].map((width, i) => (
        <span key={i} className="h-3.5 rounded bg-muted" style={{ width: `${width * 100}%` }} />
      ))}
    </div>
  );
}
