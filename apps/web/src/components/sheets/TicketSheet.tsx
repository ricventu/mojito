import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, FileDiff, FileText, GitGraph, Play, RotateCcw, SquareTerminal, TriangleAlert } from "lucide-react";
import { Link, useNavigate } from "react-router";
import { toast } from "sonner";
import { PRIORITIES, type PeersAnswer, type PeerSnapshot, type SessionMeta, type Settings, type TicketBlocker, type TicketSummary } from "@mojito/shared";
import { StateBadge } from "@/components/StateBadge";
import { PriorityIcon } from "@/components/PriorityIcon";
import { StatusBadge, statusClass } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { useBlockers } from "@/hooks/useBlockers";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { usePeers } from "@/hooks/usePeers";
import { useProjects } from "@/hooks/useProjects";
import { useResume } from "@/hooks/useResume";
import { useSessions } from "@/hooks/useSessions";
import { useSettings } from "@/hooks/useSettings";
import { ApiError, apiFetch, apiJson } from "@/lib/api";
import { canMarkDone, DONE_STATUS, sessionForTicket } from "@/lib/board";
import { launchLabel } from "@/lib/blockers";
import { docsHref } from "@/lib/docs/url";
import { canResume } from "@/lib/endReason";
import { gitHref } from "@/lib/git/url";
import { sessionHref } from "@/lib/host";
import { launchErrorAction, launchOptions, withLaunched, type LaunchPicks } from "@/lib/launch";
import { confirmTap } from "@/lib/confirmTap";
import { launchHosts, offlineRisk, peerSessionForTicket, withPeerSession } from "@/lib/peers";
import { priorityInfo, settledPick, ticketPriority } from "@/lib/priority";
import { qk } from "@/lib/queryKeys";
import { safeHref } from "@/lib/url";
import { cn } from "@/lib/utils";
import { MarkdownView } from "@/components/docs/MarkdownView";
import { LaunchOptions } from "./LaunchOptions";
import { INSPECTOR_ON_DESKTOP_CLASS, SHEET_CONTENT_CLASS } from "./styles";

const errorMessage = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/**
 * The Git / Changes / Docs links, three to a row: a tighter padding and gap fit them from a 360px
 * phone; under it (a 320px one) they drop their icons. The label truncates rather than spill out.
 */
const TICKET_LINK_CLASS = "min-w-0 gap-1.5 has-[>svg]:px-2 max-[360px]:[&>svg]:hidden";

/**
 * Moves the ticket on Linear, for the header's pill and for Mark Done. `onMove` shows the new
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
 * Sets the ticket's priority on Linear, for the header's priority pill. `onSet` shows it at once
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
        className="h-auto gap-1 rounded-full border-transparent bg-muted px-2 py-0.5 text-xs font-medium text-foreground shadow-none [&_svg]:size-3"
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
 * The ticket's status as a pill in the header; tapping it moves the ticket among its team's states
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
        className={cn("h-auto gap-1 rounded-full border-transparent px-2 py-0.5 text-xs font-medium shadow-none [&_svg]:size-3", statusClass(status))}
      >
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
                className="font-mono text-xs text-muted-foreground underline-offset-2 [&[href]]:underline"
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
 * Model, effort and worktree (on unless switched off), then Launch, which closes the sheet and stays
 * on the board, where the card shows the new session. Disabled while the request is in flight: a double tap is one POST.
 * Both start from the defaults of the status shown in the header, and keep following it — a status
 * moved in this sheet brings its own defaults — until the human picks one by hand.
 */
function LaunchForm({
  ticket,
  status,
  settings,
  onClose,
}: {
  ticket: TicketSummary;
  status: string;
  settings: Settings;
  onClose: () => void;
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

  // The sheet closes onto the board: the session goes into the cache, so its card shows the live
  // state at once, ahead of the refetch and the events.
  const launch = useMutation({
    mutationFn: ({ peer }: { peer: PeerSnapshot | null }) =>
      apiJson<{ session: SessionMeta; warning?: string }>(
        peer ? `/api/peers/${encodeURIComponent(peer.name)}/sessions` : "/api/sessions",
        "POST",
        { kind: "ticket", ticket: ticket.identifier, model, effort, worktree },
      ),
    onSuccess: ({ session, warning }, { peer }) => {
      if (warning) toast.warning(warning);
      toast.success(`${ticket.identifier} started${peer ? ` on ${peer.name}` : ""}`);
      onClose();
      if (peer) {
        qc.setQueryData<PeersAnswer>(qk.peers, (answer) => withPeerSession(answer, peer.name, session));
      } else {
        qc.setQueryData<SessionMeta[]>(qk.sessions, (list) => withLaunched(list, session));
        void qc.invalidateQueries({ queryKey: qk.sessions });
        void qc.invalidateQueries({ queryKey: qk.tickets });
      }
    },
    onError: (e, { peer }) => {
      const action = e instanceof ApiError ? launchErrorAction(e) : { kind: "toast" as const, message: errorMessage(e, "Launch failed") };
      if (action.kind === "open") {
        // Already running: this sheet's list was behind. The refetch brings the session in.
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
  // Mod-Enter launches from anywhere in the sheet: the keyboard's way past the form.
  const goRef = useRef(go);
  goRef.current = go;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.repeat) return;
      const target = e.target instanceof Element ? e.target : null;
      if (!target?.closest(`[${TICKET_SHEET_ATTRIBUTE}]`) && target !== document.body) return;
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
        <kbd className="absolute right-3 hidden font-mono text-xs opacity-70 pointer-fine:inline" aria-hidden>
          ⌘↵
        </kbd>
      </Button>
    </div>
  );
}

/** A live session: open its terminal (there is no Kill: claude is quit there). */
function LiveSession({ session, onClose }: { session: SessionMeta; onClose: () => void }) {
  const navigate = useNavigate();
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2 text-sm">
        <span className="text-muted-foreground">Session</span>
        <StateBadge session={session} />
      </div>
      <Button
        onClick={() => {
          onClose();
          navigate(sessionHref(null, session.id));
        }}
      >
        <SquareTerminal size={16} /> Open terminal
      </Button>
    </div>
  );
}

/**
 * The ticket's last session, ended but still on record: Resume starts claude again on that
 * conversation (the ticket's status is left alone), as the alternative to a fresh Launch below.
 */
function EndedSession({ session, onClose }: { session: SessionMeta; onClose: () => void }) {
  const navigate = useNavigate();
  const resume = useResume(null, session.id, () => {
    onClose();
    navigate(sessionHref(null, session.id));
  });
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2 text-sm">
        <span className="text-muted-foreground">Last session</span>
        <StateBadge session={session} />
      </div>
      <Button variant="outline" disabled={resume.isPending} onClick={() => resume.mutate()}>
        <RotateCcw size={16} /> {resume.isPending ? "Resuming…" : "Resume the last session"}
      </Button>
    </div>
  );
}

/** The ticket's session on another instance: its state and a way into its terminal, in this client. */
function PeerLiveSession({ peer, session, onClose }: { peer: PeerSnapshot; session: SessionMeta; onClose: () => void }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2 text-sm">
        <span className="text-muted-foreground">Session on {peer.name}</span>
        <StateBadge session={session} />
      </div>
      <Button asChild>
        <Link to={sessionHref(peer.name, session.id)} onClick={onClose}>
          <SquareTerminal size={16} /> Open
        </Link>
      </Button>
    </div>
  );
}

/**
 * The ticket's description, read live from Linear (the board's poll carries none), cut to a few
 * lines with "Show all" so Launch stays in reach. Nothing on a 404: Linear lost the issue, or the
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
      <div ref={box} className={cn("relative w-full", !expanded && "max-h-40 overflow-hidden lg:max-h-80")}>
        <MarkdownView content={text} host={null} project={ticket.project ?? ""} ticket={ticket.identifier} path="" compact />
        {!expanded && cut && (
          <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-linear-to-t from-background" />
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

interface Props {
  ticket: TicketSummary;
  onClose: () => void;
}

/** What the inspector lets through without closing: picking another card switches it instead. */
export const TICKET_CARD_ATTRIBUTE = "data-ticket-card";

/** Marks the sheet's content: Mod-Enter launches only from inside it (or with nothing focused). */
const TICKET_SHEET_ATTRIBUTE = "data-ticket-sheet";

/** How long a guarded Launch waits for its second tap. */
const ARM_MS = 4000;

/**
 * The ticket's detail sheet: its status in the header, then either its live session or the form
 * that starts one. A bottom sheet on a phone, a centred dialog from `sm`, and from `lg` an
 * inspector down the right edge: non-modal, so the board beside it stays live — a tap on another
 * card switches the ticket, a tap anywhere else (or Escape) closes it.
 */
export function TicketSheet({ ticket, onClose }: Props) {
  const inspector = useMediaQuery("(min-width: 1024px)");
  return (
    <Sheet open modal={!inspector} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        {...{ [TICKET_SHEET_ATTRIBUTE]: "" }}
        side="bottom"
        className={cn(SHEET_CONTENT_CLASS, INSPECTOR_ON_DESKTOP_CLASS, "outline-none")}
        // Focus the sheet itself, not its first control: a ring on the priority pill read as a selection.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement | null)?.focus();
        }}
        onCloseAutoFocus={(e) => {
          // Back to the ticket's card (opened by a tap or j/k + Enter, it has no trigger), so the
          // next j moves on from it; a card no longer shown leaves focus where Radix puts it.
          const card = [...document.querySelectorAll<HTMLElement>(`[${TICKET_CARD_ATTRIBUTE}="${ticket.identifier}"] [data-card-focus]`)].find(
            (el) => el.getClientRects().length > 0,
          );
          if (card) {
            e.preventDefault();
            card.focus();
          }
        }}
        onInteractOutside={(e) => {
          const target = e.target instanceof Element ? e.target : null;
          if (inspector && target?.closest(`[${TICKET_CARD_ATTRIBUTE}]`)) e.preventDefault();
        }}
      >
        {/* Keyed: a ticket switched in the inspector starts with nothing picked or moved. */}
        <TicketBody key={ticket.identifier} ticket={ticket} onClose={onClose} />
      </SheetContent>
    </Sheet>
  );
}

function TicketBody({ ticket, onClose }: Props) {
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
  // The move shows Done at once; the button stays, as the thing in flight, until the sheet closes.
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

  return (
    <>
      <SheetHeader className="pr-12 pb-0">
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={safeHref(ticket.url)}
            target="_blank"
            rel="noreferrer"
            className="w-fit font-mono text-xs text-muted-foreground underline-offset-2 hover:underline"
          >
            {ticket.identifier}
          </a>
          <StatusPill
            ticket={ticket}
            status={status}
            teamKey={teamKey}
            moving={move.isPending}
            onPick={(next) => move.mutate(next)}
          />
          <PriorityPill
            priority={priority}
            setting={prioritize.isPending}
            onPick={(next) => next !== priority && prioritize.mutate(next)}
          />
          {(canMarkDone(status) || markingDone) && (
            // A Done ticket leaves the board, so the sheet goes with it. A live session stays, as a loose row.
            <Button
              variant="outline"
              size="xs"
              disabled={move.isPending}
              onClick={() => move.mutate(DONE_STATUS, { onSuccess: onClose })}
            >
              <Check size={12} /> {markingDone ? "Marking Done…" : "Mark Done"}
            </Button>
          )}
        </div>
        <SheetTitle className="leading-snug break-words">{ticket.title}</SheetTitle>
        <SheetDescription className="sr-only">Status and session launch for {ticket.identifier}</SheetDescription>
      </SheetHeader>
      <div className="flex flex-col gap-5 px-4">
        <TicketDescription ticket={ticket} />
        {ticket.project && (
          <div className="grid grid-cols-3 gap-2">
            <Button asChild variant="outline" className={TICKET_LINK_CLASS}>
              <Link to={gitHref(ticket.project, { ticket: ticket.identifier, host: sessionHost })} onClick={onClose}>
                <GitGraph size={16} /> <span className="truncate">Git</span>
              </Link>
            </Button>
            <Button asChild variant="outline" className={TICKET_LINK_CLASS}>
              <Link
                to={gitHref(ticket.project, { ticket: ticket.identifier, changes: true, host: sessionHost })}
                onClick={onClose}
              >
                <FileDiff size={16} /> <span className="truncate">Changes</span>
              </Link>
            </Button>
            <Button asChild variant="outline" className={TICKET_LINK_CLASS}>
              <Link to={docsHref(ticket.project, { ticket: ticket.identifier })} onClick={onClose}>
                <FileText size={16} /> <span className="truncate">Docs</span>
              </Link>
            </Button>
          </div>
        )}
        {live ? (
          <LiveSession session={session} onClose={onClose} />
        ) : onPeer ? (
          <PeerLiveSession peer={onPeer.peer} session={onPeer.session} onClose={onClose} />
        ) : settings.data ? (
          <>
            {session && canResume(session) && <EndedSession session={session} onClose={onClose} />}
            <LaunchForm ticket={ticket} status={status} settings={settings.data} onClose={onClose} />
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            {settings.error ? errorMessage(settings.error, "Settings unavailable") : "Loading…"}
          </p>
        )}
      </div>
    </>
  );
}
