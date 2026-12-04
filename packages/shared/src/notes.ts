/* Session notes: things the human wants to keep from a session (a link, a document, an image, a
   line of text). No zod here, so the board's chunk stays free of it; the body schema is in
   `noteSchemas.ts`. */

export const NOTE_KINDS = ["url", "doc", "image", "text"] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];

export interface SessionNote {
  id: string;
  sessionId: string;
  kind: NoteKind;
  text: string;
  createdAt: string;
}

export interface NotesAnswer {
  notes: SessionNote[];
}

export interface NoteAdded {
  note: SessionNote;
  existing?: true;
}

export const NOTE_MAX_CHARS = 2048;
export const NOTES_MAX = 200;

export function isNoteId(s: string): boolean {
  return /^note-[0-9a-f]{8}$/.test(s);
}

export function isHttpUrl(s: string): boolean {
  return /^https?:\/\/\S+$/i.test(s);
}
