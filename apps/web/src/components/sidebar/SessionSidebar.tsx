import { useMemo } from "react";
import { PanelLeftClose } from "lucide-react";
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
  onHide: () => void;
}

/**
 * The other live sessions beside the open one: a fixed column on the left under the top bar, only on
 * the terminal page (`TerminalPage`) and only where there is room. By project, each named once whichever
 * machine runs it; within one, newest first, so no row moves when a session changes state.
 */
export function SessionSidebar({ current, onHide }: Props) {
  const sessions = useSessions().data;
  const tickets = useTickets().data?.tickets ?? [];
  const answer = usePeers().data;
  const peers = useMemo(() => answer?.peers ?? [], [answer]);
  const groups = useMemo(() => byProject(liveEverywhere(sessions ?? [], peers)), [sessions, peers]);

  return (
    // `data-sidebar-docked` sets `--dock-width` (index.css), which must stay equal to `w-72`.
    <aside
      data-sidebar-docked
      aria-label="Sessions"
      className="fixed top-[var(--top-bar)] bottom-0 left-0 z-20 flex w-72 flex-col border-r bg-background pb-[var(--sab)] pl-[var(--sal)]"
    >
      <div className="flex items-center gap-2 border-b py-2 pr-2 pl-4">
        <h2 className="min-w-0 flex-1 truncate text-base font-semibold">Sessions</h2>
        <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label="Hide sessions" onClick={onHide}>
          <PanelLeftClose size={16} />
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
                  machine={machineName(s, answer?.self ?? "", peers)}
                  current={isCurrent(current, s.host ?? null, s.id)}
                />
              ))}
            </ul>
          </section>
        ))}
      </nav>
    </aside>
  );
}
