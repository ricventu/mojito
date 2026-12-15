import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { worktreeBranch } from "../../src/sessions/worktreeBranch";

// Real git, in a temp dir, with the user's own config kept out.
const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
const init = (dir: string) => {
  mkdirSync(dir);
  git(dir, "init", "-q", "-b", "main");
  git(dir, "-c", "user.name=T", "-c", "user.email=t@example.com", "commit", "-q", "--allow-empty", "-m", "init");
};

let root: string;
let repo: string;
let tree: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "mojito-wt-"));
  repo = join(root, "repo");
  tree = join(repo, ".worktrees", "x");
  init(repo);
  git(repo, "worktree", "add", "-q", tree, "-b", "feat/x");
  return () => rmSync(root, { recursive: true, force: true });
});

describe("worktreeBranch", () => {
  it("is the branch of the worktree the session is in, from a subfolder and for a subfolder project too", () => {
    mkdirSync(join(tree, "web", "src"), { recursive: true });
    mkdirSync(join(repo, "web"));
    expect(worktreeBranch(repo, tree, null)).toBe("feat/x");
    expect(worktreeBranch(join(repo, "web"), join(tree, "web", "src"), null)).toBe("feat/x");
  });

  it("is none in the checkout, whatever its branch", () => {
    git(repo, "switch", "-q", "-c", "feat/here");
    expect(worktreeBranch(repo, repo, null)).toBeNull();
  });

  it("follows a branch renamed in its worktree, and the next worktree", () => {
    git(tree, "branch", "-m", "feat/y");
    expect(worktreeBranch(repo, tree, "feat/x")).toBe("feat/y");
    git(repo, "worktree", "add", "-q", join(root, "z"), "-b", "feat/z");
    expect(worktreeBranch(repo, join(root, "z"), "feat/y")).toBe("feat/z");
  });

  it("stays on the last worktree once back in the checkout, until that worktree is gone", () => {
    expect(worktreeBranch(repo, repo, "feat/x")).toBe("feat/x");
    git(repo, "worktree", "remove", tree);
    expect(worktreeBranch(repo, repo, "feat/x")).toBeNull();
    // claude still reporting the removed folder reads as the checkout around it.
    expect(worktreeBranch(repo, tree, "feat/x")).toBeNull();
  });

  it("keeps the last one while the worktree's HEAD is detached (a rebase)", () => {
    git(tree, "switch", "-q", "--detach");
    expect(worktreeBranch(repo, tree, "feat/x")).toBe("feat/x");
    expect(worktreeBranch(repo, tree, null)).toBeNull();
  });

  it("learns nothing from another repo, no repo, or a session with no folder of its own", () => {
    const other = join(root, "other");
    init(other);
    git(other, "worktree", "add", "-q", join(root, "other-x"), "-b", "theirs");
    expect(worktreeBranch(repo, join(root, "other-x"), "feat/x")).toBe("feat/x");
    expect(worktreeBranch(repo, root, "feat/x")).toBe("feat/x");
    expect(worktreeBranch("", tree, null)).toBeNull();
    expect(worktreeBranch(root, tree, null)).toBeNull();
  });
});
