import { useMemo } from "react";
import { PanelLeftClose } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePeers } from "@/hooks/usePeers";
import { useSessions } from "@/hooks/useSessions";
import { useTickets } from "@/hooks/useTickets";
import { looseKey } from "@/lib/board";
import { liveEverywhere, sessionGroups, ticketTitle } from "@/lib/homeSessions";
import { isCurrent, type CurrentSession } from "@/lib/sidebar";
import { SidebarRow } from "./SidebarRow";

interface Props {
  /** The session on screen, highlighted. */
  current: CurrentSession;
  onHide: () => void;
}

/**
 * The other live sessions beside the open one: a fixed column on the left under the top bar, only on
 * the terminal page (`TerminalPage`) and only where there is room. By project, then by the machine that
 * runs them, each named once: on the project's line when it is the only one, else over its sessions.
 * Newest first in each, so no row moves when a session changes state.
 */
export function SessionSidebar({ current, onHide }: Props) {
  const sessions = useSessions().data;
  const tickets = useTickets().data?.tickets ?? [];
  const answer = usePeers().data;
  const peers = useMemo(() => answer?.peers ?? [], [answer]);
  const groups = useMemo(
    () => sessionGroups(liveEverywhere(sessions ?? [], peers), answer?.self ?? "", peers),
    [sessions, peers, answer],
  );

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
        {groups.map(({ project, machines }) => {
          const only = machines.length === 1 ? machines[0]!.machine : null;
          return (
            <section key={project ?? ""} aria-label={project ?? "General"} className="py-3">
              {/* Short of room, the machine goes under the project: neither is cut for the other. */}
              <div className="flex flex-wrap items-baseline gap-x-2 px-2 pb-1">
                <h3 className="max-w-full truncate text-sm font-semibold">{project ?? "General"}</h3>
                {only && <span className="max-w-full truncate text-xs text-muted-foreground">{only}</span>}
              </div>
              <div className="flex flex-col gap-2">
                {machines.map(({ machine, sessions: own }) => (
                  <div key={machine ?? ""}>
                    {/* The line makes it a divider: bare grey text read as a ticket's title, out of place. */}
                    {machine && !only && (
                      <div className="flex items-center gap-2 px-2 pt-1 pb-1 after:h-px after:min-w-4 after:flex-1 after:bg-border">
                        <h4 className="min-w-0 truncate text-xs font-medium text-muted-foreground">{machine}</h4>
                      </div>
                    )}
                    <ul className="flex flex-col gap-0.5">
                      {own.map((s) => (
                        <SidebarRow
                          key={looseKey(s)}
                          session={s}
                          title={ticketTitle(s, tickets, peers)}
                          current={isCurrent(current, s.host ?? null, s.id)}
                        />
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </nav>
    </aside>
  );
}
