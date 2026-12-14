import { useMemo, useSyncExternalStore } from "react";
import { CalendarClock, Container, Pin, Plus, SquareTerminal, X } from "lucide-react";
import { Link } from "react-router";
import { useNewSession, useNewTicket } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { usePeers } from "@/hooks/usePeers";
import { useProjects } from "@/hooks/useProjects";
import { useSessions } from "@/hooks/useSessions";
import type { SidebarState } from "@/hooks/useSidebar";
import { useTickets } from "@/hooks/useTickets";
import { isCurrent, sessionCount, sessionLabel, sidebarGroups, type CurrentSession } from "@/lib/sidebar";
import { sessionHref } from "@/lib/host";
import { getToken, subscribeToken } from "@/lib/token";
import { GroupList, HostSection } from "./HostSection";
import { PeerSection } from "./PeerSection";
import { SidebarRow } from "./SidebarRow";

interface Props {
  sidebar: SidebarState;
  /** The session whose terminal is on screen (its host and id), highlighted. */
  current?: CurrentSession;
  /** Replace the history entry when a row is picked: from a terminal, Back keeps meaning the board. */
  replace?: boolean;
}

/**
 * The header and the grouped list: the same in the docked column and the overlay. With peers
 * configured every instance gets a band (`HostSection`), this one first; without, the list is
 * this instance's projects alone, as before peers existed.
 */
function Panel({ sidebar, current, replace, inSheet }: Props & { inSheet: boolean }) {
  const sessions = useSessions();
  const tickets = useTickets();
  const projects = useProjects();
  const peers = usePeers();
  const token = useSyncExternalStore(subscribeToken, getToken);
  const newTicket = useNewTicket();
  const newSession = useNewSession();

  const groups = useMemo(() => sidebarGroups(projects.data ?? [], sessions.data ?? []), [projects.data, sessions.data]);
  const ticketList = tickets.data?.tickets ?? [];
  const answer = peers.data && peers.data.peers.length > 0 ? peers.data : null;

  // The row's link navigates; a pick only closes the overlay.
  const pick = () => {
    if (!sidebar.docked) sidebar.close();
  };

  const local = (
    <GroupList
      nested={answer !== null}
      groups={groups}
      row={(s) => (
        <SidebarRow
          key={s.id}
          session={s}
          to={sessionHref(null, s.id)}
          label={sessionLabel(s, ticketList)}
          current={isCurrent(current, null, s.id)}
          replace={replace ?? false}
          onPick={pick}
        />
      )}
    />
  );

  return (
    <>
      <div className="flex items-center gap-1 border-b py-2 pr-2 pl-4">
        {inSheet ? (
          <SheetTitle className="min-w-0 flex-1 truncate text-base">Sessions</SheetTitle>
        ) : (
          <h2 className="min-w-0 flex-1 truncate text-base font-semibold">Sessions</h2>
        )}
        {inSheet && <SheetDescription className="sr-only">The live sessions, grouped by host and project.</SheetDescription>}
        <Button asChild variant="ghost" size="icon-sm">
          {/* The overlay steps aside for the page; a docked column stays. */}
          <Link to="/docker" aria-label="Services" title="Services" onClick={() => !sidebar.docked && sidebar.close()}>
            <Container size={16} />
          </Link>
        </Button>
        <Button asChild variant="ghost" size="icon-sm">
          <Link to="/schedules" aria-label="Schedules" title="Schedules" onClick={() => !sidebar.docked && sidebar.close()}>
            <CalendarClock size={16} />
          </Link>
        </Button>
        {/* Docked, the page's own toggle beside it closes it (and drops the pin): an Unpin and
            a ✕ here did the same thing again. The overlay covers that toggle, so it keeps both. */}
        {!sidebar.docked && sidebar.canPin && (
          <Button variant="ghost" size="icon-sm" aria-label="Pin" onClick={() => sidebar.setPinned(true)}>
            <Pin size={16} />
          </Button>
        )}
        {!sidebar.docked && (
          <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={sidebar.close}>
            <X size={16} />
          </Button>
        )}
      </div>
      {/* The board's pair, on every page the sidebar is on. The overlay steps aside for the sheet. */}
      <div className="flex gap-2 border-b px-3 py-2">
        <Button
          size="sm"
          className="flex-1"
          onClick={() => {
            pick();
            newTicket();
          }}
        >
          <Plus size={14} /> Ticket
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="flex-1"
          onClick={() => {
            pick();
            newSession();
          }}
        >
          <SquareTerminal size={14} /> Session
        </Button>
      </div>
      <nav aria-label="Live sessions" className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {answer ? (
          <>
            <HostSection name={answer.self} count={sessionCount(groups)} online first>
              {local}
            </HostSection>
            {answer.peers.map((p) => (
              <PeerSection key={p.name} peer={p} token={token} current={current} replace={replace ?? false} onPick={pick} />
            ))}
          </>
        ) : (
          local
        )}
      </nav>
    </>
  );
}

/**
 * The live sessions, wherever the user is (AppShell draws it once for every page). Docked, it
 * is a fixed column on the left, which the pages start after; otherwise an overlay from the
 * left, so the pty is never resized for a peek. Both pay the insets of the edges they touch.
 */
export function SessionSidebar({ sidebar, current, replace = false }: Props) {
  if (sidebar.docked) {
    return (
      // `data-sidebar-docked` sets `--dock-width` (index.css), which must stay equal to `w-72`.
      <aside
        data-sidebar-docked
        className="fixed inset-y-0 left-0 z-20 flex w-72 flex-col border-r bg-background pt-[var(--sat)] pb-[var(--sab)] pl-[var(--sal)]"
      >
        <Panel sidebar={sidebar} current={current} replace={replace} inSheet={false} />
      </aside>
    );
  }
  return (
    <Sheet open={sidebar.open} onOpenChange={(o) => !o && sidebar.close()}>
      <SheetContent
        side="left"
        showCloseButton={false}
        className="w-72 gap-0 pt-[var(--sat)] pb-[var(--sab)] pl-[var(--sal)]"
      >
        <Panel sidebar={sidebar} current={current} replace={replace} inSheet />
      </SheetContent>
    </Sheet>
  );
}
