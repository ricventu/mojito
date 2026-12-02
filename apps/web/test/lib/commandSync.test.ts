import { DEFAULT_COMMANDS, type Command } from "@mojito/shared";
import { describe, expect, it } from "vitest";
import { ApiError } from "../../src/lib/api";
import {
  addToLabel,
  compareCommands,
  conflictsLeftNote,
  editedLabel,
  isOlderPeer,
  syncAllLines,
  syncAllWrites,
  syncChip,
  syncError,
  syncWrites,
  withRemovedHere,
  type HostCommands,
} from "../../src/lib/commandSync";

const cmd = (id: string, over: Partial<Command> = {}): Command => ({
  id, name: id, icon: "zap", project: null, excluded: [], model: "sonnet", effort: "high", worktree: false, prompt: "a", ...over,
});
const host = (h: string | null, commands: Command[] | null, over: Partial<HostCommands> = {}): HostCommands => ({
  host: h, name: h ?? "self", online: true, projects: ["Web", "Api"], commands, ...over,
});
const lint = cmd("cmd-a1b2c3", { name: "Lint" });
const lintB = { ...lint, prompt: "b" };
const clean = cmd("clean");

describe("compareCommands", () => {
  it("marks each host same, differs, missing, notHere or offline", () => {
    const deploy = cmd("cmd-d00000", { project: "Api" });
    const hosts = [
      host(null, [lint, clean, deploy]),
      host("mac", [lintB], { projects: ["Web"] }),
      host("box2", null, { online: false }),
    ];
    const rows = compareCommands(hosts);
    const states = (id: string) => rows.find((r) => r.id === id)!.cells.map((c) => c.state);
    expect(states(lint.id)).toEqual(["same", "differs", "offline"]);
    expect(states("clean")).toEqual(["same", "missing", "offline"]);
    expect(states(deploy.id)).toEqual(["same", "notHere", "offline"]);
  });

  it("a command only a peer holds is listed after this node's, the peer's as reference", () => {
    const rows = compareCommands([host(null, [lint]), host("mac", [clean, lintB])]);
    expect(rows.map((r) => r.id)).toEqual([lint.id, "clean"]);
    expect(rows[1].command).toBe(rows[1].cells[1].command);
    expect(rows[1].cells.map((c) => c.state)).toEqual(["missing", "same"]);
    expect(rows[0].command).toEqual(lint);
  });

  it("a row with notHere and offline cells only is in sync", () => {
    const deploy = cmd("cmd-d00000", { project: "Api" });
    const [row] = compareCommands([host(null, [deploy]), host("mac", [], { projects: ["Web"] }), host("box2", null, { online: false })]);
    expect(row.inSync).toBe(true);
    expect(row.oneTap).toBe(false);
  });

  it("is one tap only when one version just needs filling in", () => {
    const [a] = compareCommands([host(null, [lint]), host("mac", [])]);
    expect(a.oneTap).toBe(true);
    const [b] = compareCommands([host(null, [lint]), host("mac", [lintB])]);
    expect(b.oneTap).toBe(false);
    expect(b.versions.map((v) => v.hosts)).toEqual([["self"], ["mac"]]);
  });
});

describe("syncWrites", () => {
  it("writes the chosen version where it differs or is missing, with what each host held", () => {
    const hosts = [host(null, [lint]), host("mac", [lintB]), host("box", [])];
    const [row] = compareCommands(hosts);
    expect(syncWrites(row, hosts, lint)).toEqual([
      { host: "mac", name: "mac", body: { upsert: [lint], remove: [], expected: { [lint.id]: lintB } } },
      { host: "box", name: "box", body: { upsert: [lint], remove: [], expected: { [lint.id]: null } } },
    ]);
  });

  it("with Not there removes it from every host holding it", () => {
    const hosts = [host(null, [lint]), host("mac", [lintB]), host("box", []), host("off", null, { online: false })];
    const [row] = compareCommands(hosts);
    expect(syncWrites(row, hosts, null)).toEqual([
      { host: null, name: "self", body: { upsert: [], remove: [lint.id], expected: { [lint.id]: lint } } },
      { host: "mac", name: "mac", body: { upsert: [], remove: [lint.id], expected: { [lint.id]: lintB } } },
    ]);
  });

  it("never writes a notHere host", () => {
    const deploy = cmd("cmd-d00000", { project: "Api" });
    const hosts = [host(null, [deploy]), host("mac", [], { projects: ["Web"] })];
    const [row] = compareCommands(hosts);
    expect(syncWrites(row, hosts, deploy)).toEqual([]);
  });
});

describe("syncAllWrites", () => {
  it("does only the one-tap rows, one body per host", () => {
    const hosts = [host(null, [lint, clean]), host("mac", [lintB])];
    const rows = compareCommands(hosts);
    expect(rows.find((r) => r.id === lint.id)!.oneTap).toBe(false);
    expect(syncAllWrites(rows, hosts)).toEqual([
      { host: "mac", name: "mac", body: { upsert: [clean], remove: [], expected: { clean: null } } },
    ]);
    const more = [host(null, [lint, clean]), host("mac", [])];
    expect(syncAllWrites(compareCommands(more), more)).toEqual([
      { host: "mac", name: "mac", body: { upsert: [lint, clean], remove: [], expected: { [lint.id]: null, clean: null } } },
    ]);
  });
});

describe("withRemovedHere", () => {
  it("leaves a default deleted on this node to its Sync sheet, never to a one-tap add", () => {
    const hosts = [host(null, [lint]), host("mac", [lint, clean]), host("box", [])];
    const rows = withRemovedHere(compareCommands(hosts), ["clean"]);
    const cleanRow = rows.find((r) => r.id === "clean")!;
    expect(cleanRow.oneTap).toBe(false);
    expect(cleanRow.inSync).toBe(false);
    // Lint still fills box; Clean goes nowhere, box included, until it is settled one by one.
    expect(syncAllWrites(rows, hosts)).toEqual([
      { host: "box", name: "box", body: { upsert: [lint], remove: [], expected: { [lint.id]: null } } },
    ]);
    expect(conflictsLeftNote(rows)).toBe("clean differs — sync it one by one");
  });

  it("changes nothing for a default this node holds or never deleted", () => {
    const hosts = [host(null, [clean]), host("mac", [])];
    const rows = compareCommands(hosts);
    expect(withRemovedHere(rows, ["clean"])).toEqual(rows);
    const elsewhere = [host(null, []), host("mac", [clean])];
    expect(withRemovedHere(compareCommands(elsewhere), [])[0].oneTap).toBe(true);
  });
});

describe("syncAllLines", () => {
  it("names each one-tap command and where it goes", () => {
    const deploy = cmd("cmd-d00000", { name: "Deploy" });
    const hosts = [host("ai-tonic", [lint, clean, deploy]), host("mac", [deploy]), host("box", [lintB, deploy])];
    expect(syncAllLines(compareCommands(hosts))).toEqual(["Add clean to mac, box"]);
    const two = [host(null, [lint, clean]), host("mac", [lint]), host("box", [clean])];
    expect(syncAllLines(compareCommands(two))).toEqual(["Add Lint to box", "Add clean to mac"]);
  });
});

describe("editedLabel", () => {
  it("names a default, an unknown date, and a day with the year only when it is not this one", () => {
    const now = new Date("2026-12-02T12:00:00Z");
    expect(editedLabel({ ...DEFAULT_COMMANDS[0] }, now)).toBe("default");
    expect(editedLabel({ ...lint, editedAt: undefined }, now)).toBe("unknown");
    expect(editedLabel({ ...lint, editedAt: "2026-11-28T09:00:00.000Z" }, now)).toBe("28 Nov");
    expect(editedLabel({ ...lint, editedAt: "2025-11-28T09:00:00.000Z" }, now)).toBe("28 Nov 2025");
  });
});

describe("syncError", () => {
  it("names an older peer", () => {
    expect(syncError(new ApiError(404, "not found", { error: "not found" }), "mac")).toBe("runs an older Mojito");
    expect(syncError(new ApiError(409, "Lint changed on mac, check again", null), "mac")).toBe("Lint changed on mac, check again");
  });
  it("isOlderPeer: a peer's 404 only", () => {
    expect(isOlderPeer(new ApiError(404, "x", null), "mac")).toBe(true);
    expect(isOlderPeer(new ApiError(404, "x", null), null)).toBe(false);
    expect(isOlderPeer(new ApiError(409, "x", null), "mac")).toBe(false);
    expect(isOlderPeer(new Error("x"), "mac")).toBe(false);
  });
});

describe("syncChip", () => {
  it("reads each state with the host's date for its version", () => {
    const now = new Date("2026-12-02T12:00:00Z");
    const dated = { ...lint, editedAt: "2026-11-28T09:00:00.000Z" };
    const deploy = cmd("cmd-d00000", { project: "Api" });
    const rows = compareCommands([
      host("ai-tonic", [dated, clean, deploy]),
      host("mac", [{ ...lintB, editedAt: "2026-11-30T09:00:00.000Z" }], { projects: ["Web"] }),
      host("box2", null, { online: false }),
    ]);
    const chips = (id: string) => rows.find((r) => r.id === id)!.cells.map((c) => syncChip(c, now));
    expect(chips(lint.id)).toEqual([
      { text: "ai-tonic ✓ 28 Nov", tone: "plain" },
      { text: "mac ≠ 30 Nov", tone: "warning" },
      { text: "box2 · offline", tone: "dim" },
    ]);
    expect(chips("clean").slice(0, 2)).toEqual([
      { text: "ai-tonic ✓ default", tone: "plain" },
      { text: "mac —", tone: "plain" },
    ]);
    expect(chips(deploy.id)[1]).toEqual({ text: "mac · not here", tone: "dim" });
  });
});

describe("addToLabel", () => {
  it("names the hosts a one-tap sync fills", () => {
    const rows = compareCommands([host(null, [lint]), host("mac", []), host("box2", [])]);
    expect(addToLabel(rows[0])).toBe("Add to mac, box2");
  });
});

describe("conflictsLeftNote", () => {
  it("names the rows Sync all cannot settle", () => {
    expect(conflictsLeftNote(compareCommands([host(null, [lint]), host("mac", [])]))).toBeNull();
    expect(conflictsLeftNote(compareCommands([host(null, [lint]), host("mac", [lintB])]))).toBe("Lint differs — sync it one by one");
    const deploy = cmd("cmd-d00000", { name: "Deploy" });
    const two = compareCommands([host(null, [clean, lint]), host("mac", [{ ...clean, prompt: "z" }, lintB])]);
    expect(conflictsLeftNote(two)).toBe("clean and Lint differ — sync them one by one");
    const three = compareCommands([host(null, [clean, lint, deploy]), host("mac", [{ ...clean, prompt: "z" }, lintB, { ...deploy, prompt: "z" }])]);
    expect(conflictsLeftNote(three)).toBe("clean, Lint and Deploy differ — sync them one by one");
  });
});
