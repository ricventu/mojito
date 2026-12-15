import type { SessionsRepo } from "../db/sessions";
import type { EventBus } from "../events/bus";
import { PREFIX } from "../tmux/tmux";
import { kindFromId, ticketFromId } from "./hooks";
import { slug } from "./launch";

/**
 * Mark a session whose tmux is gone as `ended` (alert cleared, `endReason` `gone`: no SessionEnd
 * said otherwise) and tell every board. A row that is missing or already ended is left alone;
 * answers whether anything changed.
 */
export function markEnded(id: string, deps: { sessions: SessionsRepo; bus: EventBus; now(): number }): boolean {
  const row = deps.sessions.get(id);
  if (!row || row.state === "ended") return false;
  const session = deps.sessions.patch(id, { state: "ended", alert: null, lastEventAt: deps.now(), endReason: "gone" });
  if (session) deps.bus.emit({ type: "session.updated", session });
  return true;
}

export interface ReconcileDeps {
  sessions: SessionsRepo;
  listTmux(): Promise<string[]>;
  /** The mapped project names, to tell an adopted session's project from its id. */
  projectNames(): string[];
  bus: EventBus;
  now(): number;
}

/**
 * The project an adopted session belongs to, read from its id: every non-ticket session Mojito
 * starts is `mj-<slug>-<suffix>` (`slug` of launch.ts). The longest matching slug wins
 * (`mojito-web` over `mojito`); a ticket's id (`mj-RIC-12`), `general` and no match are null.
 * Without it every adopted session — all of them, after a lost database — landed in General.
 */
export function projectFromId(id: string, projects: string[]): string | null {
  if (!id.startsWith(PREFIX) || ticketFromId(id)) return null;
  const rest = id.slice(PREFIX.length);
  const matches = projects.filter((p) => {
    const s = slug(p);
    return rest.startsWith(`${s}-`) && rest.length > s.length + 1;
  });
  return matches.sort((a, b) => slug(b).length - slug(a).length)[0] ?? null;
}

/**
 * Bring the table in line with tmux after a restart: a row whose tmux is gone has ended, and a
 * `mj-*` tmux session with no row is adopted. A live row with a live tmux is kept as it is; an
 * `ended` row whose tmux is alive was ended wrongly (a missed or misread hook) and comes back
 * as `idle` — tmux is the ground truth, so every such mistake heals at the next boot.
 */
export async function reconcileSessions(
  deps: ReconcileDeps,
): Promise<{ ended: string[]; adopted: string[]; revived: string[] }> {
  const live = new Set((await deps.listTmux()).filter((n) => n.startsWith(PREFIX)));
  const rows = deps.sessions.list();
  const known = new Set(rows.map((r) => r.id));
  const ended: string[] = [];
  const adopted: string[] = [];
  const revived: string[] = [];

  const projectNames = deps.projectNames();
  for (const row of rows) {
    // An adopted row (no cwd: Mojito never launched it) from before ids were read for a project.
    const project = row.project === null && row.cwd === "" ? projectFromId(row.id, projectNames) : null;
    if (project !== null) {
      const session = deps.sessions.patch(row.id, { project });
      if (session) deps.bus.emit({ type: "session.updated", session });
    }
    if (row.state === "ended" && live.has(row.id)) {
      const session = deps.sessions.patch(row.id, { state: "idle", alert: null, lastEventAt: deps.now() });
      if (session) deps.bus.emit({ type: "session.updated", session });
      revived.push(row.id);
      continue;
    }
    if (row.state === "ended" || live.has(row.id)) continue;
    if (markEnded(row.id, deps)) ended.push(row.id);
  }

  for (const id of live) {
    if (known.has(id)) continue;
    const now = deps.now();
    const session = {
      id,
      kind: kindFromId(id),
      project: projectFromId(id, projectNames),
      ticket: ticketFromId(id),
      cwd: "",
      model: null,
      effort: null,
      state: "idle" as const,
      alert: null,
      createdAt: now,
      lastEventAt: now,
      title: null,
      endReason: null,
      claudeSessionId: null,
      lastMessage: null,
      branch: null,
    };
    deps.sessions.insert(session);
    deps.bus.emit({ type: "session.updated", session });
    adopted.push(id);
  }

  return { ended, adopted, revived };
}
