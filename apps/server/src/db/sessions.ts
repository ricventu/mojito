import type { SessionMeta } from "@mojito/shared";
import type { Db } from "./db";

interface Row {
  id: string;
  kind: SessionMeta["kind"];
  project: string | null;
  ticket: string | null;
  cwd: string;
  model: SessionMeta["model"];
  effort: SessionMeta["effort"];
  state: SessionMeta["state"];
  alert: string | null;
  created_at: number;
  last_event_at: number;
  title: string | null;
  end_reason: SessionMeta["endReason"];
  claude_session_id: string | null;
  last_message: string | null;
  branch: string | null;
}

const toMeta = (r: Row): SessionMeta => ({
  id: r.id,
  kind: r.kind,
  project: r.project,
  ticket: r.ticket,
  cwd: r.cwd,
  model: r.model,
  effort: r.effort,
  state: r.state,
  alert: r.alert,
  createdAt: r.created_at,
  lastEventAt: r.last_event_at,
  title: r.title,
  endReason: r.end_reason ?? null,
  claudeSessionId: r.claude_session_id ?? null,
  lastMessage: r.last_message ?? null,
  branch: r.branch ?? null,
});

export class SessionsRepo {
  constructor(private db: Db) {}

  list(): SessionMeta[] {
    return (this.db.prepare("SELECT * FROM sessions ORDER BY created_at, id").all() as Row[]).map(toMeta);
  }

  get(id: string): SessionMeta | null {
    const r = this.db.prepare("SELECT * FROM sessions WHERE id = ?").get(id) as Row | undefined;
    return r ? toMeta(r) : null;
  }

  /** Upsert: a relaunch reuses the id `mj-<TICKET>` and replaces its `ended` row. */
  insert(m: SessionMeta): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO sessions
           (id, kind, project, ticket, cwd, model, effort, state, alert, created_at, last_event_at, title, end_reason, claude_session_id, last_message, branch)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        m.id, m.kind, m.project, m.ticket, m.cwd, m.model, m.effort, m.state, m.alert,
        m.createdAt, m.lastEventAt, m.title, m.endReason ?? null, m.claudeSessionId ?? null, m.lastMessage ?? null, m.branch ?? null,
      );
  }

  /**
   * `endReason` belongs to an `ended` row: patching in any other state clears it (the boot
   * reconcile reviving a row ended by mistake).
   */
  patch(
    id: string,
    p: Partial<Pick<SessionMeta, "state" | "alert" | "lastEventAt" | "title" | "endReason" | "claudeSessionId" | "lastMessage" | "branch" | "project">>,
  ): SessionMeta | null {
    const sets: string[] = [];
    const values: unknown[] = [];
    if (p.project !== undefined) (sets.push("project = ?"), values.push(p.project));
    if (p.state !== undefined) (sets.push("state = ?"), values.push(p.state));
    if (p.alert !== undefined) (sets.push("alert = ?"), values.push(p.alert));
    if (p.lastEventAt !== undefined) (sets.push("last_event_at = ?"), values.push(p.lastEventAt));
    if (p.title !== undefined) (sets.push("title = ?"), values.push(p.title));
    const endReason = p.state !== undefined && p.state !== "ended" ? null : p.endReason;
    if (endReason !== undefined) (sets.push("end_reason = ?"), values.push(endReason));
    if (p.claudeSessionId !== undefined) (sets.push("claude_session_id = ?"), values.push(p.claudeSessionId));
    if (p.lastMessage !== undefined) (sets.push("last_message = ?"), values.push(p.lastMessage));
    if (p.branch !== undefined) (sets.push("branch = ?"), values.push(p.branch));
    if (sets.length > 0) this.db.prepare(`UPDATE sessions SET ${sets.join(", ")} WHERE id = ?`).run(...values, id);
    return this.get(id);
  }

  remove(id: string): void {
    this.db.prepare("DELETE FROM sessions WHERE id = ?").run(id);
  }

  liveForTicket(ticket: string): SessionMeta | null {
    const r = this.db
      .prepare("SELECT * FROM sessions WHERE kind = 'ticket' AND ticket = ? AND state != 'ended' LIMIT 1")
      .get(ticket) as Row | undefined;
    return r ? toMeta(r) : null;
  }
}
