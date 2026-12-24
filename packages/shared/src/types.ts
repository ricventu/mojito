import type { Effort, Model } from "./models";
import type { CommandsSetting } from "./commands";
import type { Prompts } from "./prompts";
import type { TouchKeys } from "./touchKeys";

export type SessionState = "starting" | "running" | "needs-input" | "idle" | "ended";
export type SessionKind = "ticket" | "claude" | "shell";

export interface StatusDefault {
  model: Model;
  effort: Effort;
}

/** A named board filter: `search` is the filter bar's text, stored verbatim. */
export interface Favorite {
  name: string;
  search: string;
}

export interface Settings {
  statusDefaults: Record<string, StatusDefault>;
  /** The stored form (edits and removals against the defaults); `effectiveCommands` derives the list. */
  commands: CommandsSetting;
  /** Always complete: a prompt never edited answers its default. */
  prompts: Prompts;
  favorites: Favorite[];
  /** Pieces of prompt to insert into an open session (RIC-660), in the order shown. */
  quickPrompts: string[];
  /** After a reboot of this machine its live claude sessions are resumed (the server's `rebootResume.ts`). */
  resumeAfterReboot: boolean;
  /** The touch key row's order (RIC-659), synced between nodes; null: never edited, the shipped order. */
  touchKeys: TouchKeys | null;
}

export interface ProjectRow {
  name: string;
  path: string;
  teamKey: string;
}

export interface TicketSummary {
  identifier: string;
  title: string;
  url: string;
  statusName: string;
  statusType: string;
  project: string | null;
  labels: string[];
  /**
   * Linear's colour for each label, lowercase `#rrggbb` (RIC-608). Optional: an older peer's
   * tickets have none. Read through the web's `labelColor`, which checks the shape again.
   */
  labelColors?: Record<string, string>;
  assignedToMe: boolean;
  /**
   * Linear's priority: 0 none, 1 urgent … 4 low (RIC-610). Optional: an older peer's tickets have
   * none, read as 0 through the web's `ticketPriority`.
   */
  priority?: number;
}

/** An open ticket that blocks another (RIC-666), read live from Linear for the launch form's warning. */
export interface TicketBlocker {
  identifier: string;
  title: string;
  url: string;
  statusName: string;
}

export interface BoardTickets {
  tickets: TicketSummary[];
  fetchedAt: number | null;
  stale: boolean;
  error: string | null;
}

export interface SessionMeta {
  id: string;
  kind: SessionKind;
  project: string | null;
  ticket: string | null;
  cwd: string;
  model: Model | null;
  effort: Effort | null;
  state: SessionState;
  alert: string | null;
  createdAt: number;
  lastEventAt: number;
  /**
   * The name claude gives the session — `/rename`'s, else its own automatic title — read from
   * the tmux pane title (`sessions/titles.ts`); null until it has one. The last one is kept.
   */
  title: string | null;
  /**
   * Why an `ended` session ended (`sessions/ends.ts`); null while it is live, and for a row that
   * ended before the reason was recorded. A peer that predates it sends no field at all.
   */
  endReason: EndReason | null;
  /**
   * claude's own id for the conversation (every hook's `session_id`; a `/clear` starts a new one),
   * what Resume hands `claude --resume`. Null until the first hook, and for a shell.
   */
  claudeSessionId: string | null;
  /**
   * The end of claude's last message as plain text (`sessions/closingText.ts`): from the Stop of a
   * finished turn, what the session is waiting to hear about; from the conversation's file while one
   * works (`sessions/liveMessages.ts`). Null from a prompt to claude's first message after it, and
   * after a `/clear`. A peer that predates it sends no field at all.
   */
  lastMessage?: string | null;
  /**
   * The branch of the last worktree the session worked in (`sessions/worktreeBranch.ts`), kept once
   * it is back in the project's checkout; null while it has only been there. What its Git link opens
   * on. A peer that predates it sends no field at all.
   */
  branch?: string | null;
}

/**
 * How a session ended (there is no Kill: claude is quit in its terminal). `exited`: claude quit
 * at the human's word (`/exit`, Ctrl-D, logout). `other`: claude ended for a reason of its own,
 * typically a signal. `oom`: the kernel's out-of-memory killer hit the session's pane (Linux,
 * read from its systemd scope).
 * `gone`: the tmux session vanished without claude saying so (a crash, a kill from outside, a reboot).
 */
export type EndReason = "exited" | "other" | "oom" | "gone";

export type TaskStatus = "queued" | "running" | "done" | "failed";

/**
 * Where a new ticket starts on Linear, by workflow state name: the New-ticket sheet's choice,
 * Todo first because it is the default. Mojito picks it, never the agent.
 */
export const INITIAL_STATUSES = ["Todo", "Backlog"] as const;
export type InitialStatus = (typeof INITIAL_STATUSES)[number];
export const DEFAULT_INITIAL_STATUS: InitialStatus = "Todo";
export const isInitialStatus = (v: unknown): v is InitialStatus => (INITIAL_STATUSES as readonly unknown[]).includes(v);

export interface TaskRecord {
  id: string;
  type: "create-ticket";
  input: {
    project: string;
    note: string;
    imageUrls: string[];
    initialStatus: InitialStatus;
    /**
     * The Linear team key of a project only a peer maps, taken from that peer when the task was
     * created (RIC-643), so a Retry works with the peer offline. Absent for a project mapped here:
     * the runner reads this instance's mapping.
     */
    teamKey?: string;
  };
  status: TaskStatus;
  log: string[];
  error: string | null;
  result: { identifier: string; url: string } | null;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
}

export type GitOp = "pull" | "push";

/**
 * What a project's Pull or Push answered (`POST /api/projects/:name/pull|push`). A pull that
 * cannot finish cleanly (a rebase conflict, uncommitted changes in the way) leaves the repo as it
 * was and hands it to a Claude session in the checkout: `conflict` names it, `alreadyOpen` when
 * the project's git session was already running and was not launched again.
 */
export type GitSyncResult =
  | { status: "updated"; branch: string; from: string; to: string; commits: number }
  | { status: "up-to-date"; branch: string }
  | { status: "pushed"; branch: string; commits: number; pulled: number }
  | { status: "conflict"; session: SessionMeta; alreadyOpen: boolean };

/**
 * `POST /api/projects/:name/commands/:id` (RIC-581, was Clean's RIC-528): the command's session,
 * `alreadyOpen` when it was running and was not launched again.
 */
export interface CommandResult {
  session: SessionMeta;
  alreadyOpen: boolean;
}

/** `GET /api/projects/:name/worktrees`: the linked worktrees of the project's repository. */
export interface WorktreeCount {
  count: number;
}

/**
 * Another Mojito instance (`MOJITO_PEERS`) as this server sees it through its event socket.
 * Offline, `sessions` is empty: last-known states of a sleeping machine would lie.
 */
export interface PeerSnapshot {
  /** The first DNS label of its URL (the whole hostname for an IP or a dotless host). */
  name: string;
  /** As configured, no trailing slash: the origin its own client is served at. */
  url: string;
  online: boolean;
  /** Its live sessions: never an `ended` one. */
  sessions: SessionMeta[];
  /**
   * Its ended sessions. Always in `GET /api/peers`; a `peers.updated` carries them only when they
   * changed (absent: unchanged), since a peer at work emits often and these can be dozens of rows.
   */
  ended?: SessionMeta[];
  /** Its mapped project names; paths never leave the peer. */
  projects: string[];
  /** Ticket → title, only for the tickets of `sessions`. */
  ticketTitles: Record<string, string>;
}

/** `GET /api/peers`: this instance's name (`MOJITO_NAME`) and its peers in configuration order. */
export interface PeersAnswer {
  self: string;
  peers: PeerSnapshot[];
}
