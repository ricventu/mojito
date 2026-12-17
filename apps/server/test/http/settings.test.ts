import { describe, expect, it, vi } from "vitest";
import { DEFAULT_COMMANDS, DEFAULT_PROMPTS, TOUCH_KEY_IDS, type Settings } from "@mojito/shared";
import { defaultSettings } from "../../src/db/settings";
import { setup } from "./setup";

describe("/api/settings", () => {
  it("answers the defaults on a fresh database", async () => {
    const { req } = setup();
    const res = await req("/api/settings");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(defaultSettings());
  });

  it("stores what PUT sends and answers it back", async () => {
    const { req, settings } = setup();
    const next = { statusDefaults: { Todo: { model: "sonnet", effort: "low" } } };
    const res = await req("/api/settings", { method: "PUT", json: next });
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, any>;
    expect(body.statusDefaults.Todo).toEqual({ model: "sonnet", effort: "low" });
    expect(settings.get()).toEqual(body);
  });

  it("resumes after a reboot unless it is switched off, and keeps the rest", async () => {
    const { req, settings } = setup();
    expect(settings.get().resumeAfterReboot).toBe(true);
    const res = await req("/api/settings", { method: "PUT", json: { resumeAfterReboot: false } });
    expect(res.status).toBe(200);
    expect(settings.get()).toEqual({ ...defaultSettings(), resumeAfterReboot: false });
    await req("/api/settings", { method: "PUT", json: { favorites: [] } });
    expect(settings.get().resumeAfterReboot).toBe(false);
  });

  it("refuses a resumeAfterReboot that is no boolean", async () => {
    const { req } = setup();
    expect((await req("/api/settings", { method: "PUT", json: { resumeAfterReboot: "no" } })).status).toBe(400);
  });

  it("keeps the last run to itself", async () => {
    const { req, settings } = setup();
    expect(settings.lastRun()).toBeNull();
    settings.setLastRun({ bootId: "a", stoppedAt: 5 });
    expect(settings.lastRun()).toEqual({ bootId: "a", stoppedAt: 5 });
    expect(await (await req("/api/settings")).json()).toEqual(defaultSettings());
  });

  it("reads a corrupt last run as none", () => {
    const { db, settings } = setup();
    const put = db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('lastRun', ?)");
    for (const value of ["{", "null", "[]", '{"bootId":3,"stoppedAt":1}', '{"bootId":"a","stoppedAt":"x"}']) {
      put.run(value);
      expect(settings.lastRun()).toBeNull();
    }
  });

  it("refuses an unknown model", async () => {
    const { req, settings } = setup();
    const res = await req("/api/settings", {
      method: "PUT",
      json: { statusDefaults: { Todo: { model: "gpt", effort: "low" } } },
    });
    expect(res.status).toBe(400);
    expect(settings.get()).toEqual(defaultSettings());
  });

  it("answers the default prompts until they are edited", async () => {
    const { req } = setup();
    const body = (await (await req("/api/settings")).json()) as Record<string, any>;
    expect(body.prompts).toEqual(DEFAULT_PROMPTS);
  });

  it("stores edited prompts and leaves the status defaults alone", async () => {
    const { req, settings } = setup();
    await req("/api/settings", { method: "PUT", json: { statusDefaults: { Todo: { model: "sonnet", effort: "low" } } } });
    const prompts = { ticket: "Do {ticket}.", createTicket: "Be brief." };
    const res = await req("/api/settings", { method: "PUT", json: { prompts } });
    expect(res.status).toBe(200);
    expect(settings.get().prompts).toEqual(prompts);
    expect(settings.get().statusDefaults.Todo).toEqual({ model: "sonnet", effort: "low" });
  });

  it("leaves the prompts alone when only the status defaults are sent", async () => {
    const { req, settings } = setup();
    const prompts = { ticket: "Do {ticket}.", createTicket: "Be brief." };
    await req("/api/settings", { method: "PUT", json: { prompts } });
    await req("/api/settings", { method: "PUT", json: { statusDefaults: { Todo: { model: "sonnet", effort: "low" } } } });
    expect(settings.get().prompts).toEqual(prompts);
  });

  it("stores no copy of a default, so a prompt never edited follows the shipped one", async () => {
    const { req, db } = setup();
    await req("/api/settings", { method: "PUT", json: { prompts: { ...DEFAULT_PROMPTS, createTicket: "Be brief." } } });
    const row = db.prepare("SELECT value FROM settings WHERE key = 'prompts'").get() as { value: string };
    expect(JSON.parse(row.value)).toEqual({ createTicket: "Be brief." });
  });

  it("refuses a ticket prompt without {ticket}", async () => {
    const { req, settings } = setup();
    const res = await req("/api/settings", { method: "PUT", json: { prompts: { ...DEFAULT_PROMPTS, ticket: "Do the ticket." } } });
    expect(res.status).toBe(400);
    expect(settings.get().prompts).toEqual(DEFAULT_PROMPTS);
  });

  it("refuses a blank create-ticket prompt", async () => {
    const { req } = setup();
    const res = await req("/api/settings", { method: "PUT", json: { prompts: { ...DEFAULT_PROMPTS, createTicket: "  \n" } } });
    expect(res.status).toBe(400);
  });

  it("answers no favourites on a fresh database", async () => {
    const { req } = setup();
    const body = (await (await req("/api/settings")).json()) as Record<string, any>;
    expect(body.favorites).toEqual([]);
  });

  it("stores favourites and leaves the other keys alone", async () => {
    const { req, settings } = setup();
    await req("/api/settings", { method: "PUT", json: { statusDefaults: { Todo: { model: "sonnet", effort: "low" } } } });
    const before = settings.get();
    const favorites = [{ name: "Mojito", search: "project=mojito" }];
    const res = await req("/api/settings", { method: "PUT", json: { favorites } });
    expect(res.status).toBe(200);
    expect(settings.get().favorites).toEqual(favorites);
    expect(settings.get().statusDefaults.Todo).toEqual({ model: "sonnet", effort: "low" });
    expect(settings.get().prompts).toEqual(before.prompts);
  });

  it("trims favourite names", async () => {
    const { req, settings } = setup();
    await req("/api/settings", { method: "PUT", json: { favorites: [{ name: "  Mine ", search: "" }] } });
    expect(settings.get().favorites).toEqual([{ name: "Mine", search: "" }]);
  });

  it("refuses duplicate names, ignoring case", async () => {
    const { req, settings } = setup();
    const res = await req("/api/settings", {
      method: "PUT",
      json: { favorites: [{ name: "A", search: "" }, { name: "a", search: "q=x" }] },
    });
    expect(res.status).toBe(400);
    expect(settings.get().favorites).toEqual([]);
  });

  it.each([
    ["an empty name", [{ name: "", search: "" }]],
    ["a 61-character name", [{ name: "x".repeat(61), search: "" }]],
    ["a 2001-character search", [{ name: "A", search: "x".repeat(2001) }]],
    ["51 favourites", Array.from({ length: 51 }, (_, i) => ({ name: `f${i}`, search: "" }))],
  ])("refuses %s", async (_label, favorites) => {
    const { req, settings } = setup();
    const res = await req("/api/settings", { method: "PUT", json: { favorites } });
    expect(res.status).toBe(400);
    expect(settings.get().favorites).toEqual([]);
  });

  it("answers no quick prompts on a fresh database", async () => {
    const { req } = setup();
    const body = (await (await req("/api/settings")).json()) as Record<string, any>;
    expect(body.quickPrompts).toEqual([]);
  });

  it("stores quick prompts, trimmed, and leaves the other keys alone", async () => {
    const { req, settings } = setup();
    const favorites = [{ name: "Mojito", search: "project=mojito" }];
    await req("/api/settings", { method: "PUT", json: { favorites } });
    const res = await req("/api/settings", { method: "PUT", json: { quickPrompts: [" /impeccable audit ", "two\nlines"] } });
    expect(res.status).toBe(200);
    expect(((await res.json()) as Record<string, any>).quickPrompts).toEqual(["/impeccable audit", "two\nlines"]);
    expect(settings.get().favorites).toEqual(favorites);
    await req("/api/settings", { method: "PUT", json: { favorites: [] } });
    expect(settings.get().quickPrompts).toEqual(["/impeccable audit", "two\nlines"]);
  });

  it("refuses a repeated quick prompt and stores nothing", async () => {
    const { req, settings } = setup();
    const res = await req("/api/settings", { method: "PUT", json: { quickPrompts: ["a", " a"] } });
    expect(res.status).toBe(400);
    expect(settings.get().quickPrompts).toEqual([]);
  });

  it("drops a corrupt quick prompt alone, warning once", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const { settings, db } = setup();
      db.prepare("INSERT INTO settings (key, value) VALUES ('quickPrompts', ?)").run(JSON.stringify(["ok", 1]));
      expect(settings.get().quickPrompts).toEqual(["ok"]);
      expect(settings.get().quickPrompts).toEqual(["ok"]);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0][0])).toMatch(/quick prompts/);
    } finally {
      warn.mockRestore();
    }
  });

  it("reads a corrupt favourites row as none, warning once with the reason", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const { settings, db } = setup();
      db.prepare("INSERT INTO settings (key, value) VALUES ('favorites', ?)").run(JSON.stringify([{ name: 1 }]));
      expect(settings.get().favorites).toEqual([]);
      expect(settings.get().favorites).toEqual([]);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0][0])).toMatch(/favorites/);
      expect(String(warn.mock.calls[0][0])).toMatch(/name/);
    } finally {
      warn.mockRestore();
    }
  });

  it("stamps a changed command and keeps an unchanged one's date", async () => {
    let t = Date.parse("2026-12-02T10:00:00.000Z");
    const { req } = setup({ now: () => t });
    const lint = { id: "cmd-a1b2c3", name: "Lint", prompt: "run lint", icon: "bug", project: null, excluded: [], model: "sonnet", effort: "low", worktree: false };
    const put = (item: object) => req("/api/settings", { method: "PUT", json: { commands: { items: [item], removed: [] } } });
    const lastEdit = async () => ((await (await req("/api/commands")).json()) as { commands: { editedAt?: string }[] }).commands.at(-1)?.editedAt;
    await put(lint);
    expect(await lastEdit()).toBe("2026-12-02T10:00:00.000Z");
    // The clock moves on; an unchanged command keeps its date, and one a client sends is ignored.
    t += 60_000;
    await put({ ...lint, editedAt: "2030-01-01T00:00:00.000Z" });
    expect(await lastEdit()).toBe("2026-12-02T10:00:00.000Z");
    // A real change takes the new time.
    await put({ ...lint, prompt: "run lint twice" });
    expect(await lastEdit()).toBe("2026-12-02T10:01:00.000Z");
  });

  it("answers no stored commands on a fresh database", async () => {
    const { req } = setup();
    expect(((await (await req("/api/settings")).json()) as Settings).commands).toEqual({ items: [], removed: [] });
  });

  it("stores commands normalized", async () => {
    const { req, settings } = setup();
    const res = await req("/api/settings", {
      method: "PUT",
      json: { commands: { items: [DEFAULT_COMMANDS[0]], removed: ["clean", "x"] } },
    });
    expect(res.status).toBe(200);
    expect(((await res.json()) as Settings).commands).toEqual({ items: [], removed: ["clean"] });
    expect(settings.get().commands).toEqual({ items: [], removed: ["clean"] });
  });

  it("refuses commands with a duplicate effective name", async () => {
    const { req, settings } = setup();
    const c = { ...DEFAULT_COMMANDS[0], id: "cmd-aaaaaa", name: "x" };
    const res = await req("/api/settings", {
      method: "PUT",
      json: { commands: { items: [c, { ...c, id: "cmd-bbbbbb", name: "X" }], removed: [] } },
    });
    expect(res.status).toBe(400);
    expect(settings.get().commands).toEqual({ items: [], removed: [] });
  });

  it("setCommands stores the normalized value", () => {
    const { settings } = setup();
    settings.setCommands({ items: [DEFAULT_COMMANDS[0]], removed: ["x", "x"] });
    expect(settings.get().commands).toEqual({ items: [], removed: [] });
  });

  it("reads a corrupt commands row as none, warning once", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const { settings, db } = setup();
      db.prepare("INSERT INTO settings (key, value) VALUES ('commands', ?)").run(JSON.stringify({ items: 1 }));
      expect(settings.get().commands).toEqual({ items: [], removed: [] });
      expect(settings.get().commands).toEqual({ items: [], removed: [] });
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0][0])).toMatch(/commands/);
    } finally {
      warn.mockRestore();
    }
  });

  it("reads a stored row leniently: an unknown icon becomes zap, a bad item alone is dropped, warning once", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const { settings, db } = setup();
      const ok = { id: "cmd-aaaaaa", name: "A", prompt: "p", icon: "skull", project: null, model: "sonnet", effort: "high" };
      const bad = { ...ok, id: "cmd-bbbbbb", name: "B", prompt: "" };
      db.prepare("INSERT INTO settings (key, value) VALUES ('commands', ?)").run(JSON.stringify({ items: [ok, bad], removed: [] }));
      // A row stored before RIC-587 has no excluded: it reads as [].
      expect(settings.get().commands).toEqual({ items: [{ ...ok, icon: "zap", excluded: [], worktree: false }], removed: [] });
      expect(settings.get().commands.items).toHaveLength(1);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0][0])).toMatch(/commands/);
    } finally {
      warn.mockRestore();
    }
  });

  it("emits settings.updated on a successful PUT only", async () => {
    const { req, events } = setup();
    const res = await req("/api/settings", { method: "PUT", json: { favorites: [{ name: "A", search: "" }] } });
    expect(res.status).toBe(200);
    expect(events).toContainEqual({ type: "settings.updated" });
    const count = events.length;
    const bad = await req("/api/settings", { method: "PUT", json: { favorites: [{ name: "", search: "" }] } });
    expect(bad.status).toBe(400);
    expect(events).toHaveLength(count);
  });
  describe("touch keys (RIC-659)", () => {
    const AT = "2026-12-17T10:00:00.000Z";
    const reversed = [...TOUCH_KEY_IDS].reverse();
    const put = (req: ReturnType<typeof setup>["req"], order: readonly string[]) =>
      req("/api/settings", { method: "PUT", json: { touchKeys: { order } } });

    it("answers no touch keys order on a fresh database", async () => {
      const { req } = setup();
      expect(((await (await req("/api/settings")).json()) as Settings).touchKeys).toBeNull();
    });

    it("stamps a changed order with the server's time", async () => {
      const { req } = setup({ now: () => Date.parse(AT) });
      const res = await put(req, reversed);
      expect(res.status).toBe(200);
      expect(((await res.json()) as Settings).touchKeys).toEqual({ order: reversed, editedAt: AT });
    });

    it("keeps the date when the same order is put again", async () => {
      let t = Date.parse(AT);
      const { req, settings } = setup({ now: () => t });
      await put(req, TOUCH_KEY_IDS);
      expect(settings.get().touchKeys).toBeNull();
      await put(req, reversed);
      t += 60_000;
      await put(req, reversed);
      expect(settings.get().touchKeys).toEqual({ order: reversed, editedAt: AT });
    });

    it("stamps a reset like any edit", async () => {
      let t = Date.parse(AT);
      const { req, settings } = setup({ now: () => t });
      await put(req, reversed);
      t += 60_000;
      await put(req, TOUCH_KEY_IDS);
      expect(settings.get().touchKeys).toEqual({ order: [...TOUCH_KEY_IDS], editedAt: "2026-12-17T10:01:00.000Z" });
    });

    it("dates an edit after any order this node already holds, whatever its clock says", async () => {
      const { req, settings } = setup({ now: () => Date.parse(AT) });
      // Adopted from a peer whose clock runs two minutes ahead.
      settings.setTouchKeys({ order: reversed, editedAt: "2026-12-17T10:02:00.000Z" });
      await put(req, TOUCH_KEY_IDS);
      expect(settings.get().touchKeys).toEqual({ order: [...TOUCH_KEY_IDS], editedAt: "2026-12-17T10:02:00.001Z" });
    });

    it("refuses an order missing a key and stores nothing", async () => {
      const { req, settings } = setup();
      expect((await put(req, TOUCH_KEY_IDS.slice(1))).status).toBe(400);
      expect(settings.get().touchKeys).toBeNull();
    });

    it("reads a corrupt row as none", () => {
      const { settings, db } = setup();
      db.prepare("INSERT INTO settings (key, value) VALUES ('touchKeys', ?)").run(JSON.stringify("nope"));
      expect(settings.get().touchKeys).toBeNull();
    });

    it("setTouchKeys stores the order and its date as given", () => {
      const { settings } = setup();
      settings.setTouchKeys({ order: reversed, editedAt: AT });
      expect(settings.get().touchKeys).toEqual({ order: reversed, editedAt: AT });
    });
  });
});
