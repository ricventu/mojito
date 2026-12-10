import type { BranchChanges, CommitDiff } from "@mojito/shared";
import { GitError, type GitRun } from "./git";
import { MAX_FILES, parseNameStatus, parseNumstat, parsePatch, resolveCommit, withCounts } from "./commit";

// A branch's own changes against its base, read-only: the diff from the merge base to the branch
// tip, so what the base gained since the fork never shows.

/** `merge-base --is-ancestor`: exit 0 yes, 1 no; any other failure is a real error. */
async function isAncestor(cwd: string, a: string, b: string, run: GitRun): Promise<boolean> {
  try {
    await run(["merge-base", "--is-ancestor", a, b], cwd);
    return true;
  } catch (err) {
    if (err instanceof GitError && err.exitCode === 1) return false;
    throw err;
  }
}

async function resolveBoth(cwd: string, base: string, head: string, run: GitRun): Promise<{ base: string; head: string } | null> {
  const [b, h] = await Promise.all([resolveCommit(cwd, base, run), resolveCommit(cwd, head, run)]);
  return b && h ? { base: b, head: h } : null;
}

export async function readBranchChanges(cwd: string, base: string, head: string, run: GitRun): Promise<BranchChanges | null> {
  const r = await resolveBoth(cwd, base, head, run);
  if (!r) return null;
  if (r.base === r.head) return { kind: "none", reason: "even" };

  if (!(await isAncestor(cwd, r.head, r.base, run))) {
    const mergeBase = (await run(["merge-base", r.base, r.head], cwd)).trim();
    const [count, names, numstat] = await Promise.all([
      run(["rev-list", "--count", `${mergeBase}..${r.head}`], cwd),
      run(["diff", "--name-status", "-z", "-M", mergeBase, r.head], cwd),
      run(["diff", "--numstat", "-z", "-M", mergeBase, r.head], cwd),
    ]);
    const files = withCounts(parseNameStatus(names), parseNumstat(numstat));
    return {
      kind: "open",
      mergeBase,
      head: r.head,
      commits: Number(count.trim()),
      files: files.slice(0, MAX_FILES),
      moreFiles: Math.max(0, files.length - MAX_FILES),
    };
  }

  // The head is inside the base: the commit that brought it in is the oldest one on the base's
  // first-parent line that contains the head (a merge through an intermediate branch included).
  // It is the merge only when it has several parents and its first parent lacks the head.
  const [line, containing] = await Promise.all([
    run(["rev-list", "--reverse", "--first-parent", `${r.head}..${r.base}`], cwd),
    run(["rev-list", "--ancestry-path", `${r.head}..${r.base}`], cwd),
  ]);
  const inside = new Set(containing.split("\n").filter(Boolean));
  const m = line.split("\n").find((c) => inside.has(c));
  if (m) {
    const parents = (await run(["rev-list", "--parents", "-n", "1", m], cwd)).trim().split(" ").slice(1);
    if (parents.length > 1 && !(await isAncestor(cwd, r.head, parents[0]!, run))) return { kind: "merged", commit: m };
  }
  return { kind: "none", reason: "no-own-commits" };
}

export async function readBranchDiff(
  cwd: string,
  base: string,
  head: string,
  path: string,
  from: string | null,
  run: GitRun,
): Promise<CommitDiff | null> {
  const r = await resolveBoth(cwd, base, head, run);
  if (!r || r.base === r.head || (await isAncestor(cwd, r.head, r.base, run))) return null;
  const mergeBase = (await run(["merge-base", r.base, r.head], cwd)).trim();
  const paths = [path, ...(from ? [from] : [])].map((p) => `:(top,literal)${p}`);
  const out = await run(["diff", "--no-color", "--no-ext-diff", "-M", mergeBase, r.head, "--", ...paths], cwd);
  return parsePatch(out);
}
