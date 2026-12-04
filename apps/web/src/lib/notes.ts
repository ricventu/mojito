import { NOTE_MAX_CHARS, isHttpUrl, type NoteKind, type SessionNote } from "@mojito/shared";
import { ApiError } from "@/lib/api";
import { OLDER_MOJITO } from "@/lib/commandSync";

export function notesPath(sessionId: string): string {
  return `/api/sessions/${encodeURIComponent(sessionId)}/notes`;
}

export function noteRemovePath(sessionId: string, noteId: string): string {
  return `${notesPath(sessionId)}/${encodeURIComponent(noteId)}/remove`;
}

/** Whether a note of this kind and text is already kept (the text compared trimmed). */
export function isKept(notes: readonly SessionNote[] | undefined, kind: NoteKind, text: string): boolean {
  const t = text.trim();
  return !!notes?.some((n) => n.kind === kind && n.text.trim() === t);
}

/** The note of this kind and text whose removal is pending (inside its Undo window), if any. */
export function pendingNote(
  notes: readonly SessionNote[] | undefined,
  removing: ReadonlySet<string>,
  kind: NoteKind,
  text: string,
): SessionNote | undefined {
  const t = text.trim();
  return notes?.find((n) => n.kind === kind && n.text.trim() === t && removing.has(noteRemovalKey(n.sessionId, n.id)));
}

/** The address a `url` note opens, only when it is http(s): a note's text reaches an `href`. */
export function noteHref(note: SessionNote): string | null {
  return note.kind === "url" && isHttpUrl(note.text) ? note.text : null;
}

/**
 * The note a terminal selection would keep: the trimmed text, a `url` note when it is one http(s)
 * address, else `text`. Null when empty, over `NOTE_MAX_CHARS` or holding a NUL (the server's rules).
 */
export function noteFromSelection(text: string): { kind: "url" | "text"; text: string } | null {
  const t = text.trim();
  if (t === "" || t.length > NOTE_MAX_CHARS || t.includes("\u0000")) return null;
  return { kind: isHttpUrl(t) ? "url" : "text", text: t };
}

export function noteRemovalKey(sessionId: string, noteId: string): string {
  return `${sessionId}/${noteId}`;
}

/** The notes minus the ones whose removal is pending (the Undo window). */
export function visibleNotes(notes: readonly SessionNote[] | undefined, removing: ReadonlySet<string>): SessionNote[] {
  return (notes ?? []).filter((n) => !removing.has(noteRemovalKey(n.sessionId, n.id)));
}

/**
 * A failed notes call's message. A peer without the routes answers the catch-all 404 (`not found`);
 * a 404 that names the session (`unknown session: …`) is a real answer and keeps its words.
 */
export function notesError(e: unknown, host: string | null): string {
  if (host !== null && e instanceof ApiError && e.status === 404 && e.message === "not found") return OLDER_MOJITO;
  return e instanceof Error ? e.message : "unknown error";
}
