import { randomBytes } from "node:crypto";
import { isNoteId, NoteBody, NOTES_MAX, type NoteAdded, type NotesAnswer, type SessionNote } from "@mojito/shared";
import { Hono } from "hono";
import type { AppDeps } from "../app";
import { parseBody } from "../body";

/**
 * A session's notes (spec `2026-12-04-session-notes-design.md`): links, docs, images and text the
 * human keeps beside a session. Any session takes one, an ended one too. GET and POST only — the
 * peer relay carries no DELETE, so a remove is a POST. Relayed to peers (`peers/relay.ts`).
 */
export function noteRoutes(deps: AppDeps): Hono {
  // The exact words: the web tells an older peer's catch-all 404 apart by them.
  const unknown = (id: string) => ({ error: `unknown session: ${id}` });
  const changed = (sessionId: string) => deps.bus.emit({ type: "notes.changed", sessionId });

  return new Hono()
    .get("/sessions/:id/notes", (c) => {
      const id = c.req.param("id");
      if (!deps.sessions.get(id)) return c.json(unknown(id), 404);
      const answer: NotesAnswer = { notes: deps.notes.list(id) };
      return c.json(answer);
    })
    .post("/sessions/:id/notes", async (c) => {
      const id = c.req.param("id");
      const body = await parseBody(c, NoteBody);
      if (!body.ok) return c.json({ error: body.error }, 400);
      // No `await` from here to the insert: the repo has no unique key, so a double tap is one note
      // only because nothing else runs between the `find` and the `insert`.
      if (!deps.sessions.get(id)) return c.json(unknown(id), 404);
      const { kind, text } = body.data;
      const existing = deps.notes.find(id, kind, text);
      if (existing) {
        const answer: NoteAdded = { note: existing, existing: true };
        return c.json(answer);
      }
      if (deps.notes.count(id) >= NOTES_MAX) return c.json({ error: `at most ${NOTES_MAX} notes in a session` }, 409);
      const note: SessionNote = {
        id: `note-${randomBytes(4).toString("hex")}`,
        sessionId: id,
        kind,
        text,
        createdAt: new Date((deps.now ?? Date.now)()).toISOString(),
      };
      deps.notes.insert(note);
      changed(id);
      const answer: NoteAdded = { note };
      return c.json(answer, 201);
    })
    .post("/sessions/:id/notes/:noteId/remove", (c) => {
      const id = c.req.param("id");
      const noteId = c.req.param("noteId");
      if (!isNoteId(noteId)) return c.json({ error: "invalid note id" }, 400);
      if (!deps.sessions.get(id)) return c.json(unknown(id), 404);
      // A note already gone (or another session's) is still ok: a retried remove must not fail.
      if (deps.notes.remove(id, noteId)) changed(id);
      return c.json({ ok: true });
    });
}
