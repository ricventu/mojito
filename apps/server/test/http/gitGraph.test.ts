import { describe, expect, it, vi } from "vitest";
import type { CommitDetails, CommitDiff, GitGraphPage } from "@mojito/shared";
import { GitError } from "../../src/git/git";
import { setup } from "./setup";

const web = { name: "Web", path: "~/repo/web", teamKey: "RIC" };
const HASH = "a".repeat(40);
const page: GitGraphPage = { head: HASH, highlight: null, commits: [], hasMore: false };
const details: CommitDetails = {
  hash: HASH,
  parents: [],
  author: "Me",
  email: "me@x.io",
  date: "2026-10-30T10:00:00+00:00",
  message: "init",
  files: [{ status: "A", path: "a.txt" }],
  moreFiles: 0,
};
const changes = { marker: "changes" };
const BASE = "b".repeat(40);
const diff: CommitDiff = { patch: "@@ -0,0 +1 @@\n+a\n", binary: false, truncated: false };

function withReader(over: Partial<Record<"fetch" | "graph" | "commit" | "diff" | "compare" | "compareDiff", (...a: never[]) => Promise<unknown>>> = {}) {
  const gitRead = {
    fetch: vi.fn(async (_cwd: string) => {}),
    graph: vi.fn(async (_cwd: string, _opts: { skip: number; ticket: string | null; branch: string | null }) => page),
    commit: vi.fn(async (_cwd: string, _hash: string): Promise<CommitDetails | null> => details),
    diff: vi.fn(async (_cwd: string, _hash: string, _path: string, _from: string | null): Promise<CommitDiff | null> => diff),
    compare: vi.fn(async (_cwd: string, _base: string, _head: string): Promise<unknown> => changes),
    compareDiff: vi.fn(
      async (_cwd: string, _base: string, _head: string, _path: string, _from: string | null): Promise<CommitDiff | null> => diff,
    ),
    ...over,
  };
  const ctx = setup({ gitRead: gitRead as never });
  ctx.projects.upsert(web);
  return { ...ctx, gitRead };
}

const base = "/api/projects/Web/git";

describe("POST /api/projects/:name/git/fetch", () => {
  it("fetches in the expanded checkout", async () => {
    const ctx = withReader();
    const res = await ctx.req(`${base}/fetch`, { method: "POST" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(ctx.gitRead.fetch).toHaveBeenCalledWith("/home/me/repo/web");
  });

  it("joins a fetch already running on the checkout, and fetches again once it is done", async () => {
    let finish = () => {};
    const ctx = withReader({ fetch: vi.fn(() => new Promise<void>((resolve) => (finish = resolve))) });
    const first = ctx.req(`${base}/fetch`, { method: "POST" });
    const second = ctx.req(`${base}/fetch`, { method: "POST" });
    await vi.waitFor(() => expect(ctx.gitRead.fetch).toHaveBeenCalledTimes(1));
    finish();
    expect((await first).status).toBe(200);
    expect((await second).status).toBe(200);
    expect(ctx.gitRead.fetch).toHaveBeenCalledTimes(1);
    const third = ctx.req(`${base}/fetch`, { method: "POST" });
    await vi.waitFor(() => expect(ctx.gitRead.fetch).toHaveBeenCalledTimes(2));
    finish();
    expect((await third).status).toBe(200);
  });

  it("answers git's own message as a 409", async () => {
    const ctx = withReader({
      fetch: async () => {
        throw new GitError(["fetch"], "fatal: Could not read from remote repository.\n", 128);
      },
    });
    const res = await ctx.req(`${base}/fetch`, { method: "POST" });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "fatal: Could not read from remote repository." });
  });

  it("404s an unknown project and 400s a missing path, without calling git", async () => {
    const ctx = withReader();
    expect((await ctx.req("/api/projects/Nope/git/fetch", { method: "POST" })).status).toBe(404);
    ctx.exists.mockReturnValue(false);
    expect((await ctx.req(`${base}/fetch`, { method: "POST" })).status).toBe(400);
    expect(ctx.gitRead.fetch).not.toHaveBeenCalled();
  });

  it("is behind the token", async () => {
    const ctx = withReader();
    const res = await ctx.app.request(`${base}/fetch`, { method: "POST" });
    expect(res.status).toBe(401);
    expect(ctx.gitRead.fetch).not.toHaveBeenCalled();
  });
});

describe("GET /api/projects/:name/git/graph", () => {
  it("reads the graph in the expanded checkout, with skip and ticket", async () => {
    const ctx = withReader();
    const res = await ctx.req(`${base}/graph?skip=200&ticket=RIC-5`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(page);
    expect(ctx.gitRead.graph).toHaveBeenCalledWith("/home/me/repo/web", { skip: 200, ticket: "RIC-5", branch: null });
  });

  it("defaults skip to 0 and ticket to null", async () => {
    const ctx = withReader();
    await ctx.req(`${base}/graph`);
    expect(ctx.gitRead.graph).toHaveBeenCalledWith("/home/me/repo/web", { skip: 0, ticket: null, branch: null });
  });

  it("passes a branch picked by name", async () => {
    const ctx = withReader();
    const res = await ctx.req(`${base}/graph?branch=origin%2Ffeature-x`);
    expect(res.status).toBe(200);
    expect(ctx.gitRead.graph).toHaveBeenCalledWith("/home/me/repo/web", { skip: 0, ticket: null, branch: "origin/feature-x" });
  });

  it.each([
    ["branch=-x", "invalid branch"],
    ["branch=", "invalid branch"],
    ["ticket=RIC-5&branch=main", "ticket and branch are exclusive"],
  ])("refuses %s without calling git", async (q, error) => {
    const ctx = withReader();
    const res = await ctx.req(`${base}/graph?${q}`);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error });
    expect(ctx.gitRead.graph).not.toHaveBeenCalled();
  });

  it.each(["skip=-1", "skip=x", "skip=", "skip=1.5", "ticket=../x", "ticket="])("refuses %s without calling git", async (q) => {
    const ctx = withReader();
    const res = await ctx.req(`${base}/graph?${q}`);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: expect.any(String) });
    expect(ctx.gitRead.graph).not.toHaveBeenCalled();
  });

  it("404s an unknown project", async () => {
    const ctx = withReader();
    const res = await ctx.req("/api/projects/Nope/git/graph");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "project not found: Nope" });
    expect(ctx.gitRead.graph).not.toHaveBeenCalled();
  });

  it("400s a project path missing on disk", async () => {
    const ctx = withReader();
    ctx.exists.mockReturnValue(false);
    const res = await ctx.req(`${base}/graph`);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "project path not found: /home/me/repo/web" });
    expect(ctx.gitRead.graph).not.toHaveBeenCalled();
  });

  it("answers git's own message as a 409", async () => {
    const ctx = withReader({
      graph: async () => {
        throw new GitError(["for-each-ref"], "fatal: not a git repository\n", 128);
      },
    });
    const res = await ctx.req(`${base}/graph`);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "fatal: not a git repository" });
  });

  it("cuts git's message at 500 characters, and falls back to the error's own when it is empty", async () => {
    const long = withReader({
      graph: async () => {
        throw new GitError(["log"], "x".repeat(900));
      },
    });
    expect(((await (await long.req(`${base}/graph`)).json()) as { error: string }).error).toHaveLength(500);
    const empty = withReader({
      graph: async () => {
        throw new GitError(["log"], "  ");
      },
    });
    expect(await (await empty.req(`${base}/graph`)).json()).toEqual({ error: "git log failed: no output" });
  });

  it("lets any other error be a 500", async () => {
    const ctx = withReader({
      graph: async () => {
        throw new Error("boom");
      },
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await ctx.req(`${base}/graph`);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "boom" });
  });

  it("is behind the token", async () => {
    const ctx = withReader();
    const res = await ctx.app.request(`${base}/graph`);
    expect(res.status).toBe(401);
    expect(ctx.gitRead.graph).not.toHaveBeenCalled();
  });
});

describe("GET /api/projects/:name/git/commits/:hash", () => {
  it("answers the commit's details", async () => {
    const ctx = withReader();
    const res = await ctx.req(`${base}/commits/${HASH}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(details);
    expect(ctx.gitRead.commit).toHaveBeenCalledWith("/home/me/repo/web", HASH);
  });

  it("404s a hash that is no commit", async () => {
    const ctx = withReader({ commit: async () => null });
    const res = await ctx.req(`${base}/commits/${HASH}`);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "commit not found" });
  });

  it.each(["HEAD~1", "abc12", "ABCDEF1", "g".repeat(7), "a".repeat(41)])("400s the hash %s without calling git", async (hash) => {
    const ctx = withReader();
    const res = await ctx.req(`${base}/commits/${encodeURIComponent(hash)}`);
    expect(res.status).toBe(400);
    expect(ctx.gitRead.commit).not.toHaveBeenCalled();
  });

  it("answers git's message as a 409", async () => {
    const ctx = withReader({
      commit: async () => {
        throw new GitError(["show"], "fatal: bad object", 128);
      },
    });
    const res = await ctx.req(`${base}/commits/${HASH}`);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "fatal: bad object" });
  });

  it("404s an unknown project and is behind the token", async () => {
    const ctx = withReader();
    expect((await ctx.req(`/api/projects/Nope/git/commits/${HASH}`)).status).toBe(404);
    expect((await ctx.app.request(`${base}/commits/${HASH}`)).status).toBe(401);
  });
});

describe("GET /api/projects/:name/git/commits/:hash/diff", () => {
  it("answers one file's diff, with `from` when given", async () => {
    const ctx = withReader();
    const res = await ctx.req(`${base}/commits/${HASH}/diff?path=${encodeURIComponent("src/a b.ts")}&from=old.ts`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(diff);
    expect(ctx.gitRead.diff).toHaveBeenCalledWith("/home/me/repo/web", HASH, "src/a b.ts", "old.ts");
  });

  it("passes null for an absent or empty `from`", async () => {
    const ctx = withReader();
    await ctx.req(`${base}/commits/${HASH}/diff?path=a.txt`);
    await ctx.req(`${base}/commits/${HASH}/diff?path=a.txt&from=`);
    expect(ctx.gitRead.diff).toHaveBeenNthCalledWith(1, "/home/me/repo/web", HASH, "a.txt", null);
    expect(ctx.gitRead.diff).toHaveBeenNthCalledWith(2, "/home/me/repo/web", HASH, "a.txt", null);
  });

  it.each(["", "?path=", "?from=a.txt"])("400s a missing or empty path (%s) without calling git", async (q) => {
    const ctx = withReader();
    const res = await ctx.req(`${base}/commits/${HASH}/diff${q}`);
    expect(res.status).toBe(400);
    expect(ctx.gitRead.diff).not.toHaveBeenCalled();
  });

  it.each(["?path=a%00b", "?path=a.txt&from=b%00c"])("400s a NUL in path or from (%s) without calling git", async (q) => {
    const ctx = withReader();
    const res = await ctx.req(`${base}/commits/${HASH}/diff${q}`);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "path contains a NUL byte" });
    expect(ctx.gitRead.diff).not.toHaveBeenCalled();
  });

  it("400s a bad hash", async () => {
    const ctx = withReader();
    const res = await ctx.req(`${base}/commits/HEAD/diff?path=a.txt`);
    expect(res.status).toBe(400);
    expect(ctx.gitRead.diff).not.toHaveBeenCalled();
  });

  it("404s a hash that is no commit", async () => {
    const ctx = withReader({ diff: async () => null });
    const res = await ctx.req(`${base}/commits/${HASH}/diff?path=a.txt`);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "commit not found" });
  });

  it("answers git's message as a 409 and is behind the token", async () => {
    const ctx = withReader({
      diff: async () => {
        throw new GitError(["show"], "fatal: boom", 128);
      },
    });
    const res = await ctx.req(`${base}/commits/${HASH}/diff?path=a.txt`);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "fatal: boom" });
    expect((await ctx.app.request(`${base}/commits/${HASH}/diff?path=a.txt`)).status).toBe(401);
  });
});

describe("GET /api/projects/:name/git/compare", () => {
  it("answers the reader's changes, in the expanded checkout with both hashes", async () => {
    const ctx = withReader();
    const res = await ctx.req(`${base}/compare?base=${BASE}&head=${HASH}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(changes);
    expect(ctx.gitRead.compare).toHaveBeenCalledWith("/home/me/repo/web", BASE, HASH);
  });

  it("400s a missing or malformed base or head without calling git", async () => {
    const ctx = withReader();
    for (const q of ["", `?head=${HASH}`, `?base=${BASE}`, `?base=zz&head=${HASH}`, `?base=${BASE}&head=--x`]) {
      const res = await ctx.req(`${base}/compare${q}`);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "invalid commit hash" });
    }
    expect(ctx.gitRead.compare).not.toHaveBeenCalled();
  });

  it("404s when the reader answers null", async () => {
    const ctx = withReader({ compare: async () => null });
    const res = await ctx.req(`${base}/compare?base=${BASE}&head=${HASH}`);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "commit not found" });
  });

  it("answers git's words as a 409 and is behind the token", async () => {
    const ctx = withReader({
      compare: async () => {
        throw new GitError(["diff"], "fatal: boom\n", 128);
      },
    });
    const res = await ctx.req(`${base}/compare?base=${BASE}&head=${HASH}`);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "fatal: boom" });
    expect((await ctx.app.request(`${base}/compare?base=${BASE}&head=${HASH}`)).status).toBe(401);
  });
});

describe("GET /api/projects/:name/git/compare/diff", () => {
  const q = `base=${BASE}&head=${HASH}`;

  it("answers the reader's diff, with from passed or null", async () => {
    const ctx = withReader();
    const res = await ctx.req(`${base}/compare/diff?${q}&path=a.txt&from=old.txt`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(diff);
    expect(ctx.gitRead.compareDiff).toHaveBeenCalledWith("/home/me/repo/web", BASE, HASH, "a.txt", "old.txt");
    await ctx.req(`${base}/compare/diff?${q}&path=a.txt`);
    expect(ctx.gitRead.compareDiff).toHaveBeenLastCalledWith("/home/me/repo/web", BASE, HASH, "a.txt", null);
  });

  it("400s a bad hash, a missing path and a NUL, without calling git", async () => {
    const ctx = withReader();
    const bad = await ctx.req(`${base}/compare/diff?base=zz&head=${HASH}&path=a.txt`);
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ error: "invalid commit hash" });
    expect((await ctx.req(`${base}/compare/diff?${q}`)).status).toBe(400);
    expect((await ctx.req(`${base}/compare/diff?${q}&path=a%00.txt`)).status).toBe(400);
    expect((await ctx.req(`${base}/compare/diff?${q}&path=a.txt&from=b%00`)).status).toBe(400);
    expect(ctx.gitRead.compareDiff).not.toHaveBeenCalled();
  });

  it("404s on null, 409s a GitError, 401s without the token", async () => {
    const none = withReader({ compareDiff: async () => null });
    expect((await none.req(`${base}/compare/diff?${q}&path=a.txt`)).status).toBe(404);
    const ctx = withReader({
      compareDiff: async () => {
        throw new GitError(["diff"], "fatal: boom\n", 128);
      },
    });
    const res = await ctx.req(`${base}/compare/diff?${q}&path=a.txt`);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "fatal: boom" });
    expect((await ctx.app.request(`${base}/compare/diff?${q}&path=a.txt`)).status).toBe(401);
  });
});
