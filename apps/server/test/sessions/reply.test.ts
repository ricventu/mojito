import { describe, expect, it, vi } from "vitest";
import { promptIsEmpty, sendReply, type ReplyTmux } from "../../src/sessions/reply";

const RULE = `\u001b[38;5;244m${"─".repeat(40)}`;
const screen = (...rows: string[]) => ["⏺ Which one?", "", RULE, ...rows, RULE, "\u001b[39m  ⏵⏵ auto mode on", ""].join("\n");
const EMPTY = screen("\u001b[39m❯\u00a0");

const tmux = (over: Partial<ReplyTmux> = {}) => {
  const calls: string[] = [];
  const t: ReplyTmux = {
    hasSession: vi.fn(async () => true),
    captureScreen: vi.fn(async () => EMPTY),
    pasteText: vi.fn(async (_id, text) => void calls.push(`paste ${text}`)),
    sendKeys: vi.fn(async (_id, keys) => void calls.push(`keys ${keys}`)),
    wait: async () => void calls.push("wait"),
    ...over,
  };
  return { t, calls };
};
const idle = { id: "mj-RIC-1", kind: "ticket", state: "idle" } as const;

describe("promptIsEmpty", () => {
  it.each([
    ["nothing typed", EMPTY],
    ["claude's own suggestion, drawn dim", screen('❯\u00a0\u001b[2mTry "fix the tests"\u001b[0m')],
    ["a title on the rule", EMPTY.replace(RULE, "──── plan ────")],
  ])("is true with %s", (_what, s) => expect(promptIsEmpty(s)).toBe(true));

  it.each([
    ["a draft", screen("❯\u00a0half a tho")],
    ["a draft in a colour whose number is the dim attribute's", screen("❯\u00a0\u001b[38;5;2mhalf\u001b[39m")],
    ["a draft after the dim text ends", screen("❯\u00a0\u001b[2mx\u001b[22mhalf")],
    ["a draft of two rows", screen("❯\u00a0", "  second")],
    ["a menu", screen("❯ 1. Yes")],
    ["bash mode", screen("!\u00a0")],
    ["no box at all", "Do you trust this folder?\n❯ 1. Yes\n  2. No\n"],
    ["a single rule", `${RULE}\n❯\u00a0\n`],
    ["nothing on screen", ""],
  ])("is false with %s", (_what, s) => expect(promptIsEmpty(s)).toBe(false));
});

describe("sendReply", () => {
  it("pastes the text, lets claude take it in, then presses Enter", async () => {
    const { t, calls } = tmux();
    expect(await sendReply(idle, "yes\nplease", t)).toEqual({ ok: true });
    expect(calls).toEqual(["paste yes\nplease", "wait", "keys Enter"]);
  });

  it.each(["running", "starting", "needs-input", "ended"] as const)("types nothing into a %s session", async (state) => {
    const { t, calls } = tmux();
    expect((await sendReply({ ...idle, state }, "yes", t)).ok).toBe(false);
    expect(calls).toEqual([]);
  });

  it("types nothing into a shell, over a draft, or once tmux is gone", async () => {
    for (const [session, over] of [
      [{ ...idle, kind: "shell" as const }, {}],
      [idle, { captureScreen: async () => screen("❯\u00a0half") }],
      [idle, { hasSession: async () => false }],
    ] as const) {
      const { t, calls } = tmux(over);
      expect((await sendReply(session, "yes", t)).ok).toBe(false);
      expect(calls).toEqual([]);
    }
  });

  it("is one prompt for a double tap, and takes the next reply after", async () => {
    const { t, calls } = tmux();
    const both = await Promise.all([sendReply(idle, "yes", t), sendReply(idle, "yes", t)]);
    expect(both.map((r) => r.ok)).toEqual([true, false]);
    expect(calls.filter((c) => c === "keys Enter")).toHaveLength(1);
    expect((await sendReply(idle, "again", t)).ok).toBe(true);
  });

  it("takes the next reply after one that failed", async () => {
    const { t } = tmux({ pasteText: vi.fn().mockRejectedValueOnce(new Error("tmux")).mockResolvedValue(undefined) });
    await expect(sendReply(idle, "yes", t)).rejects.toThrow("tmux");
    expect((await sendReply(idle, "yes", t)).ok).toBe(true);
  });
});
