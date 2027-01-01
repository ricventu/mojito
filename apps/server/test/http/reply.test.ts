import { REPLY_MAX_CHARS } from "@mojito/shared";
import { describe, expect, it, vi } from "vitest";
import { meta, setup } from "./setup";

const RULE = "─".repeat(20);
const replyTmux = () => ({
  hasSession: vi.fn(async () => true),
  captureScreen: vi.fn(async () => `${RULE}\n❯\u00a0\n${RULE}\n`),
  pasteText: vi.fn(async (_id: string, _text: string) => {}),
  sendKeys: vi.fn(async () => {}),
  wait: async () => {},
});
const URL = "/api/sessions/mj-RIC-1/reply";

describe("POST /api/sessions/:id/reply", () => {
  it("types the trimmed text into an idle session, its line breaks as one kind", async () => {
    const tmux = replyTmux();
    const { req, sessions } = setup({ replyTmux: tmux });
    sessions.insert(meta({ state: "idle" }));
    const res = await req(URL, { method: "POST", json: { text: "  yes\r\nplease " } });
    expect([res.status, await res.json()]).toEqual([200, { ok: true }]);
    expect(tmux.pasteText).toHaveBeenCalledWith("mj-RIC-1", "yes\nplease");
  });

  it("is 409 for a session that is not waiting, 404 for an unknown one", async () => {
    const { req, sessions } = setup({ replyTmux: replyTmux() });
    expect((await req(URL, { method: "POST", json: { text: "yes" } })).status).toBe(404);
    sessions.insert(meta({ state: "needs-input" }));
    const res = await req(URL, { method: "POST", json: { text: "1" } });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "claude is asking to choose: answer in the terminal" });
  });

  it.each([
    ["nothing", "  \n "],
    ["an escape sequence", "yes\u001b[201~"],
    ["a NUL", "a\u0000b"],
    ["too much", "x".repeat(REPLY_MAX_CHARS + 1)],
  ])("is 400 for %s, before tmux is asked", async (_what, text) => {
    const tmux = replyTmux();
    const { req, sessions } = setup({ replyTmux: tmux });
    sessions.insert(meta({ state: "idle" }));
    expect((await req(URL, { method: "POST", json: { text } })).status).toBe(400);
    expect(tmux.captureScreen).not.toHaveBeenCalled();
  });
});
