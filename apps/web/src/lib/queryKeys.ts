export const qk = {
  tickets: ["tickets"],
  sessions: ["sessions"],
  tasks: ["tasks"],
  projects: ["projects"],
  settings: ["settings"],
  peers: ["peers"],
  /** Prefix of every project's worktree count (`worktreeKey`), so a reconnect re-reads them all. */
  worktrees: ["worktrees"],
} as const;

/** A project's linked worktree count, Clean's badge. */
export const worktreeKey = (project: string) => [...qk.worktrees, project] as const;

/** A project's Pull or Push: its buttons are on Home several times, and all read what runs by this key. */
export const gitSyncKey = (project: string) => ["git-sync", project] as const;

/** Every favourites write, queued in one mutation scope so the PUTs run one at a time. */
export const favoritesMutationKey = ["favorites"] as const;

/** Every quick prompts write, queued the same way. */
export const quickPromptsMutationKey = ["quick-prompts"] as const;

/** Every touch keys order write (Settings → Touch keys), queued the same way. */
export const touchKeysMutationKey = ["touch-keys"] as const;

/** Every commands write (Settings → Commands), queued the same way. */
export const commandsMutationKey = ["commands"] as const;

/**
 * The git page's queries. Deliberately not in `qk`: `useEvents` invalidates every `qk` value on
 * each (re)connect, and the graph is a snapshot — rows jumping under the reader is worse than
 * being one fetch behind. Reload and a successful Pull/Push refresh it explicitly.
 */
export const gitKeys = {
  graphs: (host: string | null, project: string) => ["git", host ?? "", project, "graph"] as const,
  graph: (host: string | null, project: string, ticket: string | null, branch: string | null) =>
    ["git", host ?? "", project, "graph", ticket, branch] as const,
  commit: (host: string | null, project: string, hash: string) =>
    ["git", host ?? "", project, "commit", hash] as const,
  diff: (host: string | null, project: string, hash: string, file: string, from: string | null) =>
    ["git", host ?? "", project, "diff", hash, file, from] as const,
  compare: (host: string | null, project: string, base: string, head: string) =>
    ["git", host ?? "", project, "compare", base, head] as const,
  compareDiff: (host: string | null, project: string, base: string, head: string, file: string, from: string | null) =>
    ["git", host ?? "", project, "compare", base, head, "diff", file, from] as const,
};

/**
 * The docs page's queries, outside `qk` for the same reason as `gitKeys`: a reconnect must not
 * re-read a document under the reader. Reload refreshes them explicitly.
 */
export const docKeys = {
  project: (host: string | null, project: string) => ["docs", host ?? "", project] as const,
  list: (host: string | null, project: string, ticket: string | null, branch: string | null) =>
    ["docs", host ?? "", project, "list", ticket, branch] as const,
  file: (host: string | null, project: string, ticket: string | null, branch: string | null, path: string) =>
    ["docs", host ?? "", project, "file", ticket, branch, path] as const,
};

/**
 * The Docker page's lists, one per host. Outside `qk` like `gitKeys`: the page polls every 5 s
 * while it is open, so the reconnect sweep would only add a read.
 */
export const dockerKeys = {
  all: ["docker"] as const,
  list: (host: string | null) => ["docker", host ?? ""] as const,
};

/** The Docker page's dev servers, one list per host: polled like `dockerKeys`, outside `qk` for the same reason. */
export const devServerKeys = {
  all: ["devservers"] as const,
  list: (host: string | null) => ["devservers", host ?? ""] as const,
};

/** Each host's load on the same page: polled like `dockerKeys`, outside `qk` for the same reason. */
export const machineKeys = {
  all: ["machine"] as const,
  status: (host: string | null) => ["machine", host ?? ""] as const,
};

/**
 * Each host's AWS profiles (Settings) and a login under way on one. Outside `qk`: every read runs the AWS
 * CLI, so only the card asks, and a login's link must not change under the reader.
 */
export const awsKeys = {
  list: (host: string | null) => ["aws", host ?? "", "profiles"] as const,
  login: (host: string | null, profile: string, newRegion: string | null) => ["aws", host ?? "", "login", profile, newRegion] as const,
};

/** Each host's DigitalOcean accounts (Settings), a login under way on one and its state: outside `qk` as `awsKeys`. */
export const doctlKeys = {
  list: (host: string | null) => ["doctl", host ?? "", "accounts"] as const,
  login: (host: string | null, account: string, isNew: boolean) => ["doctl", host ?? "", "login", account, isNew] as const,
  status: (host: string | null, id: string) => ["doctl", host ?? "", "status", id] as const,
};

/**
 * Every node's commands, one list per host, for the sync comparison: outside `qk` like `gitKeys` (a
 * snapshot, not refetched under the reader by the reconnect sweep). The write paths invalidate it.
 */
export const commandKeys = {
  all: ["host-commands"] as const,
  list: (host: string | null) => ["host-commands", host ?? ""] as const,
};

/**
 * A node's schedules, one list per host. Outside `qk` like `commandKeys`: `schedules.changed` and
 * the write paths invalidate it, so the reconnect sweep would only add a read.
 */
export const scheduleKeys = {
  all: ["schedules"] as const,
  list: (host: string | null) => ["schedules", host ?? ""] as const,
};

/**
 * A session's notes, per host. Outside `qk` like `commandKeys`: a small list, re-read by its own
 * event and when the panel opens, so the reconnect sweep would only add a read.
 */
export const noteKeys = {
  all: ["notes"] as const,
  list: (host: string | null, sessionId: string) => ["notes", host ?? "", sessionId] as const,
};

/**
 * What claude said in a session, per host. Outside `qk`: read each time Copy opens and still while it
 * is, since text that moves under a selection cannot be copied.
 */
export const messageKeys = {
  list: (host: string | null, sessionId: string) => ["messages", host ?? "", sessionId] as const,
};
