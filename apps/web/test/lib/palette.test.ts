import { describe, expect, it } from "vitest";
import type { PeerSnapshot, SessionMeta } from "@mojito/shared";
import { filterPalette, paletteItems } from "@/lib/palette";
import { shortcutFor, type KeyLike } from "@/lib/shortcuts";

const session = (over: Partial<SessionMeta>): SessionMeta => ({
  id: "mj-x",
  kind: "claude",
  project: "Web",
  ticket: null,
  cwd: "/r",
  model: null,
  effort: null,
  state: "idle",
  alert: null,
  createdAt: 1,
  lastEventAt: 1,
  title: null,
  endReason: null,
  claudeSessionId: null,
  ...over,
});

const peer = (over: Partial<PeerSnapshot>): PeerSnapshot => ({
  name: "box",
  url: "https://box",
  online: true,
  sessions: [],
  projects: [],
  ticketTitles: {},
  ...over,
});

describe("paletteItems", () => {
  it("lists live sessions newest first, here then online peers, then actions, pages and projects", () => {
    const items = paletteItems({
      sessions: [
        session({ id: "mj-old", title: "Old", createdAt: 1 }),
        session({ id: "mj-RIC-1", kind: "ticket", ticket: "RIC-1", createdAt: 2 }),
        session({ id: "mj-gone", state: "ended", createdAt: 3 }),
      ],
      tickets: [{ identifier: "RIC-1", title: "Fix login" }],
      peers: [
        peer({ sessions: [session({ id: "mj-p", title: "On box" })] }),
        peer({ name: "mac", online: false, sessions: [session({ id: "mj-q" })] }),
      ],
      projects: ["Web"],
    });
    expect(items.map((i) => i.label)).toEqual([
      "RIC-1",
      "Old",
      "On box",
      "New ticket",
      "New session",
      "Keyboard shortcuts",
      "Home",
      "Services",
      "Schedules",
      "Settings",
      "Web · Git graph",
      "Web · Docs",
    ]);
    expect(items[0]).toMatchObject({ hint: "Fix login · Web", action: { kind: "go", href: "/session/mj-RIC-1" } });
    expect(items[2]).toMatchObject({ hint: "Web · box", session: { state: "idle" }, action: { kind: "go", href: "/session/mj-p?host=box" } });
    expect(items[5]).toMatchObject({ id: "shortcuts", group: "Actions", action: { kind: "shortcuts" } });
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
  });
});

describe("filterPalette", () => {
  const items = paletteItems({
    sessions: [session({ id: "mj-RIC-1", kind: "ticket", ticket: "RIC-1" })],
    tickets: [{ identifier: "RIC-1", title: "Fix login" }],
    peers: [],
    projects: ["Weflo"],
  });

  it("keeps everything for a blank query", () => {
    expect(filterPalette(items, "  ")).toEqual(items);
  });

  it("needs every word, in any order and case", () => {
    expect(filterPalette(items, "LOGIN ric").map((i) => i.label)).toEqual(["RIC-1"]);
    expect(filterPalette(items, "git weflo").map((i) => i.label)).toEqual(["Weflo · Git graph"]);
    expect(filterPalette(items, "nothing here")).toEqual([]);
  });
});

describe("tickets in the palette", () => {
  const items = paletteItems({
    sessions: [session({ id: "mj-RIC-1", kind: "ticket", ticket: "RIC-1" })],
    tickets: [
      { identifier: "RIC-1", title: "Fix login", project: "Weflo" },
      { identifier: "RIC-2", title: "Export invoices", project: "Weflo" },
    ],
    peers: [],
    projects: [],
  });

  it("are listed only once something is typed, and open the ticket", () => {
    expect(filterPalette(items, "").some((i) => i.group === "Tickets")).toBe(false);
    expect(filterPalette(items, "invoices")).toEqual([
      expect.objectContaining({ label: "RIC-2", hint: "Export invoices · Weflo", action: { kind: "ticket", identifier: "RIC-2" } }),
    ]);
  });

  it("leave out a ticket whose live session is already listed", () => {
    expect(items.filter((i) => i.group === "Tickets").map((i) => i.label)).toEqual(["RIC-2"]);
  });
});

describe("shortcutFor", () => {
  const key = (k: string, over: Partial<KeyLike> = {}): KeyLike => ({
    key: k,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    editable: false,
    ...over,
  });

  it("maps the single keys outside fields", () => {
    expect(shortcutFor(key("n"))).toBe("new-ticket");
    expect(shortcutFor(key("s"))).toBe("new-session");
    expect(shortcutFor(key("j"))).toBe("next-card");
    expect(shortcutFor(key("k"))).toBe("previous-card");
    expect(shortcutFor(key("?"))).toBe("help");
    expect(shortcutFor(key("x"))).toBeNull();
  });

  it("leaves typing alone, and any key with a modifier", () => {
    expect(shortcutFor(key("n", { editable: true }))).toBeNull();
    expect(shortcutFor(key("N", { metaKey: true }))).toBeNull();
    expect(shortcutFor(key("j", { altKey: true }))).toBeNull();
  });

  it("opens the palette on Cmd-K anywhere, Ctrl-K only outside a field (readline's kill-line)", () => {
    expect(shortcutFor(key("k", { metaKey: true, editable: true }))).toBe("palette");
    expect(shortcutFor(key("K", { ctrlKey: true }))).toBe("palette");
    expect(shortcutFor(key("k", { ctrlKey: true, editable: true }))).toBeNull();
  });
});
