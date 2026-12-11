// The git graph of a project's checkout (RIC-505): read-only, one page of commits at a time.

/** A branch or tag name on a commit; `worktree` marks a local branch checked out in a live worktree. */
export interface GraphRef {
  name: string;
  kind: "local" | "remote" | "tag";
  worktree?: true;
}

export interface GraphCommit {
  hash: string;
  parents: string[];
  author: string;
  /** Author date, strict ISO 8601. */
  date: string;
  subject: string;
  refs: GraphRef[];
}

/** One branch measured against a base: `ahead`/`behind` are exact whatever part of the log is loaded. */
export interface GraphHighlight {
  branch: string;
  tip: string;
  base: string;
  baseTip: string;
  ahead: number;
  behind: number;
  merged: boolean;
}

/** A branch the git page's menu offers: a local one or an `origin/` one, never a tag. */
export interface GraphBranch {
  name: string;
  kind: "local" | "remote";
  /** A local branch checked out in a live worktree. */
  worktree?: true;
  /** The local branch HEAD points at in the project's checkout. */
  checkedOut?: true;
}

/** `highlight` is only set on the first page; `head` is null on an empty repo. */
export interface GitGraphPage {
  head: string | null;
  highlight: GraphHighlight | null;
  commits: GraphCommit[];
  hasMore: boolean;
  /** Every local then `origin/` branch: on the first page only, and absent from an older peer. */
  branches?: GraphBranch[];
}

export interface CommitFile {
  status: string;
  path: string;
  /** The old path of a rename or copy. */
  from?: string;
  /** Lines added and removed; absent for a binary file, and from an older peer. */
  added?: number;
  removed?: number;
}

export interface CommitDetails {
  hash: string;
  parents: string[];
  author: string;
  email: string;
  date: string;
  message: string;
  files: CommitFile[];
  /** Files past the cap that are not listed. */
  moreFiles: number;
}

export interface CommitDiff {
  patch: string;
  binary: boolean;
  truncated: boolean;
}

/** A commit hash as the graph sends it and the commit routes take it: abbreviated or full, lowercase. */
export const HASH_RE = /^[0-9a-f]{7,40}$/;

/** A Linear ticket id: team key, dash, number. */
export const TICKET_RE = /^[A-Za-z][A-Za-z0-9]*-\d+$/;

export const isValidHash = (s: string): boolean => HASH_RE.test(s);

export const isValidTicket = (s: string): boolean => TICKET_RE.test(s);

/**
 * A branch name's shape: 1-255 characters, no control character, space or `~ ^ : ? * [ \`, not
 * starting with `-` or `/`. Only a shape check: the server matches the name against the refs it
 * listed and never hands it to git, so a name git would forbid (`..`, `@{`) is simply not found.
 */
export const BRANCH_RE = /^(?![-/])[^\x00-\x20\x7f~^:?*[\\]{1,255}$/;

export const isValidBranchName = (s: string): boolean => BRANCH_RE.test(s);

/** A branch's own changes against its base: its files, "merged" with the merge that took it in, or nothing of its own. */
export type BranchChanges =
  | { kind: "open"; mergeBase: string; head: string; commits: number; files: CommitFile[]; moreFiles: number }
  | { kind: "merged"; commit: string }
  | { kind: "none"; reason: "even" | "no-own-commits" };
