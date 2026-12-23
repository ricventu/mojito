import type { ReactNode } from "react";
import type { BoardSession } from "@/lib/board";
import type { sessionGroups } from "@/lib/homeSessions";

interface Props {
  groups: ReturnType<typeof sessionGroups>;
  /** One session's row, an `li` with its key. */
  row: (session: BoardSession) => ReactNode;
}

/**
 * Sessions by project, then by the machine that runs them, each named once: the machine on the
 * project's line when it is the only one, else over its sessions. Newest first in each, so no row
 * moves when a session changes state. The terminal's sidebar and Home's sessions column.
 */
export function SessionGroups({ groups, row }: Props) {
  return groups.map(({ project, machines }) => {
    const only = machines.length === 1 ? machines[0]!.machine : null;
    return (
      <section key={project ?? ""} aria-label={project ?? "General"} className="py-3">
        {/* Short of room, the machine goes under the project: neither is cut for the other. */}
        <div className="flex flex-wrap items-baseline gap-x-2 px-2 pb-1">
          <h3 className="max-w-full truncate text-sm font-semibold">{project ?? "General"}</h3>
          {only && <span className="max-w-full truncate text-xs text-muted-foreground">{only}</span>}
        </div>
        <div className="flex flex-col gap-2">
          {machines.map(({ machine, sessions }) => (
            <div key={machine ?? ""}>
              {/* The line makes it a divider: bare grey text read as a ticket's title, out of place. */}
              {machine && !only && (
                <div className="flex items-center gap-2 px-2 pt-1 pb-1 after:h-px after:min-w-4 after:flex-1 after:bg-border">
                  <h4 className="min-w-0 truncate text-xs font-medium text-muted-foreground">{machine}</h4>
                </div>
              )}
              <ul className="flex flex-col gap-0.5">{sessions.map(row)}</ul>
            </div>
          ))}
        </div>
      </section>
    );
  });
}
