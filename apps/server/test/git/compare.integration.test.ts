import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readGit } from "../../src/git/git";
import { readBranchChanges, readBranchDiff } from "../../src/git/compare";

// Real git, in a temp dir, with the user's own git config out of the way.
const saved = { global: process.env.GIT_CONFIG_GLOBAL, nosystem: process.env.GIT_CONFIG_NOSYSTEM };
beforeAll(() => {
  process.env.GIT_CONFIG_GLOBAL = "/dev/null";
  process.env.GIT_CONFIG_NOSYSTEM = "1";
});
afterAll(() => {
  for (const [key, value] of [["GIT_CONFIG_GLOBAL", saved.global], ["GIT_CONFIG_NOSYSTEM", saved.nosystem]] as const) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

let root: string;
let repo: string;
let fork: string;

function write(file: string, text: string): void {
  mkdirSync(dirname(join(repo, file)), { recursive: true });
  writeFileSync(join(repo, file), text);
}
function commit(file: string, text: string, message: string): void {
  write(file, text);
  git(repo, "add", "-A");
  git(repo, "commit", "-qm", message);
}
const rev = (name: string) => git(repo, "rev-parse", name);
const changes = (base: string, head: string) => readBranchChanges(repo, rev(base), rev(head), readGit);

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "mojito-compare-"));
  repo = join(root, "repo");
  mkdirSync(repo);
  git(repo, "init", "-q", "-b", "main");
  git(repo, "config", "user.name", "Test");
  git(repo, "config", "user.email", "test@example.com");
  commit("a.txt", "one\ntwo\nthree\n", "base");
  fork = rev("HEAD");
  git(repo, "checkout", "-q", "-b", "feat");
  commit("f.txt", "x\n", "feat 1");
  commit("f.txt", "x\ny\n", "feat 2");
  git(repo, "checkout", "-q", "main");
  commit("m.txt", "m\n", "main moved");
  return () => rmSync(root, { recursive: true, force: true });
});

describe("readBranchChanges", () => {
  it("lists only the branch's own files when main moved on", async () => {
    const r = await changes("main", "feat");
    expect(r).toMatchObject({ kind: "open", commits: 2, mergeBase: fork, head: rev("feat"), moreFiles: 0 });
    if (r?.kind !== "open") throw new Error("not open");
    expect(r.files.map((f) => f.path)).toEqual(["f.txt"]);
    expect(r.files[0]).toMatchObject({ status: "A", added: 2, removed: 0 });
  });

  it("keeps a rename a rename", async () => {
    git(repo, "checkout", "-q", "-b", "ren", fork);
    git(repo, "mv", "a.txt", "b.txt");
    write("b.txt", "one\ntwo\nthree\nfour\n");
    git(repo, "add", "-A");
    git(repo, "commit", "-qm", "rename");
    git(repo, "checkout", "-q", "main");
    const r = await changes("main", "ren");
    if (r?.kind !== "open") throw new Error("not open");
    expect(r.files).toEqual([{ status: "R", from: "a.txt", path: "b.txt", added: 1, removed: 0 }]);
    const d = await readBranchDiff(repo, rev("main"), rev("ren"), "b.txt", "a.txt", readGit);
    // A rename's diff is one hunk over the kept lines; a delete + add would be two, `-one` and `+one`.
    const lines = d?.patch.split("\n") ?? [];
    expect(lines.filter((l) => l.startsWith("@@"))).toHaveLength(1);
    expect(lines).toContain(" one");
    expect(lines).toContain("+four");
    expect(lines).not.toContain("-one");
    expect(lines).not.toContain("+one");
  });

  it("lists root-relative paths and reads their diff from a subdirectory project", async () => {
    git(repo, "checkout", "-q", "-b", "sub", fork);
    write("app/src/x.ts", "sub\n");
    write("top.txt", "top\n");
    git(repo, "add", "-A");
    git(repo, "commit", "-qm", "sub");
    git(repo, "checkout", "-q", "main");
    const cwd = join(repo, "app");
    mkdirSync(cwd, { recursive: true });
    const r = await readBranchChanges(cwd, rev("main"), rev("sub"), readGit);
    if (r?.kind !== "open") throw new Error("not open");
    expect(r.files.map((f) => f.path)).toEqual(["app/src/x.ts", "top.txt"]);
    const d = await readBranchDiff(cwd, rev("main"), rev("sub"), "app/src/x.ts", null, readGit);
    expect(d?.patch).toContain("+sub");
    expect(d?.patch).not.toContain("+top");
  });

  it("reads a bracketed path literally", async () => {
    git(repo, "checkout", "-q", "-b", "br", fork);
    write("src/[id].ts", "bracket\n");
    write("src/i.ts", "plain\n");
    git(repo, "add", "-A");
    git(repo, "commit", "-qm", "brackets");
    git(repo, "checkout", "-q", "main");
    const d = await readBranchDiff(repo, rev("main"), rev("br"), "src/[id].ts", null, readGit);
    expect(d?.patch).toContain("+bracket");
    expect(d?.patch).not.toContain("+plain");
  });

  it("answers merged with the commit that brought it in", async () => {
    git(repo, "merge", "-q", "--no-ff", "-m", "merge feat", "feat");
    expect(await changes("main", "feat")).toEqual({ kind: "merged", commit: rev("HEAD") });
  });

  it("finds the merge that brought it in through an intermediate branch", async () => {
    git(repo, "checkout", "-q", "-b", "develop", fork);
    git(repo, "merge", "-q", "--no-ff", "-m", "merge feat into develop", "feat");
    git(repo, "checkout", "-q", "main");
    git(repo, "merge", "-q", "--no-ff", "-m", "merge develop", "develop");
    expect(await changes("main", "feat")).toEqual({ kind: "merged", commit: rev("HEAD") });
  });

  it("never takes a later side branch's merge", async () => {
    git(repo, "branch", "fresh", "main");
    git(repo, "checkout", "-q", "-b", "side");
    commit("s.txt", "s\n", "side");
    git(repo, "checkout", "-q", "main");
    git(repo, "merge", "-q", "--no-ff", "-m", "merge side", "side");
    expect(await changes("main", "fresh")).toEqual({ kind: "none", reason: "no-own-commits" });
  });

  it("answers no-own-commits for a fast-forward merge", async () => {
    git(repo, "checkout", "-q", "-b", "ff", fork);
    commit("g.txt", "g\n", "ff work");
    git(repo, "checkout", "-q", "main");
    git(repo, "reset", "-q", "--hard", fork);
    git(repo, "merge", "-q", "--ff-only", "ff");
    commit("later.txt", "l\n", "main moves on");
    expect(await changes("main", "ff")).toEqual({ kind: "none", reason: "no-own-commits" });
  });

  it("answers even when the tips match", async () => {
    expect(await changes("main", "main")).toEqual({ kind: "none", reason: "even" });
  });

  it("answers null for a hash git does not know", async () => {
    expect(await readBranchChanges(repo, rev("main"), "0".repeat(40), readGit)).toBeNull();
  });
});
