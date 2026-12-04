import { isNoteId, NOTES_MAX, type NoteAdded, type NotesAnswer } from "@mojito/shared";
import { describe, expect, it } from "vitest";
import { meta, setup } from "./setup";

const post = (req: ReturnType<typeof setup>["req"], json: unknown, id = "mj-RIC-1") =>
  req(`/api/sessions/${id}/notes`, { method: "POST", json });

describe("session notes routes", () => {
  it("GET answers 404 for an unknown session and an empty list for a known one", async () => {
    const { req, sessions } = setup();
    const res = await req("/api/sessions/mj-X/notes");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "unknown session: mj-X" });
    sessions.insert(meta());
    const ok = await req("/api/sessions/mj-RIC-1/notes");
    expect(ok.status).toBe(200);
    expect((await ok.json()) as NotesAnswer).toEqual({ notes: [] });
  });

  it("POST adds a trimmed note, emits once, and a repeat answers the first note without an event", async () => {
    const { req, sessions, events, notes } = setup();
    sessions.insert(meta());
    const res = await post(req, { kind: "url", text: " https://a.dev " });
    expect(res.status).toBe(201);
    const first = (await res.json()) as NoteAdded;
    expect(first.note.text).toBe("https://a.dev");
    expect(isNoteId(first.note.id)).toBe(true);
    expect(first.note.createdAt).toBe(new Date(2000).toISOString());
    expect(events.filter((e) => e.type === "notes.changed")).toEqual([{ type: "notes.changed", sessionId: "mj-RIC-1" }]);

    const again = await post(req, { kind: "url", text: "https://a.dev" });
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ note: first.note, existing: true });
    expect(events.filter((e) => e.type === "notes.changed")).toHaveLength(1);
    expect(notes.count("mj-RIC-1")).toBe(1);
  });

  it("POST refuses an invalid body, an unknown session, and a full session", async () => {
    const { req, sessions, notes } = setup();
    sessions.insert(meta());
    expect((await post(req, { kind: "url", text: "javascript:alert(1)" })).status).toBe(400);
    expect((await post(req, { kind: "url", text: "https://a.dev" }, "mj-X")).status).toBe(404);
    for (let i = 0; i < NOTES_MAX; i++) {
      notes.insert({
        id: `note-${i.toString(16).padStart(8, "0")}`,
        sessionId: "mj-RIC-1",
        kind: "text",
        text: `n${i}`,
        createdAt: "2026-01-01T00:00:00.000Z",
      });
    }
    const res = await post(req, { kind: "text", text: "one more" });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "at most 200 notes in a session" });
  });

  it("an ended session takes a note", async () => {
    const { req, sessions } = setup();
    sessions.insert(meta({ state: "ended" }));
    expect((await post(req, { kind: "text", text: "hello" })).status).toBe(201);
  });

  it("remove deletes once, is ok again without an event, and checks ids and session", async () => {
    const { req, sessions, events } = setup();
    sessions.insert(meta());
    const { note } = (await (await post(req, { kind: "text", text: "hello" })).json()) as NoteAdded;
    events.length = 0;
    const url = `/api/sessions/mj-RIC-1/notes/${note.id}/remove`;
    const res = await req(url, { method: "POST" });
    expect(await res.json()).toEqual({ ok: true });
    expect(events).toEqual([{ type: "notes.changed", sessionId: "mj-RIC-1" }]);
    events.length = 0;
    const again = await req(url, { method: "POST" });
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ ok: true });
    expect(events).toEqual([]);
    expect((await req("/api/sessions/mj-RIC-1/notes/bad/remove", { method: "POST" })).status).toBe(400);
    const gone = await req("/api/sessions/mj-X/notes/note-0a1b2c3d/remove", { method: "POST" });
    expect(gone.status).toBe(404);
    expect(await gone.json()).toEqual({ error: "unknown session: mj-X" });
  });
});
