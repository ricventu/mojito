import { describe, expect, it } from "vitest";
import { REPLY_MAX_CHARS, type PeersAnswer, type SessionMeta } from "@mojito/shared";
import { ApiError } from "@/lib/api";
import { answerOrder, canReply, keepReplyDraft, REPLY_MAX, replyDraft, replyError, withPeerReply, withReply } from "@/lib/reply";

const session = (over: Partial<SessionMeta> = {}) =>
  ({ id: "a", kind: "claude", state: "idle", lastMessage: "Ship it?", ...over }) as SessionMeta;

describe("canReply", () => {
  it("is for a claude waiting at its prompt, never a menu or a shell", () => {
    expect(canReply(session())).toBe(true);
    for (const state of ["starting", "running", "needs-input", "ended"] as const) expect(canReply(session({ state }))).toBe(false);
    expect(canReply(session({ kind: "shell" }))).toBe(false);
  });
});

describe("answerOrder", () => {
  it("goes to the blocked ones first, then to those whose turn is over", () => {
    const live = [session({ id: "turn" }), session({ id: "busy", state: "running" }), session({ id: "stuck", state: "needs-input" })];
    const { blocked, order } = answerOrder(live);
    expect([blocked, order.map((s) => s.id)]).toEqual([1, ["stuck", "turn"]]);
  });
});

describe("after a reply", () => {
  it("shows the session at work, its last words gone", () => {
    expect(withReply([session(), session({ id: "b" })], "a")).toMatchObject([
      { state: "running", lastMessage: null },
      { id: "b", state: "idle" },
    ]);
  });

  it("leaves alone one whose own event came first", () => {
    const blocked = session({ state: "needs-input" });
    expect(withReply([blocked], "a")).toEqual([blocked]);
  });

  it("finds a peer's by host and id", () => {
    const answer = { self: "box", peers: ["mac", "pi"].map((name) => ({ name, sessions: [session()] })) } as unknown as PeersAnswer;
    expect(withPeerReply(answer, "mac", "a")!.peers.map((p) => p.sessions[0]!.state)).toEqual(["running", "idle"]);
  });
});

describe("the rest", () => {
  it("caps what is typed where the server does", () => expect(REPLY_MAX).toBe(REPLY_MAX_CHARS));

  it("tells an older peer from a session that is gone", () => {
    expect(replyError(new ApiError(404, "not found", null), "mac")).toContain("mac runs an older version");
    expect(replyError(new ApiError(404, "unknown session: a", null), "mac")).toBe("unknown session: a");
  });

  it("keeps a draft until it is emptied", () => {
    keepReplyDraft("/a", "yes");
    expect(replyDraft("/a")).toBe("yes");
    keepReplyDraft("/a", "");
    expect(replyDraft("/a")).toBe("");
  });
});
