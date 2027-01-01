import { describe, expect, it } from "vitest";
import type { SessionKind, SessionState } from "@mojito/shared";
import { endLook } from "@/lib/endReason";
import { dotSaysState, stateLook } from "@/lib/sessionState";

const look = (state: SessionState, kind: SessionKind = "claude") => stateLook({ state, kind, endReason: null });

describe("stateLook", () => {
  it.each([
    ["running", "Working", "text-success", "bg-success-dot ring-2 ring-success-dot/30"],
    ["idle", "Your turn", "text-foreground", "bg-foreground"],
    ["needs-input", "Needs you", "text-attention-foreground", "bg-attention"],
    ["starting", "Starting", "text-info", "bg-info"],
    ["ended", "Ended", "text-muted-foreground", "bg-muted-foreground/40"],
  ] as const)("%s reads %s", (state, word, text, dot) => {
    expect(look(state)).toMatchObject({ word, text, dot });
  });

  it("a live shell has no turns", () => {
    expect(look("running", "shell")).toMatchObject({
      word: "Shell",
      text: "text-muted-foreground",
      dot: "bg-muted-foreground/40",
    });
    expect(look("ended", "shell").word).toBe("Ended");
  });

  it("an abnormal end keeps its reason in red, and why", () => {
    expect(stateLook({ state: "ended", kind: "claude", endReason: "oom" })).toMatchObject({
      word: endLook("oom").label,
      text: "text-danger",
      description: endLook("oom").description,
    });
  });
});

describe("dotSaysState", () => {
  it.each([
    ["running", true],
    ["idle", true],
    ["needs-input", false],
    ["starting", false],
  ] as const)("%s: %s", (state, expected) => {
    expect(dotSaysState({ state, kind: "claude" })).toBe(expected);
    expect(dotSaysState({ state, kind: "ticket" })).toBe(expected);
  });

  it("a shell keeps its word", () => {
    expect(dotSaysState({ state: "idle", kind: "shell" })).toBe(false);
  });
});
