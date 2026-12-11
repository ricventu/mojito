// What the highlighted branch covers and the strip text that says where it stands.

import type { GraphHighlight } from "@mojito/shared";

/**
 * The branch's own commits within the loaded window: its first-parent run from `tip` down to
 * (excluding) the first commit on the base's first-parent run. Empty for a branch fast-forwarded
 * into the base (its commits are the base's now) and for one cut at the base tip.
 */
export function highlightChain(
  commits: { hash: string; parents: string[] }[],
  tip: string,
  baseTip: string,
): Set<string> {
  const byHash = new Map(commits.map((c) => [c.hash, c]));
  const run = (from: string, stop: (h: string) => boolean): Set<string> => {
    const seen = new Set<string>();
    for (let h: string | undefined = from; h && byHash.has(h) && !stop(h) && !seen.has(h); h = byHash.get(h)!.parents[0]) {
      seen.add(h);
    }
    return seen;
  };
  const base = run(baseTip, () => false);
  return run(tip, (h) => base.has(h));
}

/**
 * The chain the page draws: none without a highlight or without a base. With no base there is
 * nothing to measure against, so the whole first-parent line would count as the branch's own and
 * every side branch would be dimmed.
 */
export function highlightedCommits(
  commits: { hash: string; parents: string[] }[],
  h: GraphHighlight | null,
): Set<string> {
  return h && h.base ? highlightChain(commits, h.tip, h.baseTip) : new Set();
}

/** Local `main` and `origin/main`: the same branch once a leading `origin/` is dropped. */
const twins = (a: string, b: string) => a.replace(/^origin\//, "") === b.replace(/^origin\//, "");

/**
 * The strip under the header, or null for none: `branch` is the name the branch menu shows (null
 * when no branch is shown) and `detail` the rest of the line. "Even with" is decided by comparing
 * tips: the server's `merged` (ahead = 0) cannot tell a fresh branch from a merged one. Only a named
 * branch (a ticket's or a pick) says "merged", and never the base's twin: the checkout and a local
 * `main` 0 ahead of their base are only behind it. A pick the answer does not carry (a name the repo
 * lacks, or an older peer that ignored `branch=` and answered its checkout) reads "No branch".
 */
export function highlightSummary(
  h: GraphHighlight | null,
  pick: { ticket: string | null; branch: string | null },
): { branch: string | null; detail: string } | null {
  if (pick.branch !== null && h?.branch !== pick.branch) return { branch: null, detail: `No branch ${pick.branch}` };
  if (!h) return pick.ticket ? { branch: null, detail: `No branch for ${pick.ticket}` } : null;
  if (!h.base) return { branch: h.branch, detail: "" };
  if (h.tip === h.baseTip) return { branch: h.branch, detail: ` · even with ${h.base}` };
  const named = pick.ticket !== null || pick.branch !== null;
  if (h.merged && named && !twins(h.branch, h.base)) return { branch: h.branch, detail: ` · merged into ${h.base}` };
  return { branch: h.branch, detail: ` · ${h.ahead} ahead · ${h.behind} behind ${h.base}` };
}

/**
 * The branch menu's checked item: the pick, else the ticket's branch, else the checkout (null).
 * A ticket with no branch checks nothing (undefined): the page is not the checkout's.
 */
export function menuCurrent(
  pick: { ticket: string | null; branch: string | null },
  h: GraphHighlight | null,
): string | null | undefined {
  if (pick.branch !== null) return pick.branch;
  if (pick.ticket !== null) return h?.branch ?? undefined;
  return null;
}

/** Whether a menu pick changes the view: a tap on the item already checked pushes nothing. */
export const pickChanges = (current: string | null | undefined, name: string | null): boolean => name !== current;
