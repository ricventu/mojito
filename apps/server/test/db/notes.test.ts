import { describe, expect, it } from "vitest";
import type { SessionNote } from "@mojito/shared";
import { openDb } from "../../src/db/db";
import { NotesRepo } from "../../src/db/notes";

const note = (over: Partial<SessionNote> = {}): SessionNote => ({
  id: "n1",
  sessionId: "a",
  kind: "url",
  text: "https://example.com",
  createdAt: "2026-12-04T10:00:00.000Z",
  ...over,
});

const setup = () => new NotesRepo(openDb(":memory:"));

describe("NotesRepo", () => {
  it("lists newest first, ties by insertion order reversed", () => {
    const repo = setup();
    repo.insert(note({ id: "old", createdAt: "2026-12-04T09:00:00.000Z" }));
    repo.insert(note({ id: "t1" }));
    repo.insert(note({ id: "t2" }));
    expect(repo.list("a").map((n) => n.id)).toEqual(["t2", "t1", "old"]);
    expect(repo.list("a")[0]).toEqual(note({ id: "t2" }));
  });

  it("never lists another session's notes", () => {
    const repo = setup();
    repo.insert(note({ id: "x", sessionId: "b" }));
    expect(repo.list("a")).toEqual([]);
  });

  it("find matches kind and text exactly", () => {
    const repo = setup();
    repo.insert(note());
    expect(repo.find("a", "url", "https://example.com")?.id).toBe("n1");
    expect(repo.find("a", "text", "https://example.com")).toBeNull();
    expect(repo.find("a", "url", "https://example.org")).toBeNull();
    expect(repo.find("b", "url", "https://example.com")).toBeNull();
  });

  it("remove is scoped to the session and true once", () => {
    const repo = setup();
    repo.insert(note());
    expect(repo.remove("b", "n1")).toBe(false);
    expect(repo.count("a")).toBe(1);
    expect(repo.remove("a", "n1")).toBe(true);
    expect(repo.remove("a", "n1")).toBe(false);
  });

  it("clear removes one session's notes and counts them", () => {
    const repo = setup();
    repo.insert(note({ id: "1" }));
    repo.insert(note({ id: "2" }));
    repo.insert(note({ id: "3", sessionId: "b" }));
    expect(repo.count("a")).toBe(2);
    expect(repo.clear("a")).toBe(2);
    expect(repo.count("a")).toBe(0);
    expect(repo.count("b")).toBe(1);
  });
});
