import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { claudeConfigDir, findConversation, readMessages } from "../../src/sessions/conversation";

const AT = "2026-12-24T10:00:00.000Z";
const line = (over: Record<string, unknown>, content: unknown) =>
  JSON.stringify({ type: "assistant", uuid: "u", timestamp: AT, isSidechain: false, message: { role: "assistant", content }, ...over });
/** A line of claude saying `texts`, as its conversation file has it. */
const said = (id: string, ...texts: string[]) => line({ uuid: id }, texts.map((text) => ({ type: "text", text })));
/** A prompt the human sent, as claude 2.1.358 writes it: a plain string, the turn marked as theirs. */
const asked = (id: string, content: unknown, over: Record<string, unknown> = {}) =>
  JSON.stringify({
    type: "user",
    uuid: id,
    timestamp: AT,
    isSidechain: false,
    promptSource: "typed",
    origin: { kind: "human" },
    message: { role: "user", content },
    ...over,
  });

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "mojito-conversation-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const file = (content: string) => {
  const path = join(dir, "c.jsonl");
  writeFileSync(path, content);
  return path;
};
const lines = (...rows: string[]) => file(`${rows.join("\n")}\n`);
const texts = async (path: string, limits?: Parameters<typeof readMessages>[1]) =>
  (await readMessages(path, limits)).messages.map((m) => m.text);

describe("claudeConfigDir", () => {
  it("is ~/.claude, unless CLAUDE_CONFIG_DIR names another", () => {
    expect(claudeConfigDir("/home/me", {})).toBe("/home/me/.claude");
    expect(claudeConfigDir("/home/me", { CLAUDE_CONFIG_DIR: "/etc/claude" })).toBe("/etc/claude");
  });
});

describe("findConversation", () => {
  const put = (project: string, id: string, mtime: number) => {
    mkdirSync(join(dir, "projects", project), { recursive: true });
    const path = join(dir, "projects", project, `${id}.jsonl`);
    writeFileSync(path, "");
    utimesSync(path, mtime, mtime);
    return path;
  };

  it("finds the file in whichever project folder holds it", async () => {
    put("-repo", "other", 100);
    const path = put("-repo--claude-worktrees-x", "abc-1", 100);
    expect(await findConversation(dir, "abc-1")).toBe(path);
  });

  it("takes the newest of two", async () => {
    put("-a", "abc-1", 100);
    const newest = put("-b", "abc-1", 300);
    put("-c", "abc-1", 200);
    expect(await findConversation(dir, "abc-1")).toBe(newest);
  });

  it("is null for no such file, no projects folder, or an id that is no plain name", async () => {
    expect(await findConversation(dir, "abc-1")).toBeNull();
    put("-a", "abc-1", 100);
    expect(await findConversation(dir, "nope")).toBeNull();
    writeFileSync(join(dir, "projects", "secret.jsonl"), "");
    expect(await findConversation(dir, "../secret")).toBeNull();
  });
});

describe("readMessages", () => {
  it("answers what claude said, oldest first", async () => {
    expect(await readMessages(lines(said("a", "one"), said("b", "**two**")))).toEqual({
      messages: [
        { id: "a", at: AT, text: "one", author: "claude" },
        { id: "b", at: AT, text: "**two**", author: "claude" },
      ],
      more: false,
    });
  });

  it("joins a message's text blocks with a blank line", async () => {
    expect(await texts(lines(said("a", "one", "two")))).toEqual(["one\n\ntwo"]);
  });

  it("reads a line however its JSON is spaced", async () => {
    const spaced = JSON.stringify(JSON.parse(said("a", "one")), null, 1).replace(/\n/g, "");
    expect(spaced).toContain('"type": "assistant"');
    expect(await texts(lines(spaced))).toEqual(["one"]);
  });

  it("is empty for an empty file", async () => {
    expect(await readMessages(file(""))).toEqual({ messages: [], more: false });
  });

  it("skips everything that is not claude talking to the human", async () => {
    const text = [{ type: "text", text: "no" }];
    const path = lines(
      line({ isSidechain: true }, text),
      line({ isApiErrorMessage: true }, text),
      line({ type: "user" }, [{ type: "tool_result", tool_use_id: "t", content: "no" }]),
      line({}, [{ type: "thinking", thinking: '"type":"text"' }]),
      line({}, [{ type: "tool_use", name: "Bash", input: { x: '"type":"text"' } }]),
      said("blank", "  \n"),
      "not json",
      '{"type":"assistant"}',
      '{"type":"assistant","message":{"content":"\\"type\\":\\"text\\""}}',
      "null",
      said("yes", "yes"),
    );
    expect(await texts(path)).toEqual(["yes"]);
  });

  it("skips a last line still being written", async () => {
    const half = said("b", "two");
    expect(await texts(file(`${said("a", "one")}\n${half.slice(0, half.length - 9)}`))).toEqual(["one"]);
  });

  it("stops at the message limit, and says whether there were more", async () => {
    const three = lines(said("a", "one"), said("b", "two"), said("c", "three"));
    expect(await readMessages(three, { messages: 2 })).toMatchObject({ messages: [{ id: "b" }, { id: "c" }], more: true });
    const two = lines(line({ type: "user" }, [{ type: "tool_result", content: "x" }]), said("b", "two"), said("c", "three"));
    expect(await readMessages(two, { messages: 2 })).toMatchObject({ messages: [{ id: "b" }, { id: "c" }], more: false });
  });

  it("reads the same whatever the chunk cuts: a line, a character", async () => {
    const path = lines(said("a", "perché 🙂"), said("b", "è così"), said("c", "🙂🙂"));
    const whole = await readMessages(path);
    expect(whole.messages.map((m) => m.text)).toEqual(["perché 🙂", "è così", "🙂🙂"]);
    for (const chunk of [1, 7, 64, 200]) expect(await readMessages(path, { chunk })).toEqual(whole);
  });

  it("stops at the byte limit, with more to read", async () => {
    const path = lines(said("a", "x".repeat(500)), said("b", "last"));
    expect(await readMessages(path, { bytes: 200, chunk: 100 })).toMatchObject({ messages: [{ id: "b" }], more: true });
  });

  describe("with prompts", () => {
    const withPrompts = async (...rows: string[]) =>
      (await readMessages(lines(...rows), { prompts: true })).messages.map((m) => [m.author, m.text]);

    it("answers the human's prompts too, in their place, marked as the human's", async () => {
      expect(await readMessages(lines(asked("q", "why?"), said("a", "because")), { prompts: true })).toEqual({
        messages: [
          { id: "q", at: AT, text: "why?", author: "human" },
          { id: "a", at: AT, text: "because", author: "claude" },
        ],
        more: false,
      });
    });

    it("leaves them out unless asked: the session row wants claude's last words", async () => {
      expect(await texts(lines(said("a", "one"), asked("q", "two")))).toEqual(["one"]);
    });

    it("takes a prompt's text blocks without its images, trimmed", async () => {
      const content = [
        { type: "text", text: "[Image #1] this card " },
        { type: "image", source: { type: "base64", media_type: "image/png", data: "iVBOR" } },
        { type: "text", text: "is too dark\n" },
      ];
      expect(await withPrompts(asked("q", content))).toEqual([["human", "[Image #1] this card \n\nis too dark"]]);
    });

    it("counts a suggestion taken and a prompt queued while claude worked", async () => {
      expect(
        await withPrompts(asked("a", "one", { promptSource: "suggestion_accepted" }), asked("b", "two", { promptSource: "queued" })),
      ).toEqual([
        ["human", "one"],
        ["human", "two"],
      ]);
    });

    it("writes a slash command sent to claude as it was typed, not one claude code ran itself", async () => {
      const sent = (name: string, args: string) =>
        `<command-message>${name.slice(1)}</command-message>\n<command-name>${name}</command-name>\n<command-args>${args}</command-args>`;
      // As 2.1.358 records /clear, /model, /compact: name first, no origin, its output on the next line.
      const ran = "<command-name>/model</command-name>\n            <command-message>model</command-message>\n            <command-args></command-args>";
      expect(
        await withPrompts(
          asked("a", sent("/impeccable:impeccable", "polish the landing"), { promptSource: undefined }),
          asked("b", sent("/review", ""), { promptSource: undefined, origin: undefined }),
          asked("c", ran, { promptSource: undefined, origin: undefined }),
        ),
      ).toEqual([
        ["human", "/impeccable:impeccable polish the landing"],
        ["human", "/review"],
      ]);
    });

    it("keeps a typed prompt that starts like a tag", async () => {
      expect(await withPrompts(asked("q", "<div> is not closed"))).toEqual([["human", "<div> is not closed"]]);
    });

    it("skips what claude's harness wrote in the human's place", async () => {
      expect(
        await withPrompts(
          asked("meta", "Base directory for this skill", { isMeta: true }),
          asked("summary", "This session is being continued", { isCompactSummary: true }),
          asked("side", "a subagent's task", { isSidechain: true }),
          asked("system", "Continue the redesign", { promptSource: "system", origin: undefined }),
          asked("peer", "[Subagent hand-back]", { promptSource: undefined, origin: { kind: "peer" } }),
          asked("task", "<task-notification>done</task-notification>", { promptSource: undefined, origin: undefined }),
          asked("stdout", "<local-command-stdout>Set model</local-command-stdout>", { promptSource: undefined, origin: undefined }),
          asked("bash", "<bash-input>ls</bash-input>", { promptSource: undefined, origin: undefined }),
          asked("stop", [{ type: "text", text: "[Request interrupted by user]" }], { promptSource: undefined, origin: undefined }),
          asked("blank", "  \n"),
          asked("tool", [{ type: "tool_result", tool_use_id: "t", content: "x" }]),
          asked("yes", "yes"),
        ),
      ).toEqual([["human", "yes"]]);
    });

    it("takes a plain prompt from a claude that does not mark whose it is", async () => {
      expect(await withPrompts(asked("q", "hi", { promptSource: undefined, origin: undefined }))).toEqual([["human", "hi"]]);
    });

    it("counts prompts against the limit", async () => {
      const path = lines(said("a", "one"), asked("b", "two"), said("c", "three"));
      expect(await readMessages(path, { messages: 2, prompts: true })).toMatchObject({
        messages: [{ id: "b" }, { id: "c" }],
        more: true,
      });
    });
  });
});
