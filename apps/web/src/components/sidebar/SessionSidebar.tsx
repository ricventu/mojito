import { useMemo } from "react";
import { Plus, SquareTerminal } from "lucide-react";
import { useNewSession, useNewTicket } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { usePeers } from "@/hooks/usePeers";
import { useSessions } from "@/hooks/useSessions";
import { useTickets } from "@/hooks/useTickets";
import { byProject, looseKey } from "@/lib/board";
import { liveEverywhere, machineName, ticketTitle } from "@/lib/homeSessions";
import { isCurrent, type CurrentSession } from "@/lib/sidebar";
import { SidebarRow } from "./SidebarRow";

interface Props {
  /** The session on screen, highlighted. */
  current: CurrentSession;
  /** Its project, preselected by New ticket and New session. */
  project: string | null;
  onHide: () => void;
}

/**
 * The other live sessions beside the open one: a fixed column on the left, only on the terminal
 * page (`TerminalPage`) and only where there is room. By project, each named once whichever
 * machine runs it; within one, newest first, so no row moves when a session changes state.
 */
export function SessionSidebar({ current, project, onHide }: Props) {
  const sessions = useSessions().data;
  const tickets = useTickets().data?.tickets ?? [];
  const answer = usePeers().data?.peers;
  const peers = useMemo(() => answer ?? [], [answer]);
  const groups = useMemo(() => byProject(liveEverywhere(sessions ?? [], peers)), [sessions, peers]);
  const newTicket = useNewTicket();
  const newSession = useNewSession();

  return (
    // `data-sidebar-docked` sets `--dock-width` (index.css), which must stay equal to `w-72`.
    <aside
      data-sidebar-docked
      aria-label="Sessions"
      className="fixed inset-y-0 left-0 z-20 flex w-72 flex-col border-r bg-background pt-[var(--sat)] pb-[var(--sab)] pl-[var(--sal)]"
    >
      <div className="flex items-center gap-2 border-b py-2 pr-2 pl-4">
        <h2 className="min-w-0 flex-1 truncate text-base font-semibold">Sessions</h2>
        <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={onHide}>
          Hide
        </Button>
      </div>
      <nav aria-label="Live sessions" className="min-h-0 flex-1 divide-y overflow-y-auto px-2">
        {groups.map((group) => (
          <section key={group.project ?? ""} aria-label={group.project ?? "General"} className="py-3">
            <h3 className="truncate px-2 pb-1 text-sm font-semibold">{group.project ?? "General"}</h3>
            <ul className="flex flex-col gap-0.5">
              {group.sessions.map((s) => (
                <SidebarRow
                  key={looseKey(s)}
                  session={s}
                  title={ticketTitle(s, tickets, peers)}
                  machine={machineName(s, peers)}
                  current={isCurrent(current, s.host ?? null, s.id)}
                />
              ))}
            </ul>
          </section>
        ))}
      </nav>
      <div className="flex gap-2 border-t px-3 py-2">
        <Button size="sm" className="flex-1" onClick={() => newTicket(project)}>
          <Plus size={14} /> New ticket
        </Button>
        <Button variant="outline" size="sm" className="flex-1" onClick={() => newSession(project, current.host)}>
          <SquareTerminal size={14} /> New session
        </Button>
      </div>
    </aside>
  );
}
