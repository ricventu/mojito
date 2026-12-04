import { describe, it, expect } from "vitest";
import type { NoteKind, SessionNote } from "@mojito/shared";
import { ApiError } from "@/lib/api";
import { OLDER_MOJITO } from "@/lib/commandSync";
import {
  isKept,
  noteFromSelection,
  noteHref,
  noteRemovalKey,
  noteRemovePath,
  notesError,
  notesPath,
  pendingNote,
  visibleNotes,
} from "@/lib/notes";
import { noteKeys } from "@/lib/queryKeys";

const note = (id: string, kind: NoteKind, text: string): SessionNote => ({
  id,
  sessionId: "mj-a",
  kind,
  text,
  createdAt: "2026-12-04T10:00:00.000Z",
});

describe("paths and keys", () => {
  it("encodes ids", () => {
    expect(notesPath("mj-a b")).toBe("/api/sessions/mj-a%20b/notes");
    expect(noteRemovePath("mj-a", "n/1")).toBe("/api/sessions/mj-a/notes/n%2F1/remove");
    expect(noteKeys.list(null, "mj-a")).toEqual(["notes", "", "mj-a"]);
    expect(noteKeys.list("mac", "mj-a")).toEqual(["notes", "mac", "mj-a"]);
  });
});

describe("isKept", () => {
  const notes = [note("1", "url", "https://a.dev")];
  it("matches the same kind and text, trimmed", () => {
    expect(isKept(notes, "url", "https://a.dev")).toBe(true);
    expect(isKept(notes, "url", "  https://a.dev ")).toBe(true);
  });
  it("is false for another kind or no notes", () => {
    expect(isKept(notes, "doc", "https://a.dev")).toBe(false);
    expect(isKept(undefined, "url", "https://a.dev")).toBe(false);
  });
});

describe("noteHref", () => {
  it("gives an http(s) url note's address only", () => {
    expect(noteHref(note("1", "url", "https://a.dev"))).toBe("https://a.dev");
    expect(noteHref(note("2", "url", "javascript:alert(1)"))).toBeNull();
    expect(noteHref(note("3", "text", "https://a.dev"))).toBeNull();
  });
});

describe("visibleNotes", () => {
  it("hides exactly the pending removal", () => {
    const notes = [note("1", "text", "a"), note("2", "text", "b")];
    const out = visibleNotes(notes, new Set([noteRemovalKey("mj-a", "1")]));
    expect(out.map((n) => n.id)).toEqual(["2"]);
    expect(visibleNotes(undefined, new Set())).toEqual([]);
  });
});

describe("notesError", () => {
  it("reads a peer's catch-all 404 as an older Mojito", () => {
    expect(notesError(new ApiError(404, "not found", { error: "not found" }), "mac")).toBe(OLDER_MOJITO);
  });
  it("keeps a real 404's words", () => {
    expect(notesError(new ApiError(404, "unknown session: mj-a", {}), "mac")).toBe("unknown session: mj-a");
    expect(notesError(new ApiError(404, "not found", {}), null)).toBe("not found");
  });
});

describe("pendingNote", () => {
  const notes = [note("n1", "url", "https://a.dev"), note("n2", "text", "hi")];
  it("finds the note of that kind and text whose removal is pending", () => {
    const removing = new Set([noteRemovalKey("mj-a", "n2")]);
    expect(pendingNote(notes, removing, "text", " hi ")?.id).toBe("n2");
  });
  it("ignores a note not being removed, another kind, and no notes", () => {
    const removing = new Set([noteRemovalKey("mj-a", "n2")]);
    expect(pendingNote(notes, removing, "url", "https://a.dev")).toBeUndefined();
    expect(pendingNote(notes, removing, "doc", "hi")).toBeUndefined();
    expect(pendingNote(undefined, removing, "text", "hi")).toBeUndefined();
  });
});

describe("noteFromSelection", () => {
  it("makes a url note of one trimmed http(s) url", () => {
    expect(noteFromSelection("  https://a.dev/x  ")).toEqual({ kind: "url", text: "https://a.dev/x" });
  });
  it("makes a text note of anything else, line breaks kept", () => {
    expect(noteFromSelection("see https://a.dev")).toEqual({ kind: "text", text: "see https://a.dev" });
    expect(noteFromSelection("a\nb")).toEqual({ kind: "text", text: "a\nb" });
    expect(noteFromSelection("javascript:alert(1)")).toEqual({ kind: "text", text: "javascript:alert(1)" });
  });
  it("refuses empty, too long and NUL", () => {
    expect(noteFromSelection("   ")).toBeNull();
    expect(noteFromSelection("a".repeat(2049))).toBeNull();
    expect(noteFromSelection("a".repeat(2048))).toEqual({ kind: "text", text: "a".repeat(2048) });
    expect(noteFromSelection("a\u0000")).toBeNull();
  });
});
