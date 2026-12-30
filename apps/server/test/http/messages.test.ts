import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NO_CONVERSATION } from "@mojito/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cfg, meta, setup } from "./setup";

const AT = "2026-12-24T10:00:00.000Z";
const URL = "/api/sessions/mj-RIC-1/messages";

let home: string;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "mojito-messages-"));
  // The machine running the tests may keep claude's files elsewhere.
  vi.stubEnv("CLAUDE_CONFIG_DIR", "");
  const project = join(home, ".claude", "projects", "-repo-web");
  mkdirSync(project, { recursive: true });
  const asked = { type: "user", uuid: "q", timestamp: AT, promptSource: "typed", origin: { kind: "human" }, message: { content: "deploy?" } };
  const said = { type: "assistant", uuid: "a", timestamp: AT, message: { content: [{ type: "text", text: "`make deploy`" }] } };
  writeFileSync(join(project, "abc-1.jsonl"), `${JSON.stringify(asked)}\n${JSON.stringify(said)}\n`);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(home, { recursive: true, force: true });
});

const app = () => setup({ cfg: { ...cfg, home } });

describe("GET /api/sessions/:id/messages", () => {
  it("answers what the human and claude said in the session's conversation, never cached", async () => {
    const { req, sessions } = app();
    sessions.insert(meta({ claudeSessionId: "abc-1" }));
    const res = await req(URL);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      messages: [
        { id: "q", at: AT, text: "deploy?", author: "human" },
        { id: "a", at: AT, text: "`make deploy`", author: "claude" },
      ],
      more: false,
    });
  });

  it("answers for an ended session too", async () => {
    const { req, sessions } = app();
    sessions.insert(meta({ claudeSessionId: "abc-1", state: "ended" }));
    expect((await req(URL)).status).toBe(200);
  });

  it("is 404 for an unknown session", async () => {
    const res = await app().req("/api/sessions/mj-X/messages");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "unknown session: mj-X" });
  });

  it.each([
    ["a shell", { kind: "shell" as const, ticket: null, claudeSessionId: "abc-1" }],
    ["no conversation id yet", { claudeSessionId: null }],
    ["no file yet", { claudeSessionId: "abc-2" }],
  ])("is 404 with nothing to read: %s", async (_what, over) => {
    const { req, sessions } = app();
    sessions.insert(meta(over));
    const res = await req(URL);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: NO_CONVERSATION });
  });
});
