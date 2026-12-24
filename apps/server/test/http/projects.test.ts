import { describe, expect, it } from "vitest";
import { setup } from "./setup";

const web = { name: "Web", path: "/repo/web", teamKey: "RIC" };

describe("GET /api/projects", () => {
  it("lists the projects", async () => {
    const { req, projects } = setup();
    projects.upsert(web);
    const res = await req("/api/projects");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([web]);
  });
});

describe("POST /api/projects", () => {
  it("creates a project and refreshes the board", async () => {
    const { req, projects, refresh } = setup();
    const res = await req("/api/projects", { method: "POST", json: web });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual(web);
    expect(projects.get("Web")).toEqual(web);
    expect(refresh).toHaveBeenCalled();
  });

  it("refuses a relative path", async () => {
    const { req, projects } = setup();
    const res = await req("/api/projects", { method: "POST", json: { ...web, path: "repo/web" } });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toMatch(/path/);
    expect(projects.list()).toEqual([]);
  });

  it("refuses a path that does not exist", async () => {
    const { req, projects, exists } = setup();
    exists.mockReturnValue(false);
    const res = await req("/api/projects", { method: "POST", json: web });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "project path not found: /repo/web" });
    expect(exists).toHaveBeenCalledWith("/repo/web");
    expect(projects.list()).toEqual([]);
  });

  it("keeps a path under the home directory as typed, checking it expanded", async () => {
    const { req, projects, exists } = setup();
    const res = await req("/api/projects", { method: "POST", json: { ...web, path: "~/repo/web" } });
    expect(res.status).toBe(201);
    expect(exists).toHaveBeenCalledWith("/home/me/repo/web");
    expect(projects.get("Web")?.path).toBe("~/repo/web");
  });

  it("names the expanded path when a home path does not exist", async () => {
    const { req, exists } = setup();
    exists.mockReturnValue(false);
    const res = await req("/api/projects", { method: "POST", json: { ...web, path: "~/gone" } });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "project path not found: /home/me/gone" });
  });

  it("refuses a name that already exists", async () => {
    const { req, projects } = setup();
    projects.upsert(web);
    const res = await req("/api/projects", { method: "POST", json: { ...web, path: "/repo/other" } });
    expect(res.status).toBe(409);
    expect(projects.get("Web")?.path).toBe("/repo/web");
  });

  it("refuses a malformed body with a readable message", async () => {
    const { req } = setup();
    const res = await req("/api/projects", { method: "POST", json: { ...web, teamKey: "ric" } });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toMatch(/teamKey/);
  });

  it("refuses a body that is not JSON", async () => {
    const { app } = setup();
    const res = await app.request("/api/projects", {
      method: "POST",
      headers: { "x-mojito-token": "tok", "content-type": "application/json" },
      body: "{not json",
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid JSON body" });
  });
});

describe("PUT /api/projects/:name", () => {
  it("updates the path in place", async () => {
    const { req, projects, refresh } = setup();
    projects.upsert(web);
    const res = await req("/api/projects/Web", { method: "PUT", json: { ...web, path: "/repo/web2" } });
    expect(res.status).toBe(200);
    expect(projects.get("Web")?.path).toBe("/repo/web2");
    expect(refresh).toHaveBeenCalled();
  });

  it("renames a project", async () => {
    const { req, projects } = setup();
    projects.upsert(web);
    const res = await req("/api/projects/Web", { method: "PUT", json: { ...web, name: "Site" } });
    expect(res.status).toBe(200);
    expect(projects.get("Web")).toBeNull();
    expect(projects.get("Site")).toEqual({ ...web, name: "Site" });
  });

  it("decodes the name in the path", async () => {
    const { req, projects } = setup();
    projects.upsert({ ...web, name: "My Web" });
    const res = await req("/api/projects/My%20Web", { method: "PUT", json: { ...web, name: "My Web", path: "/x" } });
    expect(res.status).toBe(200);
    expect(projects.get("My Web")?.path).toBe("/x");
  });

  it("answers 404 for a project that does not exist", async () => {
    const { req, projects } = setup();
    const res = await req("/api/projects/Web", { method: "PUT", json: web });
    expect(res.status).toBe(404);
    expect(projects.list()).toEqual([]);
  });

  it("refuses a rename onto an existing name", async () => {
    const { req, projects } = setup();
    projects.upsert(web);
    projects.upsert({ name: "Site", path: "/repo/site", teamKey: "RIC" });
    const res = await req("/api/projects/Web", { method: "PUT", json: { ...web, name: "Site" } });
    expect(res.status).toBe(409);
    expect(projects.get("Web")).toEqual(web);
    expect(projects.get("Site")?.path).toBe("/repo/site");
  });

  it("refuses a path that does not exist", async () => {
    const { req, projects, exists } = setup();
    projects.upsert(web);
    exists.mockReturnValue(false);
    const res = await req("/api/projects/Web", { method: "PUT", json: { ...web, path: "/gone" } });
    expect(res.status).toBe(400);
    expect(projects.get("Web")?.path).toBe("/repo/web");
  });
});

describe("DELETE /api/projects/:name", () => {
  it("removes the project and refreshes the board", async () => {
    const { req, projects, refresh } = setup();
    projects.upsert(web);
    const res = await req("/api/projects/Web", { method: "DELETE" });
    expect(res.status).toBe(200);
    expect(projects.list()).toEqual([]);
    expect(refresh).toHaveBeenCalled();
  });

  it("answers 404 for a project that does not exist", async () => {
    const { req, refresh } = setup();
    const res = await req("/api/projects/Web", { method: "DELETE" });
    expect(res.status).toBe(404);
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("commands follow their project", () => {
  const custom = { id: "cmd-a1b2c3", name: "Lint", prompt: "p", icon: "bug" as const, project: "Web", excluded: [] as string[], model: "sonnet" as const, effort: "low" as const, worktree: false };
  const settingsUpdated = (events: { type: string }[]) => events.filter((e) => e.type === "settings.updated").length;

  it("moves a bound command on a rename", async () => {
    const { req, projects, settings, events } = setup();
    projects.upsert(web);
    settings.setCommands({ items: [custom], removed: [] });
    const res = await req("/api/projects/Web", { method: "PUT", json: { ...web, name: "Site" } });
    expect(res.status).toBe(200);
    expect(settings.get().commands.items).toEqual([{ ...custom, project: "Site", editedAt: "1970-01-01T00:00:02.000Z" }]);
    expect(settingsUpdated(events)).toBe(1);
  });

  it("moves a project's schedules on a rename", async () => {
    const { req, projects, deps, events } = setup();
    projects.upsert(web);
    deps.schedules.insert({ id: "sch-0a1b2c3d", project: "Web", commandId: "clean", time: "03:00", days: [], enabled: true, createdAt: "x", lastRun: null });
    const res = await req("/api/projects/Web", { method: "PUT", json: { ...web, name: "Site" } });
    expect(res.status).toBe(200);
    expect(deps.schedules.get("sch-0a1b2c3d")?.project).toBe("Site");
    expect(events.filter((e) => e.type === "schedules.changed").length).toBe(1);
  });

  it("drops a bound custom command and an edited Clean on delete", async () => {
    const { req, projects, settings, events } = setup();
    projects.upsert(web);
    const clean = { ...custom, id: "clean", name: "Clean" };
    settings.setCommands({ items: [custom, clean], removed: [] });
    expect((await req("/api/projects/Web", { method: "DELETE" })).status).toBe(200);
    expect(settings.get().commands).toEqual({ items: [], removed: [] });
    expect(settingsUpdated(events)).toBe(1);
  });

  it("renames the project inside a general command's excluded, and drops it there on delete", async () => {
    const { req, projects, settings } = setup();
    projects.upsert(web);
    const deps = { ...custom, id: "cmd-d0d0d0", name: "Deps", project: null, excluded: ["Api", "Web"] };
    settings.setCommands({ items: [deps], removed: [] });
    await req("/api/projects/Web", { method: "PUT", json: { ...web, name: "Site" } });
    expect(settings.get().commands.items).toEqual([{ ...deps, excluded: ["Api", "Site"] }]);
    await req("/api/projects/Site", { method: "DELETE" });
    expect(settings.get().commands.items).toEqual([{ ...deps, excluded: ["Api"] }]);
  });

  it("emits nothing when no command is bound to the project", async () => {
    const { req, projects, events } = setup();
    projects.upsert(web);
    await req("/api/projects/Web", { method: "DELETE" });
    expect(settingsUpdated(events)).toBe(0);
  });
});

describe("projects.changed", () => {
  const changed = (events: { type: string }[]) => events.filter((e) => e.type === "projects.changed").length;

  it("is emitted after a create, an update, a rename and a delete", async () => {
    const { req, events } = setup();
    await req("/api/projects", { method: "POST", json: web });
    expect(changed(events)).toBe(1);
    await req("/api/projects/Web", { method: "PUT", json: { ...web, path: "/repo/web2" } });
    expect(changed(events)).toBe(2);
    await req("/api/projects/Web", { method: "PUT", json: { ...web, name: "Site" } });
    expect(changed(events)).toBe(3);
    await req("/api/projects/Site", { method: "DELETE" });
    expect(changed(events)).toBe(4);
  });

  it("is not emitted when a change is refused", async () => {
    const { req, events } = setup();
    await req("/api/projects", { method: "POST", json: { ...web, path: "repo/web" } });
    await req("/api/projects/Nope", { method: "DELETE" });
    await req("/api/projects/Nope", { method: "PUT", json: web });
    expect(changed(events)).toBe(0);
  });
});

describe("a project's quick prompts", () => {
  const OLD = "2026-12-01T00:00:00.000Z";
  const NOW = "2026-12-24T10:00:00.000Z";
  const own = { id: "qp-0000000000000001", text: "own", project: "Web", excluded: [], editedAt: OLD };
  const general = { id: "qp-0000000000000002", text: "general", project: null, excluded: ["Web"], editedAt: OLD };
  const start = () => {
    const s = setup({ now: () => Date.parse(NOW) });
    s.projects.upsert(web);
    s.settings.setQuickPrompts({ items: [own, general], gone: [] });
    return s;
  };

  it("a rename takes the quick prompts along, dated", async () => {
    const { req, settings, events } = start();
    await req("/api/projects/Web", { method: "PUT", json: { ...web, name: "Site" } });
    expect(settings.quickPrompts().items).toEqual([
      { ...own, project: "Site", editedAt: NOW },
      { ...general, excluded: ["Site"] },
    ]);
    expect(events).toContainEqual({ type: "quickPrompts.changed" });
  });

  it("a removal keeps the project's quick prompts and only un-skips it", async () => {
    const { req, settings, events } = start();
    await req("/api/projects/Web", { method: "DELETE" });
    expect(settings.quickPrompts()).toEqual({ items: [own, { ...general, excluded: [] }], gone: [] });
    expect(events).toContainEqual({ type: "quickPrompts.changed" });
  });

  it("an edit of the path alone says nothing of them", async () => {
    const { req, events } = start();
    await req("/api/projects/Web", { method: "PUT", json: { ...web, path: "/repo/web2" } });
    expect(events).not.toContainEqual({ type: "quickPrompts.changed" });
  });
});
