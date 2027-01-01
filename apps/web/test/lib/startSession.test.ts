import { describe, expect, it } from "vitest";
import { looseKey, type BoardSession } from "@/lib/board";
import type { WaitingSession } from "@/lib/peers";
import { startSession } from "@/lib/startSession";

const here = { id: "a" } as BoardSession;
const there = { id: "a", host: "mac" } as BoardSession;

describe("startSession", () => {
  it("opens the agent that has waited longest, on its machine", () => {
    const waiting = [{ session: { id: "b" }, host: "mac" }] as WaitingSession[];
    expect(startSession(waiting, [here], looseKey(here))).toEqual({ host: "mac", id: "b" });
  });

  it("else the last terminal, told apart from its namesake on another machine", () => {
    expect(startSession([], [here, there], looseKey(there))).toEqual({ host: "mac", id: "a" });
    expect(startSession([], [there, here], looseKey(here))).toEqual({ host: null, id: "a" });
  });

  it("nothing when that one is gone, or there was none", () => {
    expect(startSession([], [here], looseKey(there))).toBeNull();
    expect(startSession([], [here], null)).toBeNull();
  });
});
