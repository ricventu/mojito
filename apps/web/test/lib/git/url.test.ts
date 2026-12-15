import { describe, expect, it } from "vitest";
import { gitHref, parseGitSearch, sessionGitHref } from "@/lib/git/url";

const parse = (qs: string) => parseGitSearch(new URLSearchParams(qs));
const NONE = { host: null, ticket: null, branch: null, changes: false, commit: null, file: null, from: null };

describe("gitHref", () => {
  it("builds the project path with no view", () => {
    expect(gitHref("mojito")).toBe("/git/mojito");
  });

  it("encodes the project and the params, in a fixed order", () => {
    expect(gitHref("my proj", { file: "a b.txt", commit: "abc1234", ticket: "RIC-5" })).toBe(
      "/git/my%20proj?ticket=RIC-5&commit=abc1234&file=a+b.txt",
    );
  });

  it("omits null and undefined", () => {
    expect(gitHref("p", { ticket: null, commit: "abc1234", file: undefined })).toBe("/git/p?commit=abc1234");
  });

  it("writes host first", () => {
    expect(gitHref("p", { host: "mac", ticket: "RIC-5" })).toBe("/git/p?host=mac&ticket=RIC-5");
  });

  it("writes from after file", () => {
    expect(gitHref("p", { commit: "abc1234", from: "old.ts", file: "new.ts" })).toBe(
      "/git/p?commit=abc1234&file=new.ts&from=old.ts",
    );
  });
});

describe("parseGitSearch", () => {
  it("round-trips a full view", () => {
    const view = { host: "mac", ticket: "RIC-5", branch: null, changes: false, commit: "abc1234", file: "a b/é.txt", from: "old name.txt" };
    const href = gitHref("my proj", view);
    expect(parseGitSearch(new URL(href, "http://x").searchParams)).toEqual(view);
  });

  it("reads nothing from an empty query", () => {
    expect(parse("")).toEqual(NONE);
  });

  it("drops a commit that is not a hash", () => {
    expect(parse("commit=HEAD&file=a.ts")).toEqual(NONE);
    expect(parse("commit=abc12")).toEqual(NONE);
    expect(parse("commit=ABC1234")).toEqual(NONE);
  });

  it("drops file and from without a commit", () => {
    expect(parse("file=a.ts&from=b.ts")).toEqual(NONE);
  });

  it("drops from without a file", () => {
    expect(parse("commit=abc1234&from=b.ts")).toEqual({ ...NONE, commit: "abc1234" });
  });

  it("drops an empty file", () => {
    expect(parse("commit=abc1234&file=")).toEqual({ ...NONE, commit: "abc1234" });
  });

  it("keeps a host as written", () => {
    expect(parse("host=mac&commit=abc1234")).toEqual({ ...NONE, host: "mac", commit: "abc1234" });
    expect(parse("host=")).toEqual(NONE);
  });

  it("keeps a ticket only in its shape", () => {
    expect(parse("ticket=RIC-505").ticket).toBe("RIC-505");
    expect(parse("ticket=nope").ticket).toBeNull();
    expect(parse("ticket=RIC-5;rm").ticket).toBeNull();
  });

  it("keeps a branch only in its shape", () => {
    expect(parse("branch=origin/feature-x").branch).toBe("origin/feature-x");
    expect(parse("branch=-x").branch).toBeNull();
    expect(parse("branch=").branch).toBeNull();
  });

  it("keeps the ticket when a url carries both, so the server never gets both", () => {
    expect(parse("ticket=RIC-5&branch=main")).toEqual({ ...NONE, ticket: "RIC-5" });
  });

  it("writes a branch after the ticket's place, encoded", () => {
    expect(gitHref("Mojito", { host: "mac", branch: "origin/x" })).toBe("/git/Mojito?host=mac&branch=origin%2Fx");
  });

  it("round-trips a branch", () => {
    const view = { ...NONE, host: "mac", branch: "ricventu/spike", changes: true, file: "a.ts" };
    expect(parseGitSearch(new URL(gitHref("p", view), "http://x").searchParams)).toEqual(view);
  });
});

describe("changes", () => {
  const HASH = "a".repeat(40);

  it("is set by changes=1", () => {
    expect(parse("changes=1")).toEqual({ ...NONE, changes: true });
  });

  it("yields to a valid commit", () => {
    expect(parse(`changes=1&commit=${HASH}`)).toEqual({ ...NONE, commit: HASH });
  });

  it("keeps a file of the branch", () => {
    expect(parse("changes=1&file=a.ts&from=b.ts")).toEqual({ ...NONE, changes: true, file: "a.ts", from: "b.ts" });
  });

  it("is off for anything but 1", () => {
    expect(parse("changes=yes").changes).toBe(false);
  });

  it("round-trips through gitHref", () => {
    expect(gitHref("Web", { ticket: "RIC-1", changes: true })).toBe("/git/Web?ticket=RIC-1&changes=1");
  });
});

describe("sessionGitHref", () => {
  it("opens on the worktree a session without a ticket worked in", () => {
    expect(sessionGitHref({ project: "Web", ticket: null, branch: "feat/x" }, null)).toBe("/git/Web?branch=feat%2Fx");
    expect(sessionGitHref({ project: "Web", ticket: null, branch: "feat/x" }, "mac")).toBe("/git/Web?host=mac&branch=feat%2Fx");
  });

  it("is the ticket's with one, the checkout with neither (an older peer sends no branch), none in General", () => {
    expect(sessionGitHref({ project: "Web", ticket: "RIC-1", branch: "feat/x" }, null)).toBe("/git/Web?ticket=RIC-1");
    expect(sessionGitHref({ project: "Web", ticket: null, branch: null }, null)).toBe("/git/Web");
    expect(sessionGitHref({ project: "Web", ticket: null }, null)).toBe("/git/Web");
    expect(sessionGitHref({ project: null, ticket: null, branch: null }, null)).toBeNull();
  });
});
