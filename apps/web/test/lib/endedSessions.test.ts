import { describe, expect, it } from "vitest";
import type { BoardSession } from "@/lib/board";
import { ApiError } from "@/lib/api";
import { endedActionError, removeAllLabel } from "@/lib/endedSessions";

const row = (host?: string): BoardSession => ({
  id: "mj-a",
  kind: "claude",
  project: null,
  ticket: null,
  cwd: "/repo",
  model: null,
  effort: null,
  state: "ended",
  alert: null,
  createdAt: 1,
  lastEventAt: 1,
  title: null,
  endReason: null,
  claudeSessionId: null,
  ...(host ? { host } : {}),
});

describe("removeAllLabel", () => {
  it("says how many, and where when not only here", () => {
    expect(removeAllLabel([row(), row()])).toBe("Remove 2?");
    expect(removeAllLabel([row("mac")])).toBe("Remove 1 on mac?");
    expect(removeAllLabel([row(), row("mac"), row("mac")])).toBe("Remove 3 on 2 machines?");
  });
});

describe("endedActionError", () => {
  it("names an older peer by the relay's catch-all 404 only", () => {
    expect(endedActionError(new ApiError(404, "not found", null), "mac")).toBe("mac runs an older Mojito, update it to do this there");
    expect(endedActionError(new ApiError(404, "session not found: mj-a", null), "mac")).toBe("session not found: mj-a");
    expect(endedActionError(new ApiError(404, "not found", null), null)).toBe("not found");
  });

  it("falls back to words for what is no error", () => {
    expect(endedActionError("x", null)).toBe("unknown error");
  });
});
