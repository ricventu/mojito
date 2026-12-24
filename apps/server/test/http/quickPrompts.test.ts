import { OLDEST_EDIT, QUICK_PROMPTS_MAX, type QuickPromptsAnswer } from "@mojito/shared";
import { describe, expect, it, vi } from "vitest";
import { setup } from "./setup";

const NOW = "2026-12-24T10:00:00.000Z";
const GONE = "quick prompt not found: it may have been deleted on another machine";
const draft = (text: string, project: string | null = null, excluded: string[] = []) => ({ text, project, excluded });

function start() {
  const s = setup({ now: () => Date.parse(NOW) });
  const get = async () => (await (await s.req("/api/quick-prompts")).json()) as QuickPromptsAnswer;
  const post = (path: string, json?: unknown) => s.req(`/api/quick-prompts${path}`, { method: "POST", json });
  const add = async (text: string, project: string | null = null) => {
    const answer = (await (await post("", draft(text, project))).json()) as QuickPromptsAnswer;
    return answer.items.at(-1)!.id;
  };
  const changes = () => s.events.filter((e) => e.type === "quickPrompts.changed").length;
  return { ...s, get, post, add, changes };
}

describe("quick prompts", () => {
  it("answers none on a fresh database", async () => {
    expect(await start().get()).toEqual({ items: [], gone: [] });
  });

  it("serves RIC-660's texts as general prompts until the first write, and leaves the old key alone", async () => {
    const { db, get, post } = start();
    db.prepare("INSERT INTO settings (key, value) VALUES ('quickPrompts', ?)").run(JSON.stringify(["a", "b"]));
    expect((await get()).items).toMatchObject([
      { text: "a", project: null, editedAt: OLDEST_EDIT },
      { text: "b", project: null, editedAt: OLDEST_EDIT },
    ]);
    expect((await post("", draft("c"))).status).toBe(201);
    expect((await get()).items.map((i) => i.text)).toEqual(["a", "b", "c"]);
    expect(db.prepare("SELECT value FROM settings WHERE key = 'quickPrompts'").get()).toEqual({ value: '["a","b"]' });
  });

  it("adds, edits, moves and removes one prompt, dating it and announcing each", async () => {
    const { get, post, changes } = start();
    const added = await post("", draft(" one ", null, ["Web"]));
    expect(added.status).toBe(201);
    const [one] = ((await added.json()) as QuickPromptsAnswer).items;
    expect(one).toEqual({ id: expect.stringMatching(/^qp-[0-9a-f]{16}$/), text: "one", project: null, excluded: ["Web"], editedAt: NOW });
    await post("", draft("two"));
    expect(changes()).toBe(2);

    const edited = await post(`/${one.id}`, draft("uno", null, ["Web"]));
    expect(edited.status).toBe(200);
    const [uno] = ((await edited.json()) as QuickPromptsAnswer).items;
    expect(uno).toMatchObject({ id: one.id, text: "uno" });
    expect(Date.parse(uno.editedAt)).toBeGreaterThan(Date.parse(NOW)); // the same clock reading, still later
    expect(changes()).toBe(3);

    expect((await post(`/${one.id}/move`, { delta: -1 })).status).toBe(200); // already first
    expect(changes()).toBe(3);
    await post(`/${one.id}/move`, { delta: 1 });
    expect((await get()).items.map((i) => i.text)).toEqual(["two", "uno"]);
    expect(changes()).toBe(4);

    expect((await post(`/${one.id}/remove`)).status).toBe(200);
    expect(await get()).toMatchObject({ items: [{ text: "two" }], gone: [{ id: one.id }] });
    expect(changes()).toBe(5);
  });

  it("refuses a repeat, on an add and on an edit", async () => {
    const { get, post, add, changes } = start();
    await add("x");
    const web = await add("y", "Web");
    const before = await get();
    for (const res of [await post("", draft(" x ", "Web")), await post(`/${web}`, draft("x", "Web"))]) {
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({ error: "This quick prompt already exists" });
    }
    expect(await get()).toEqual(before);
    expect(changes()).toBe(2);
  });

  it("refuses the 101st", async () => {
    const { settings, get, post, changes } = start();
    settings.setQuickPrompts({
      items: Array.from({ length: QUICK_PROMPTS_MAX }, (_, i) => ({ id: `qp-${String(i).padStart(16, "0")}`, editedAt: NOW, ...draft(`p${i}`) })),
      gone: [],
    });
    const res = await post("", draft("one more"));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "at most 100 quick prompts" });
    expect((await get()).items).toHaveLength(QUICK_PROMPTS_MAX);
    expect(changes()).toBe(0);
  });

  it("answers 404 for an edit or a move of a prompt a peer deleted, and 200 for its remove", async () => {
    const { get, post, add, changes } = start();
    const id = await add("x");
    await post(`/${id}/remove`);
    const before = await get();
    for (const res of [await post(`/${id}`, draft("y")), await post(`/${id}/move`, { delta: 1 })]) {
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: GONE });
    }
    expect((await post(`/${id}/remove`)).status).toBe(200);
    expect(await get()).toEqual(before);
    expect(changes()).toBe(2);
  });

  it("refuses an id of another shape, and a bad body", async () => {
    const { post, add } = start();
    const id = await add("x");
    for (const path of ["/nope", "/nope/move", "/nope/remove"]) expect((await post(path, { ...draft("y"), delta: 1 })).status).toBe(400);
    expect((await post("", draft(" "))).status).toBe(400);
    expect((await post(`/${id}`, draft(" "))).status).toBe(400);
    expect((await post(`/${id}/move`, { delta: 2 })).status).toBe(400);
  });

  it("keeps a project no node maps here", async () => {
    const res = await start().post("", draft("x", "Nowhere"));
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ items: [{ project: "Nowhere" }] });
  });

  it("drops a corrupt stored prompt alone, warning once", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const { settings, db } = start();
      const good = { id: "qp-0000000000000001", editedAt: NOW, ...draft("ok") };
      db.prepare("INSERT INTO settings (key, value) VALUES ('quickPromptList', ?)").run(JSON.stringify({ items: [good, 1], gone: [] }));
      expect(settings.quickPrompts().items).toEqual([good]);
      expect(settings.quickPrompts().items).toEqual([good]);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0][0])).toMatch(/quick prompts/);
    } finally {
      warn.mockRestore();
    }
  });
});
