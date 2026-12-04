import type { NoteKind, SessionNote } from "@mojito/shared";
import type { Db } from "./db";

interface Row {
  id: string;
  session_id: string;
  kind: string;
  text: string;
  created_at: string;
}

const toNote = (r: Row): SessionNote => ({
  id: r.id,
  sessionId: r.session_id,
  kind: r.kind as NoteKind,
  text: r.text,
  createdAt: r.created_at,
});

export class NotesRepo {
  constructor(private db: Db) {}

  /** Newest first; notes made in the same instant come back in reverse insertion order. */
  list(sessionId: string): SessionNote[] {
    return (
      this.db
        .prepare("SELECT * FROM session_notes WHERE session_id = ? ORDER BY created_at DESC, rowid DESC")
        .all(sessionId) as Row[]
    ).map(toNote);
  }

  find(sessionId: string, kind: NoteKind, text: string): SessionNote | null {
    const r = this.db
      .prepare("SELECT * FROM session_notes WHERE session_id = ? AND kind = ? AND text = ?")
      .get(sessionId, kind, text) as Row | undefined;
    return r ? toNote(r) : null;
  }

  count(sessionId: string): number {
    return (
      this.db.prepare("SELECT COUNT(*) AS n FROM session_notes WHERE session_id = ?").get(sessionId) as { n: number }
    ).n;
  }

  insert(note: SessionNote): void {
    this.db
      .prepare("INSERT INTO session_notes (id, session_id, kind, text, created_at) VALUES (?, ?, ?, ?, ?)")
      .run(note.id, note.sessionId, note.kind, note.text, note.createdAt);
  }

  remove(sessionId: string, id: string): boolean {
    return this.db.prepare("DELETE FROM session_notes WHERE session_id = ? AND id = ?").run(sessionId, id).changes === 1;
  }

  /** Answers how many notes were removed. */
  clear(sessionId: string): number {
    return this.db.prepare("DELETE FROM session_notes WHERE session_id = ?").run(sessionId).changes;
  }
}
