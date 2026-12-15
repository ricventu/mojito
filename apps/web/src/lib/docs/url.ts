// The docs page keeps its state in the url: `ticket` groups that ticket's documents on top (and
// picks its worktree, server side), `branch` picks a worktree without one, `path` opens one document. This is the one codec, so the page,
// its links and every entry point agree.

import { isDocPath, isValidBranchName, isValidTicket, type SessionMeta } from "@mojito/shared";

export interface DocsView {
  /** A peer's name (`?host=`), as written; null is this instance. Resolved by `useHost`. */
  host: string | null;
  ticket: string | null;
  /** The branch whose worktree is read (a session without a ticket); never together with a ticket. */
  branch: string | null;
  path: string | null;
}

/** Only what makes sense survives: a bad ticket or branch, or a path that is no document, is dropped; a ticket wins over a branch. */
export function parseDocsSearch(params: URLSearchParams): DocsView {
  const host = params.get("host");
  const ticket = params.get("ticket");
  const branch = params.get("branch");
  const path = params.get("path");
  const validTicket = ticket !== null && isValidTicket(ticket) ? ticket : null;
  return {
    host: host || null,
    ticket: validTicket,
    branch: !validTicket && branch !== null && isValidBranchName(branch) ? branch : null,
    path: path !== null && isDocPath(path) ? path : null,
  };
}

/** A leading `./` is dropped: `./docs/a.md` and `docs/a.md` are one document, so one url. */
export function docsHref(project: string, view: Partial<DocsView> = {}): string {
  const params = new URLSearchParams();
  if (view.host) params.set("host", view.host);
  if (view.ticket) params.set("ticket", view.ticket);
  if (view.branch) params.set("branch", view.branch);
  if (view.path) params.set("path", view.path.replace(/^(\.\/)+/, ""));
  const qs = params.toString();
  return `/docs/${encodeURIComponent(project)}${qs ? `?${qs}` : ""}`;
}

/**
 * A session's documents, or the one at `path`: its ticket's, else those of the worktree it worked in,
 * else the checkout's (as `sessionGitHref`). Null without a project.
 */
export function sessionDocsHref(
  session: Pick<SessionMeta, "project" | "ticket" | "branch">,
  host: string | null,
  path: string | null = null,
): string | null {
  if (!session.project) return null;
  return docsHref(session.project, { host, path, ...(session.ticket ? { ticket: session.ticket } : { branch: session.branch ?? null }) });
}
