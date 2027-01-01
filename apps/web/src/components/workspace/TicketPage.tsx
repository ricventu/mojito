import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, ExternalLink, FileDiff, FileText, GitGraph, Play, RotateCcw, SquareTerminal, TriangleAlert } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { PRIORITIES, type PeersAnswer, type PeerSnapshot, type SessionMeta, type Settings, type TicketBlocker, type TicketSummary } from "@mojito/shared";
import { StateBadge } from "@/components/StateBadge";
import { PriorityIcon } from "@/components/PriorityIcon";
import { StatusBadge, statusClass } from "@/components/StatusBadge";
import { StatusGlyph } from "@/components/StatusGlyph";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useBlockers } from "@/hooks/useBlockers";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { usePeers } from "@/hooks/usePeers";
import { useProjects } from "@/hooks/useProjects";
import { useResume } from "@/hooks/useResume";
import { useSessions } from "@/hooks/useSessions";
import { useSettings } from "@/hooks/useSettings";
import { useTickets } from "@/hooks/useTickets";
import { ApiError, apiFetch, apiJson } from "@/lib/api";
import { canMarkDone, DONE_STATUS, sessionForTicket } from "@/lib/board";
import { launchLabel } from "@/lib/blockers";
import { boardHref } from "@/lib/boardReturn";
import { docsHref } from "@/lib/docs/url";
import { canResume } from "@/lib/endReason";
import { gitHref } from "@/lib/git/url";
import { sessionHref } from "@/lib/host";
import { labelColor } from "@/lib/labels";
import { launchErrorAction, launchOptions, withLaunched, type LaunchPicks } from "@/lib/launch";
import { confirmTap } from "@/lib/confirmTap";
import { launchHosts, offlineRisk, peerSessionForTicket, withPeerSession } from "@/lib/peers";
import { priorityInfo, settledPick, ticketPriority } from "@/lib/priority";
import { qk } from "@/lib/queryKeys";
import { publishHeight } from "@/lib/publishHeight";
import { slide } from "@/lib/slide";
import { safeHref } from "@/lib/url";
import { cn } from "@/lib/utils";
import { MarkdownView } from "@/components/docs/MarkdownView";
import { LaunchOptions } from "@/components/sheets/LaunchOptions";
import { DETAIL_CLASS } from "./styles";

const errorMessage = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/**
 * Moves the ticket on Linear, for the status pill and for Mark Done. `onMove` shows the new
 * status at once, and takes it back (null) if Linear refuses.
 */
function useMoveTicket(ticket: TicketSummary, onMove: (status: string | null) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (next: string) =>
      apiJson<unknown>(`/api/tickets/${encodeURIComponent(ticket.identifier)}/status`, "POST", { status: next }),
    onMutate: (next) => onMove(next),
    onSuccess: (_data, next) => toast.success(`${ticket.identifier} → ${next}`),
    onError: (e) => {
      onMove(null);
      toast.error(errorMessage(e, "Status change failed"));
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.tickets }),
  });
}

/**
 * Sets the ticket's priority on Linear, for the priority pill. `onSet` shows it at once
 * and takes it back (null) if Linear refuses.
 */
function useSetPriority(ticket: TicketSummary, onSet: (priority: number | null) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (next: number) =>
      apiJson<unknown>(`/api/tickets/${encodeURIComponent(ticket.identifier)}/priority`, "POST", { priority: next }),
    onMutate: (next) => onSet(next),
    onSuccess: (_data, next) => toast.success(`${ticket.identifier} → ${priorityInfo(next).name}`),
    onError: (e) => {
      onSet(null);
      toast.error(errorMessage(e, "Priority change failed"));
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.tickets }),
  });
}

/** The ticket's priority as a pill beside its status; tapping it picks among Linear's five. */
function PriorityPill({ priority, setting, onPick }: { priority: number; setting: boolean; onPick: (priority: number) => void }) {
  return (
    <Select value={String(priority)} disabled={setting} onValueChange={(v) => onPick(Number(v))}>
      <SelectTrigger
        aria-label="Priority"
        className="gap-1.5 data-[size=default]:h-7 pointer-coarse:data-[size=default]:h-10 rounded-full border-transparent bg-muted px-2 py-0.5 text-xs font-medium text-foreground shadow-none [&_svg]:size-3"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper" align="start">
        {PRIORITIES.map((p) => (
          <SelectItem key={p.value} value={String(p.value)}>
            <PriorityIcon priority={p.value} />
            {p.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * The ticket's status as a pill; tapping it moves the ticket among its team's states
 * (Linear's own list). `teamKey` is undefined while projects load and null for a project that is
 * not mapped; until the states are in, the pill is a plain badge — and when they cannot be had,
 * a line beside it says why, with a retry where one can help.
 */
function StatusPill({
  ticket,
  status,
  teamKey,
  moving,
  onPick,
}: {
  ticket: TicketSummary;
  status: string;
  teamKey: string | null | undefined;
  moving: boolean;
  onPick: (status: string) => void;
}) {
  const states = useQuery({
    queryKey: ["ticket-states", teamKey],
    queryFn: () => apiFetch<string[]>(`/api/tickets/states?team=${encodeURIComponent(teamKey ?? "")}`),
    enabled: !!teamKey,
    staleTime: 5 * 60_000,
  });

  if (!teamKey || !states.data || states.data.length === 0) {
    const why =
      teamKey === null
        ? `${ticket.project ?? "this ticket"} is not a mapped project`
        : states.isError
          ? `states did not load: ${errorMessage(states.error, "error")}`
          : states.data?.length === 0
            ? `team ${teamKey} has no states`
            : null;
    return (
      <>
        <StatusBadge status={status} />
        {why && (
          <span className="text-xs text-muted-foreground">
            Read-only: {why}
            {states.isError && (
              <>
                {" · "}
                <button
                  type="button"
                  className="underline underline-offset-2 disabled:opacity-50"
                  disabled={states.isFetching}
                  onClick={() => void states.refetch()}
                >
                  Retry
                </button>
              </>
            )}
          </span>
        )}
      </>
    );
  }
  const options = states.data.includes(status) ? states.data : [status, ...states.data];

  return (
    <Select value={status} disabled={moving} onValueChange={onPick}>
      <SelectTrigger
        aria-label="Status"
        className={cn("gap-1.5 data-[size=default]:h-7 pointer-coarse:data-[size=default]:h-10 rounded-full border-transparent px-2 py-0.5 text-xs font-medium shadow-none [&_svg]:size-3", statusClass(status))}
      >
        <StatusGlyph status={status} />
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper" align="start">
        {options.map((s) => (
          <SelectItem key={s} value={s}>
            {s}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Something to know before launching: the form's Launch then takes two taps. */
function LaunchNotice({ children }: { children: ReactNode }) {
  return (
    <div role="status" className="flex items-start gap-2 rounded-lg border bg-card px-3 py-2 text-sm">
      <TriangleAlert size={16} className="mt-0.5 shrink-0 text-warning" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** The open tickets blocking this one, each linked to Linear. */
function BlockersNotice({ ticket, blockers }: { ticket: string; blockers: TicketBlocker[] }) {
  return (
    <LaunchNotice>
      <p>{ticket} is blocked by:</p>
      <ul className="mt-1.5 flex flex-col gap-1.5">
        {blockers.map((b) => (
          <li key={b.identifier}>
            <span className="flex flex-wrap items-center gap-2">
              <a
                href={safeHref(b.url)}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-muted-foreground tabular-nums underline-offset-2 [&[href]]:underline"
              >
                {b.identifier}
              </a>
              <StatusBadge status={b.statusName} />
            </span>
            <span className="break-words">{b.title}</span>
          </li>
        ))}
      </ul>
    </LaunchNotice>
  );
}

/**
 * Model, effort and worktree (on unless switched off), then Launch. Disabled while the request is in flight: a
 * double tap is one POST. Model and effort start from the defaults of the status shown above, and keep
 * following it (a status moved here brings its own) until the human picks one by hand.
 */
function LaunchForm({
  ticket,
  status,
  settings,
  onLaunched,
}: {
  ticket: TicketSummary;
  status: string;
  settings: Settings;
  onLaunched: (host: string | null, session: SessionMeta) => void;
}) {
  const qc = useQueryClient();
  const peers = usePeers();
  const [picks, setPicks] = useState<LaunchPicks>({});
  const [worktree, setWorktree] = useState(true);
  const [hostName, setHostName] = useState<string | null>(null);
  const { model, effort } = launchOptions(status, settings, picks);
  const hosts = launchHosts(ticket, peers.data?.self ?? "", peers.data?.peers ?? []);
  // A peer that went offline (or stopped mapping the project) since it was picked falls back here.
  const host = hosts.find((h) => h.name === hostName) ?? hosts[0];
  // In Progress with a peer offline: its agent may still be at work there, out of sight.
  const risk = offlineRisk({ statusName: status }, peers.data?.peers ?? []);
  // Blocked by another ticket, or no way to tell. Launch waits for the answer, a few seconds at most.
  const { check, retry } = useBlockers(ticket.identifier);
  const checking = check.kind === "checking";
  // Launch then takes two taps (`confirmTap`: never a double click), as the guarded actions do.
  const guarded = risk.length > 0 || check.kind === "blocked" || check.kind === "unknown";
  const [armedAt, setArmedAt] = useState<number | null>(null);
  useEffect(() => {
    if (armedAt === null) return;
    const timer = setTimeout(() => setArmedAt(null), ARM_MS);
    return () => clearTimeout(timer);
  }, [armedAt]);

  // The session goes into the cache, so the list shows it at once, ahead of the refetch and the events.
  const launch = useMutation({
    mutationFn: ({ peer }: { peer: PeerSnapshot | null }) =>
      apiJson<{ session: SessionMeta; warning?: string }>(
        peer ? `/api/peers/${encodeURIComponent(peer.name)}/sessions` : "/api/sessions",
        "POST",
        { kind: "ticket", ticket: ticket.identifier, model, effort, worktree },
      ),
    onSuccess: ({ session, warning }, { peer }) => {
      if (warning) toast.warning(warning);
      if (peer) {
        qc.setQueryData<PeersAnswer>(qk.peers, (answer) => withPeerSession(answer, peer.name, session));
      } else {
        qc.setQueryData<SessionMeta[]>(qk.sessions, (list) => withLaunched(list, session));
        void qc.invalidateQueries({ queryKey: qk.sessions });
        void qc.invalidateQueries({ queryKey: qk.tickets });
      }
      onLaunched(peer?.name ?? null, session);
    },
    onError: (e, { peer }) => {
      const action = e instanceof ApiError ? launchErrorAction(e) : { kind: "toast" as const, message: errorMessage(e, "Launch failed") };
      if (action.kind === "open") {
        // Already running: this page's list was behind. The refetch brings the session in.
        toast.info(`${ticket.identifier} already has a session${peer ? ` on ${peer.name}` : ""}`);
        void qc.invalidateQueries({ queryKey: peer ? qk.peers : qk.sessions });
      } else {
        toast.error(action.message);
      }
    },
  });

  const go = () => {
    if (launch.isPending || checking) return;
    if (guarded) {
      const tap = confirmTap(armedAt, Date.now());
      if (tap === "arm") setArmedAt(Date.now());
      if (tap !== "confirm") return;
      setArmedAt(null);
    }
    launch.mutate({ peer: host.peer });
  };
  // Mod-Enter launches from anywhere on the page but a field of the list: the keyboard's way past the form.
  const goRef = useRef(go);
  goRef.current = go;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.repeat) return;
      const target = e.target instanceof Element ? e.target : null;
      if (!target?.closest("main") && target !== document.body) return;
      e.preventDefault();
      goRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex flex-col gap-4">
      {risk.length > 0 && (
        <LaunchNotice>
          {ticket.identifier} is In Progress and {risk.join(", ")} {risk.length === 1 ? "is" : "are"} offline: its
          session may still be running there. Launching here would start a second agent.
        </LaunchNotice>
      )}
      {check.kind === "blocked" && <BlockersNotice ticket={ticket.identifier} blockers={check.blockers} />}
      {check.kind === "unknown" && (
        <LaunchNotice>
          Could not check whether {ticket.identifier} is blocked.{" "}
          <button type="button" className="underline underline-offset-2" onClick={retry}>
            Retry
          </button>
        </LaunchNotice>
      )}
      {hosts.length > 1 && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="ticket-host">Run on</Label>
          <Select value={host.name} onValueChange={setHostName}>
            <SelectTrigger id="ticket-host" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {hosts.map((h) => (
                <SelectItem key={h.name} value={h.name}>
                  {h.peer ? h.name : `${h.name} (this one)`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      <LaunchOptions
        idPrefix="ticket"
        model={model}
        effort={effort}
        onModel={(m) => setPicks((p) => ({ ...p, model: m }))}
        onEffort={(e) => setPicks((p) => ({ ...p, effort: e }))}
      />
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor="ticket-worktree">Work in a worktree</Label>
        <Switch id="ticket-worktree" checked={worktree} onCheckedChange={setWorktree} />
      </div>
      <Button variant={guarded ? "outline" : "default"} disabled={launch.isPending || checking} onClick={go} className="relative">
        <Play size={16} />
        {launchLabel({ launching: launch.isPending, checking, armed: armedAt !== null, guarded })}
        <kbd className="absolute right-3 hidden text-xs opacity-70 pointer-fine:inline" aria-hidden>
          ⌘↵
        </kbd>
      </Button>
    </div>
  );
}

/** What is known of the ticket's session, and the one thing to do with it. */
function SessionPanel({ label, session, children }: { label: string; session: SessionMeta; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2 text-sm">
        <span className="text-muted-foreground">{label}</span>
        <StateBadge session={session} />
      </div>
      {children}
    </div>
  );
}

/** A live session, here or on a peer: open its terminal (there is no Kill: claude is quit there). */
function LiveSession({ host, session }: { host: string | null; session: SessionMeta }) {
  return (
    <SessionPanel label={host ? `Session on ${host}` : "Session"} session={session}>
      <Button asChild>
        <Link to={sessionHref(host, session.id)} replace>
          <SquareTerminal size={16} /> Open terminal
        </Link>
      </Button>
    </SessionPanel>
  );
}

/**
 * The ticket's last session, ended but still on record: Resume starts claude again on that
 * conversation (the ticket's status is left alone), as the alternative to a fresh Launch below.
 */
function EndedSession({ session }: { session: SessionMeta }) {
  const navigate = useNavigate();
  const resume = useResume(null, session.id, () => void navigate(sessionHref(null, session.id), { replace: true }));
  return (
    <SessionPanel label="Last session" session={session}>
      <Button variant="outline" disabled={resume.isPending} onClick={() => resume.mutate()}>
        <RotateCcw size={16} /> {resume.isPending ? "Resuming…" : "Resume the last session"}
      </Button>
    </SessionPanel>
  );
}

/**
 * The ticket's description, read live from Linear (the list's poll carries none). Whole where Launch stands
 * beside it; narrower, cut to a few lines with "Show all", so that Launch stays in reach. Nothing on a 404: Linear lost the issue, or the
 * server predates the route. Images show their alt text only (`MarkdownView`).
 */
function TicketDescription({ ticket }: { ticket: TicketSummary }) {
  const description = useQuery({
    queryKey: ["ticket-description", ticket.identifier],
    queryFn: () => apiFetch<{ description: string }>(`/api/tickets/${encodeURIComponent(ticket.identifier)}/description`),
    staleTime: 60_000,
    retry: false,
  });
  const [expanded, setExpanded] = useState(false);
  // "Show all" only when the cut hides something.
  const box = useRef<HTMLDivElement>(null);
  const [cut, setCut] = useState(false);
  const text = description.data?.description.trim() ?? "";
  useLayoutEffect(() => {
    const el = box.current;
    setCut(el !== null && el.scrollHeight > el.clientHeight + 1);
  }, [text]);

  if (description.isPending) return <p className="text-sm text-muted-foreground">Loading the description…</p>;
  if (description.isError) {
    if (description.error instanceof ApiError && description.error.status === 404) return null;
    return <p className="text-sm text-muted-foreground">Description unavailable: {description.error.message}</p>;
  }
  if (text === "") return <p className="text-sm text-muted-foreground">No description.</p>;
  return (
    <section aria-label="Description" className="flex flex-col items-start gap-1">
      <div ref={box} className={cn("relative w-full", !expanded && "max-h-40 overflow-hidden @3xl/ticket:max-h-none")}>
        <MarkdownView content={text} host={null} project={ticket.project ?? ""} ticket={ticket.identifier} path="" compact />
        {!expanded && cut && (
          <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-linear-to-t from-background @3xl/ticket:hidden" />
        )}
      </div>
      {(cut || expanded) && (
        <Button variant="link" size="sm" className="h-auto px-0" onClick={() => setExpanded((e) => !e)}>
          {expanded ? "Show less" : "Show all"}
        </Button>
      )}
    </section>
  );
}

/** How long a guarded Launch waits for its second tap. */
const ARM_MS = 4000;

/** `/ticket/:id`: what a ticket asks, and its launch, beside the list (a page of its own on a phone). */
export function TicketPage() {
  const { id = "" } = useParams();
  const tickets = useTickets();
  const ticket = tickets.data?.tickets.find((t) => t.identifier === id);
  // A ticket marked Done here leaves the list: what it was stays until the page does.
  const [last, setLast] = useState<TicketSummary | undefined>(ticket);
  if (ticket && ticket !== last) setLast(ticket);
  const shown = ticket ?? (last?.identifier === id ? last : undefined);

  return (
    <main className={cn(DETAIL_CLASS, "flex min-h-dvh flex-col bg-background pr-[var(--sar)] pb-[max(1.5rem,var(--sab))] max-lg:pl-[var(--sal)]")}>
      {shown ? (
        // Keyed: another ticket starts with nothing picked or moved.
        <TicketBody key={shown.identifier} ticket={shown} />
      ) : (
        <>
          <Head identifier={id} />
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-sm text-muted-foreground">
            {tickets.data ? (
              <>
                <p className="max-w-sm text-pretty">{id} is not among the open tickets: it is closed, or its project is not mapped here.</p>
                <Button asChild variant="outline" size="sm">
                  <Link to={boardHref()}>Back to Home</Link>
                </Button>
              </>
            ) : tickets.error ? (
              <>
                <p>The tickets could not load: {tickets.error.message}.</p>
                <Button variant="outline" size="sm" onClick={() => void tickets.refetch()}>
                  <RotateCcw /> Retry
                </Button>
              </>
            ) : (
              <p>Loading…</p>
            )}
          </div>
        </>
      )}
    </main>
  );
}

/** The page's first row, as tall as the list's and the terminal's: the ticket, and its project's views. */
function Head({ identifier, url, children }: { identifier: string; url?: string; children?: ReactNode }) {
  const href = safeHref(url);
  const bar = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (bar.current) return publishHeight(bar.current, "--top-bar");
  }, []);
  return (
    <header ref={bar} className="sticky top-0 z-10 border-b bg-background pt-[var(--sat)]">
      <div className="flex h-12 items-center gap-1 pr-2 pl-5 max-lg:h-14 max-lg:pl-2">
        <Button asChild variant="ghost" size="icon-sm" className="shrink-0 lg:hidden" aria-label="Home">
          <Link to={boardHref()} viewTransition onClick={() => slide("out")}>
            <ArrowLeft />
          </Link>
        </Button>
        {href ? (
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            title="Open in Linear"
            className="inline-flex min-h-8 min-w-0 items-center gap-1.5 rounded-sm text-sm font-medium tabular-nums underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-focus"
          >
            {identifier} <ExternalLink size={12} className="text-muted-foreground" />
          </a>
        ) : (
          <span className="text-sm font-medium tabular-nums">{identifier}</span>
        )}
        <div className="ml-auto flex items-center text-muted-foreground">{children}</div>
      </div>
    </header>
  );
}

function TicketBody({ ticket }: { ticket: TicketSummary }) {
  const navigate = useNavigate();
  const wide = useMediaQuery("(min-width: 1024px)");
  const sessions = useSessions();
  const projects = useProjects();
  const settings = useSettings();
  const peers = usePeers();
  const session = sessionForTicket(sessions.data ?? [], ticket.identifier);
  const live = session !== null && session.state !== "ended";
  // Running on another instance: no Launch here, or a second agent would work the same ticket.
  const onPeer = live ? null : peerSessionForTicket(peers.data?.peers ?? [], ticket.identifier);
  // Git and Changes read the repo where the ticket's session runs.
  const sessionHost = live ? null : (onPeer?.peer.name ?? null);
  const teamKey = projects.data ? (projects.data.find((p) => p.name === ticket.project)?.teamKey ?? null) : undefined;
  // A move made here, shown at once and kept: Linear answers the refetch a beat later.
  const [movedTo, setMovedTo] = useState<string | null>(null);
  const status = movedTo ?? ticket.statusName;
  const move = useMoveTicket(ticket, setMovedTo);
  // The move shows Done at once; the button stays, as the thing in flight, until the page goes.
  const markingDone = move.isPending && move.variables === DONE_STATUS;
  // Likewise a priority set here.
  const [pickedPriority, setPickedPriority] = useState<number | null>(null);
  const priority = pickedPriority ?? ticketPriority(ticket);
  const prioritize = useSetPriority(ticket, setPickedPriority);
  const actualPriority = ticketPriority(ticket);
  // Once Linear agrees, the ticket speaks again: a change from another device must show here.
  useEffect(() => {
    setPickedPriority((picked) => settledPick(picked, actualPriority, prioritize.isPending));
  }, [actualPriority, prioritize.isPending]);

  // Beside the list the new terminal takes the ticket's place; on a phone the list does, where it is one row.
  const onLaunched = (host: string | null, started: SessionMeta) => {
    if (wide) return void navigate(sessionHref(host, started.id), { replace: true });
    toast.success(`${ticket.identifier} started${host ? ` on ${host}` : ""}`);
    void navigate(boardHref());
  };
  const view = (label: string, to: string, icon: ReactNode) => (
    <Button asChild variant="ghost" size="sm" aria-label={label} title={label}>
      <Link to={to}>
        {icon} <span className="max-sm:sr-only">{label}</span>
      </Link>
    </Button>
  );

  return (
    <>
      <Head identifier={ticket.identifier} url={ticket.url}>
        {ticket.project && (
          <>
            {view("Git", gitHref(ticket.project, { ticket: ticket.identifier, host: sessionHost }), <GitGraph />)}
            {view("Changes", gitHref(ticket.project, { ticket: ticket.identifier, changes: true, host: sessionHost }), <FileDiff />)}
            {view("Docs", docsHref(ticket.project, { ticket: ticket.identifier }), <FileText />)}
          </>
        )}
      </Head>
      <div className="@container/ticket mx-auto w-full max-w-5xl">
        <div className="flex flex-col gap-6 px-5 pt-5 @3xl/ticket:grid @3xl/ticket:grid-cols-[minmax(0,1fr)_17rem] @3xl/ticket:gap-x-10 max-lg:px-4">
          <div className="flex min-w-0 flex-col gap-3 @3xl/ticket:col-span-2">
            <h1 className="max-w-[34ch] text-xl leading-snug font-semibold text-balance break-words">{ticket.title}</h1>
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill ticket={ticket} status={status} teamKey={teamKey} moving={move.isPending} onPick={(next) => move.mutate(next)} />
              <PriorityPill priority={priority} setting={prioritize.isPending} onPick={(next) => next !== priority && prioritize.mutate(next)} />
              {ticket.labels.map((label) => {
                const color = labelColor(ticket, label);
                return (
                  <span key={label} className="inline-flex max-w-full items-center gap-1.5 text-xs text-muted-foreground">
                    {color && <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-(--label-color)" style={{ "--label-color": color } as CSSProperties} />}
                    <span className="truncate">{label}</span>
                  </span>
                );
              })}
              {(canMarkDone(status) || markingDone) && (
                // A Done ticket leaves the list, so its page goes with it. A live session keeps its row.
                <Button
                  variant="outline"
                  size="xs"
                  disabled={move.isPending}
                  onClick={() => move.mutate(DONE_STATUS, { onSuccess: () => void navigate(boardHref()) })}
                >
                  <Check /> {markingDone ? "Marking Done…" : "Mark Done"}
                </Button>
              )}
            </div>
          </div>
          <TicketDescription ticket={ticket} />
          <aside aria-label="Session" className="flex flex-col gap-5 max-sm:pb-2 @3xl/ticket:sticky @3xl/ticket:top-17 @3xl/ticket:self-start">
            {live ? (
              <LiveSession host={null} session={session} />
            ) : onPeer ? (
              <LiveSession host={onPeer.peer.name} session={onPeer.session} />
            ) : settings.data ? (
              <>
                {session && canResume(session) && <EndedSession session={session} />}
                <LaunchForm ticket={ticket} status={status} settings={settings.data} onLaunched={onLaunched} />
              </>
            ) : (
              <p className="text-sm text-muted-foreground">{settings.error ? errorMessage(settings.error, "Settings unavailable") : "Loading…"}</p>
            )}
          </aside>
        </div>
      </div>
    </>
  );
}
