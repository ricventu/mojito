import { describe, expect, it } from "vitest";
import type { TicketBlocker } from "@mojito/shared";
import { blockCheck, launchLabel } from "@/lib/blockers";

const blocker: TicketBlocker = { identifier: "RIC-1", title: "One", url: "https://linear.app/x/issue/RIC-1", statusName: "Todo" };

describe("blockCheck", () => {
  it("is checking until the first answer", () => {
    expect(blockCheck({ data: undefined, isError: false, isFetching: true })).toEqual({ kind: "checking" });
  });

  it("is clear when nothing blocks the ticket", () => {
    expect(blockCheck({ data: [], isError: false, isFetching: false })).toEqual({ kind: "clear" });
  });

  it("carries the open blockers", () => {
    expect(blockCheck({ data: [blocker], isError: false, isFetching: false })).toEqual({ kind: "blocked", blockers: [blocker] });
  });

  it("is unknown, never clear, when the read failed", () => {
    expect(blockCheck({ data: undefined, isError: true, isFetching: false })).toEqual({ kind: "unknown" });
  });

  it("keeps what was read when a re-read fails", () => {
    expect(blockCheck({ data: [blocker], isError: true, isFetching: false })).toEqual({ kind: "blocked", blockers: [blocker] });
    expect(blockCheck({ data: [], isError: true, isFetching: false })).toEqual({ kind: "clear" });
  });

  it("does not trust an old clear answer while it is read again, but keeps known blockers", () => {
    expect(blockCheck({ data: [], isError: false, isFetching: true })).toEqual({ kind: "checking" });
    expect(blockCheck({ data: [blocker], isError: false, isFetching: true })).toEqual({ kind: "blocked", blockers: [blocker] });
  });
});

describe("launchLabel", () => {
  const idle = { launching: false, checking: false, armed: false, guarded: false };

  it("names what a tap does, or what it waits for", () => {
    expect(launchLabel(idle)).toBe("Launch");
    expect(launchLabel({ ...idle, guarded: true })).toBe("Launch anyway");
    expect(launchLabel({ ...idle, guarded: true, armed: true })).toBe("Tap again to launch");
    expect(launchLabel({ ...idle, guarded: true, armed: true, checking: true })).toBe("Checking blockers…");
    expect(launchLabel({ launching: true, checking: true, armed: true, guarded: true })).toBe("Launching…");
  });
});
