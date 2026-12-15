import { describe, expect, it } from "vitest";
import { docsHref, parseDocsSearch, sessionDocsHref } from "@/lib/docs/url";

const parse = (qs: string) => parseDocsSearch(new URLSearchParams(qs));

describe("docsHref", () => {
  it("encodes the project, even with a space", () => {
    expect(docsHref("Mojito v2")).toBe("/docs/Mojito%20v2");
  });

  it("adds the ticket and the path, dropping a leading ./", () => {
    expect(docsHref("Mojito v2", { ticket: "RIC-506", path: "./docs/a.md" })).toBe(
      "/docs/Mojito%20v2?ticket=RIC-506&path=docs%2Fa.md",
    );
  });

  it("writes host first", () => {
    expect(docsHref("p", { host: "mac", path: "./a.md" })).toBe("/docs/p?host=mac&path=a.md");
  });

  it("omits null and undefined", () => {
    expect(docsHref("p", { host: null, ticket: null, path: undefined })).toBe("/docs/p");
  });
});

describe("parseDocsSearch", () => {
  it("round-trips a host, a ticket and a path", () => {
    const view = { host: "mac", ticket: "RIC-5", branch: null, path: "with space/perché.md" };
    const href = docsHref("p", view);
    expect(parse(href.split("?")[1]!)).toEqual(view);
  });

  it("drops a bad ticket and a path that is no document", () => {
    expect(parse("ticket=../x&path=x.txt")).toEqual({ host: null, ticket: null, branch: null, path: null });
    expect(parse("path=../a.md")).toEqual({ host: null, ticket: null, branch: null, path: null });
  });

  it("round-trips a branch, which a ticket wins over; drops a bad one", () => {
    const view = { host: null, ticket: null, branch: "feat/x", path: "a.md" };
    expect(docsHref("p", view)).toBe("/docs/p?branch=feat%2Fx&path=a.md");
    expect(parse(docsHref("p", view).split("?")[1]!)).toEqual(view);
    expect(parse("ticket=RIC-5&branch=x")).toEqual({ host: null, ticket: "RIC-5", branch: null, path: null });
    expect(parse("branch=-x")).toEqual({ host: null, ticket: null, branch: null, path: null });
  });

  it("keeps a host as written", () => {
    expect(parse("host=mac")).toEqual({ host: "mac", ticket: null, branch: null, path: null });
  });

  it("reads nothing as nothing", () => {
    expect(parse("")).toEqual({ host: null, ticket: null, branch: null, path: null });
    expect(parse("host=")).toEqual({ host: null, ticket: null, branch: null, path: null });
  });
});

describe("sessionDocsHref", () => {
  it("reads the worktree a session without a ticket worked in, the list or one document", () => {
    const session = { project: "Web", ticket: null, branch: "feat/x" };
    expect(sessionDocsHref(session, null)).toBe("/docs/Web?branch=feat%2Fx");
    expect(sessionDocsHref(session, "mac", "./a.md")).toBe("/docs/Web?host=mac&branch=feat%2Fx&path=a.md");
  });

  it("is the ticket's with one, the checkout with neither, none in General", () => {
    expect(sessionDocsHref({ project: "Web", ticket: "RIC-1", branch: "feat/x" }, null)).toBe("/docs/Web?ticket=RIC-1");
    expect(sessionDocsHref({ project: "Web", ticket: null }, null)).toBe("/docs/Web");
    expect(sessionDocsHref({ project: null, ticket: null, branch: null }, null)).toBeNull();
  });
});
