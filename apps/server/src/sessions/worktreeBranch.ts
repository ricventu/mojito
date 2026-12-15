import { readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";

// Which branch a session works on, read from git's own files and not by running git: it is asked
// on every hook, one per tool call.

/** A working tree's git folder (`.git`, or `.git/worktrees/<name>` for a linked one) and its repo's. */
interface Tree {
  gitDir: string;
  commonDir: string;
}

const read = (path: string): string | null => {
  try {
    return readFileSync(path, "utf8").trim();
  } catch {
    return null;
  }
};

/** The working tree a folder is in: the nearest `.git` up from it. A folder since deleted reads as the one around it. */
function treeOf(dir: string): Tree | null {
  if (!isAbsolute(dir)) return null;
  for (let at = resolve(dir); ; at = dirname(at)) {
    const dotGit = join(at, ".git");
    const stat = statSync(dotGit, { throwIfNoEntry: false });
    if (stat) {
      const link = stat.isFile() ? /^gitdir: (.+)$/m.exec(read(dotGit) ?? "")?.[1] : undefined;
      if (stat.isFile() && !link) return null;
      const gitDir = realpathSync(link ? resolve(at, link) : dotGit);
      return { gitDir, commonDir: realpathSync(resolve(gitDir, read(join(gitDir, "commondir")) ?? ".")) };
    }
    if (dirname(at) === at) return null;
  }
}

/** The branch a git folder has checked out; null when detached (a rebase), or when its HEAD is a reftable's stub. */
function headBranch(gitDir: string): string | null {
  const name = /^ref: refs\/heads\/(.+)$/.exec(read(join(gitDir, "HEAD")) ?? "")?.[1];
  return name && name !== ".invalid" ? name : null;
}

function inSomeWorktree(commonDir: string, branch: string): boolean {
  const trees = join(commonDir, "worktrees");
  try {
    return readdirSync(trees).some((name) => headBranch(join(trees, name)) === branch);
  } catch {
    return false; // git removes the folder with the last worktree
  }
}

/**
 * The branch of the last worktree a session worked in, given where claude is now (`cwd`, from a
 * hook) and the last answer. A session is started in the project's checkout and moves by itself —
 * `EnterWorktree`, or a plain `cd` — and often comes back to the checkout with its work still in the
 * worktree: so the last one stays until that worktree is gone. Null is the checkout, whatever its
 * branch. Another repo's folder, or none, says nothing and leaves the last answer.
 */
export function worktreeBranch(checkout: string, cwd: string, last: string | null): string | null {
  try {
    const home = treeOf(checkout);
    const here = treeOf(cwd);
    if (!home || !here || home.commonDir !== here.commonDir) return last;
    if (here.gitDir !== home.gitDir) return headBranch(here.gitDir) ?? last;
    return last !== null && inSomeWorktree(home.commonDir, last) ? last : null;
  } catch {
    return last;
  }
}
