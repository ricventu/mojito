import { describe, expect, it } from "vitest";
import { NoteBody, isNoteId } from "../src";

const ok = (kind: string, text: string) => NoteBody.safeParse({ kind, text }).success;

describe("NoteBody", () => {
  it("trims text", () => {
    const r = NoteBody.safeParse({ kind: "text", text: "  hi  " });
    expect(r.success && r.data.text).toBe("hi");
  });
  it("bounds text", () => {
    expect(ok("text", "   ")).toBe(false);
    expect(ok("text", "a".repeat(2049))).toBe(false);
    expect(ok("text", "a".repeat(2048))).toBe(true);
    expect(ok("text", "a\u0000b")).toBe(false);
  });
  it("checks each kind", () => {
    expect(ok("url", "https://x.dev/a")).toBe(true);
    expect(ok("url", "javascript:alert(1)")).toBe(false);
    expect(ok("url", "data:text/html,x")).toBe(false);
    expect(ok("doc", "docs/a.md")).toBe(true);
    expect(ok("doc", "docs/a.txt")).toBe(false);
    expect(ok("image", "shot.png")).toBe(true);
    expect(ok("image", "x.svg")).toBe(false);
    expect(ok("other", "x")).toBe(false);
  });
});

describe("isNoteId", () => {
  it("accepts note-<hex8> only", () => {
    expect(isNoteId("note-0a1b2c3d")).toBe(true);
    for (const s of ["note-0A1B2C3D", "note-abc", "../x"]) expect(isNoteId(s)).toBe(false);
  });
});
