// The git page keeps its state in the url: `ticket` or `branch` picks the highlighted branch, `commit` opens
// the details sheet, `file` (+ `from` for a rename or copy) its diff. This is the one codec, so
// the page and every entry point agree.

import { isValidBranchName, isValidHash, isValidTicket, type SessionMeta } from "@mojito/shared";

export interface GitView {
  /** A peer's name (`?host=`), as written; null is this instance. Resolved by `useHost`. */
  host: string | null;
  ticket: string | null;
  /** A branch picked by name from the strip's menu (`?branch=`); never together with a ticket. */
  branch: string | null;
  /** The branch's Changes view (`changes=1`); never together with a commit. */
  changes: boolean;
  commit: string | null;
  file: string | null;
  from: string | null;
}

/**
 * Only what makes sense survives: a file needs a commit or Changes, a `from` needs a file; a commit
 * wins over Changes; a ticket wins over a branch (the entry points write `ticket`, and the server
 * refuses both).
 */
export function parseGitSearch(params: URLSearchParams): GitView {
  const host = params.get("host");
  const ticket = params.get("ticket");
  const branch = params.get("branch");
  const commit = params.get("commit");
  const file = params.get("file");
  const from = params.get("from");
  const validCommit = commit !== null && isValidHash(commit) ? commit : null;
  const changes = params.get("changes") === "1" && !validCommit;
  const validFile = (validCommit || changes) && file ? file : null;
  const validTicket = ticket !== null && isValidTicket(ticket) ? ticket : null;
  return {
    host: host || null,
    ticket: validTicket,
    branch: !validTicket && branch !== null && isValidBranchName(branch) ? branch : null,
    changes,
    commit: validCommit,
    file: validFile,
    from: validFile && from ? from : null,
  };
}

export function gitHref(project: string, view: Partial<GitView> = {}): string {
  const params = new URLSearchParams();
  for (const key of ["host", "ticket", "branch", "changes", "commit", "file", "from"] as const) {
    const value = view[key];
    if (value === true) params.set(key, "1");
    else if (value && typeof value === "string") params.set(key, value);
  }
  const qs = params.toString();
  return `/git/${encodeURIComponent(project)}${qs ? `?${qs}` : ""}`;
}

/**
 * A session's Git link: its ticket's branch, else the one of the worktree it worked in, else the
 * checkout's — where every session starts, so a session without a ticket showed `main` while its
 * work was in a worktree. Null without a project.
 */
export function sessionGitHref(session: Pick<SessionMeta, "project" | "ticket" | "branch">, host: string | null): string | null {
  if (!session.project) return null;
  return gitHref(session.project, session.ticket ? { host, ticket: session.ticket } : { host, branch: session.branch ?? null });
}
