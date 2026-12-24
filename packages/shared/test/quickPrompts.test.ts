import { describe, expect, it, vi } from "vitest";
import {
  addQuickPrompt,
  editQuickPrompt,
  isQuickPromptId,
  listedQuickPrompts,
  mergeQuickPrompts,
  moveQuickPrompt,
  OLDEST_EDIT,
  QUICK_PROMPT_MAX,
  QUICK_PROMPTS_MAX,
  QuickPromptBody,
  QuickPromptMoveBody,
  quickPromptRefusal,
  QuickPromptsBody,
  quickPromptsFor,
  quickPromptsFromTexts,
  readQuickPrompts,
  readQuickPromptsState,
  removeQuickPrompt,
  renameQuickPromptsProject,
  unskipProject,
  type QuickPrompt,
  type QuickPromptGone,
  type QuickPromptsState,
} from "../src";

const T0 = "2026-12-01T00:00:00.000Z";
const T1 = "2026-12-02T00:00:00.000Z";
const T2 = "2026-12-03T00:00:00.000Z";
const T3 = "2026-12-04T00:00:00.000Z";
const p = (id: string, over: Partial<QuickPrompt> = {}): QuickPrompt => ({
  id: `qp-${id.padStart(16, "0")}`,
  text: `t${id}`,
  project: null,
  excluded: [],
  editedAt: T1,
  ...over,
});
const st = (items: QuickPrompt[], gone: QuickPromptGone[] = []): QuickPromptsState => ({ items, gone });

describe("quickPromptsFromTexts", () => {
  it("gives the same text the same id on every node, general and oldest", () => {
    const [a, b] = [quickPromptsFromTexts(["x", "y"]), quickPromptsFromTexts(["y"])];
    expect(a.items[1]).toEqual(b.items[0]);
    expect(isQuickPromptId(a.items[0].id)).toBe(true);
    expect(a.items[0].id).not.toBe(a.items[1].id);
    expect(a.items[0]).toMatchObject({ text: "x", project: null, excluded: [], editedAt: OLDEST_EDIT });
  });

  it("answers none for what is no list, and drops a bad or repeated text alone", () => {
    expect(quickPromptsFromTexts({}).items).toEqual([]);
    expect(quickPromptsFromTexts([" a ", 1, "a", "b"]).items.map((i) => i.text)).toEqual(["a", "b"]);
  });
});

describe("readQuickPromptsState", () => {
  it("gives back what was stored, in silence", () => {
    const warn = vi.fn();
    const stored = st([p("2", { excluded: ["Web"] }), p("1", { project: "Ios" })], [{ id: p("3").id, deletedAt: T0 }]);
    expect(readQuickPromptsState(JSON.parse(JSON.stringify(stored)), warn)).toEqual(stored);
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    ["a bad item", [p("1"), { ...p("2"), text: " " }], []],
    ["an item with a bad date", [p("1"), { ...p("2"), editedAt: "yesterday" }], []],
    ["an item with a bad id", [p("1"), { ...p("2"), id: "x" }], []],
    ["a bad delete", [p("1")], [{ id: p("2").id }]],
  ])("drops %s alone, with one warning", (_label, items, gone) => {
    const warn = vi.fn();
    expect(readQuickPromptsState({ items, gone }, warn)).toEqual(st([p("1")]));
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("keeps the newer record of an id met twice, live or gone, with one warning", () => {
    const warn = vi.fn();
    const twice = { items: [p("1"), p("1", { text: "new", editedAt: T2 }), p("2")], gone: [{ id: p("2").id, deletedAt: T2 }] };
    expect(readQuickPromptsState(twice, warn)).toEqual(st([p("1", { text: "new", editedAt: T2 })], [{ id: p("2").id, deletedAt: T2 }]));
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("answers none for what is no state, with a warning", () => {
    const warn = vi.fn();
    expect(readQuickPromptsState([], warn)).toEqual(st([]));
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe("mergeQuickPrompts", () => {
  it("joins two lists, a new one last, and is the same object when nothing changes", () => {
    const mine = st([p("1")]);
    const joined = mergeQuickPrompts(mine, st([p("2")]), []);
    expect(joined.items.map((i) => i.id)).toEqual([p("1").id, p("2").id]);
    expect(mergeQuickPrompts(joined, st([p("2")]), [])).toBe(joined);
  });

  it("takes the later edit in place, keeping this node's Skip on", () => {
    const mine = st([p("1", { excluded: ["Web"] }), p("2")]);
    const out = mergeQuickPrompts(mine, st([p("1", { text: "new", editedAt: T2 })]), ["Web"]);
    expect(out.items[0]).toMatchObject({ text: "new", excluded: ["Web"], editedAt: T2 });
  });

  it("limits an arriving prompt's Skip on to the projects mapped here, and keeps an unmapped project", () => {
    const out = mergeQuickPrompts(st([]), st([p("1", { excluded: ["Ios", "Web"] }), p("2", { project: "Ios" })]), ["Web"]);
    expect(out.items[0].excluded).toEqual(["Web"]);
    expect(out.items[1].project).toBe("Ios");
  });

  it("lets the later of a delete and an edit win, and a delete on a tie", () => {
    const gone = (deletedAt: string) => st([], [{ id: p("1").id, deletedAt }]);
    expect(mergeQuickPrompts(st([p("1")]), gone(T2), []).items).toEqual([]);
    expect(mergeQuickPrompts(st([p("1")]), gone(T1), []).items).toEqual([]);
    expect(mergeQuickPrompts(gone(T1), st([p("1", { editedAt: T2 })]), [])).toMatchObject({ items: [{ editedAt: T2 }], gone: [] });
    expect(mergeQuickPrompts(gone(T2), st([p("1")]), []).items).toEqual([]);
  });

  it("passes on a delete of a prompt this node never had", () => {
    const gone = [{ id: p("1").id, deletedAt: T2 }];
    expect(mergeQuickPrompts(st([]), st([], gone), [])).toEqual(st([], gone));
  });

  it("converges whichever way round, equal dates and twins included", () => {
    const a = st([p("1", { text: "a" }), p("2", { text: "same" })], [{ id: p("4").id, deletedAt: T2 }]);
    const b = st([p("1", { text: "b" }), p("3", { text: "same", editedAt: T2 }), p("4")]);
    const seen = (s: QuickPromptsState) => listedQuickPrompts(s.items).map((i) => [i.id, i.text]).sort();
    const [ab, ba] = [mergeQuickPrompts(a, b, []), mergeQuickPrompts(b, a, [])];
    expect(seen(ab)).toEqual(seen(ba));
    expect(seen(ab)).toEqual([[p("1").id, "b"], [p("3").id, "same"]]);
  });
});

describe("edits", () => {
  it("adds one last, in its canonical form", () => {
    const out = addQuickPrompt(st([p("1")]), { text: " a ", project: null, excluded: ["b", "a", "b"] }, p("2").id, T2);
    expect(out.items[1]).toEqual(p("2", { text: "a", excluded: ["a", "b"], editedAt: T2 }));
    const own = addQuickPrompt(st([]), { text: "a", project: "Web", excluded: ["b"] }, p("2").id, T2);
    expect(own.items[0]).toMatchObject({ project: "Web", excluded: [] });
  });

  it("dates an edit after the version held, even one from a clock ahead", () => {
    const out = editQuickPrompt(st([p("1", { editedAt: T3 })]), p("1").id, { text: "new", project: null, excluded: [] }, T1);
    expect(Date.parse(out.items[0].editedAt)).toBe(Date.parse(T3) + 1);
  });

  it("does not date a change of Skip on alone", () => {
    const out = editQuickPrompt(st([p("1")]), p("1").id, { text: "t1", project: null, excluded: ["Web"] }, T2);
    expect(out.items[0]).toMatchObject({ excluded: ["Web"], editedAt: T1 });
  });

  it("is the same object for a save that changes nothing, and for an unknown id", () => {
    const s = st([p("1")]);
    expect(editQuickPrompt(s, p("1").id, { text: "t1 ", project: null, excluded: [] }, T2)).toBe(s);
    expect(editQuickPrompt(s, p("9").id, { text: "x", project: null, excluded: [] }, T2)).toBe(s);
    expect(removeQuickPrompt(s, p("9").id, T2)).toBe(s);
  });

  it("deletes the twins with the listed one, on an edit and on a remove", () => {
    const twins = st([p("1", { text: "x" }), p("2", { text: "x", editedAt: T2 })]);
    expect(removeQuickPrompt(twins, p("2").id, T3)).toMatchObject({ items: [], gone: [{ deletedAt: T3 }, { deletedAt: T3 }] });
    const edited = editQuickPrompt(twins, p("2").id, { text: "y", project: null, excluded: [] }, T3);
    expect(edited.items.map((i) => i.text)).toEqual(["y"]);
    expect(edited.gone.map((g) => g.id)).toEqual([p("1").id]);
  });

  it("moves within the project's own group", () => {
    const s = st([p("1"), p("2", { project: "Web" }), p("3")]);
    expect(moveQuickPrompt(s, p("3").id, -1).items.map((i) => i.id)).toEqual([p("3").id, p("2").id, p("1").id]);
    expect(moveQuickPrompt(s, p("1").id, -1)).toBe(s);
    expect(moveQuickPrompt(s, p("3").id, 1)).toBe(s);
  });

  it("moves past an unlisted twin in one step", () => {
    const s = st([p("1"), p("2", { text: "t1", editedAt: T0 }), p("3")]);
    expect(listedQuickPrompts(moveQuickPrompt(s, p("3").id, -1).items).map((i) => i.id)).toEqual([p("3").id, p("1").id]);
  });

  it("renames a project as an edit, onto a text it already has too, and in Skip on without one", () => {
    const s = st([p("1", { text: "x", project: "Web" }), p("2", { text: "x", project: "Site" }), p("3", { excluded: ["Web"] })]);
    const out = renameQuickPromptsProject(s, "Web", "Site", T2);
    expect(out.items[0]).toMatchObject({ project: "Site", editedAt: T2 });
    expect(out.items[2]).toMatchObject({ excluded: ["Site"], editedAt: T1 });
    expect(listedQuickPrompts(out.items).filter((i) => i.project === "Site")).toHaveLength(1);
    expect(renameQuickPromptsProject(s, "Nowhere", "Site", T2)).toBe(s);
  });

  it("un-skips a removed project, keeping its own prompts", () => {
    const s = st([p("1", { excluded: ["Ios", "Web"] }), p("2", { project: "Web" })]);
    expect(unskipProject(s, "Web").items).toEqual([p("1", { excluded: ["Ios"] }), p("2", { project: "Web" })]);
    expect(unskipProject(s, "Nowhere")).toBe(s);
  });
});

describe("quickPromptRefusal", () => {
  const items = [p("1", { text: "x" }), p("2", { text: "y", project: "Web" })];
  const draft = (text: string, project: string | null) => ({ text, project, excluded: [] });

  it.each([
    ["x", "Web", true],
    ["y", null, true],
    ["y", "Web", true],
    ["y", "Ios", false],
    ["z", null, false],
  ])("%s for %s: refused %s", (text, project, refused) => {
    expect(quickPromptRefusal(items, draft(` ${text} `, project)) !== null).toBe(refused);
  });

  it("wants a text, within the limit", () => {
    expect(quickPromptRefusal([], draft(" \n", null))).toBe("Text required");
    expect(quickPromptRefusal([], draft("x".repeat(QUICK_PROMPT_MAX + 1), null))).toBe(`At most ${QUICK_PROMPT_MAX} characters`);
    expect(quickPromptRefusal(items, draft("x", null))).toBe("This quick prompt already exists");
  });

  it("does not hold a prompt against itself, nor an unchanged one against a pair a rename made", () => {
    expect(quickPromptRefusal(items, draft("x", null), items[0].id)).toBeNull();
    const pair = [p("1", { text: "x" }), p("2", { text: "x", project: "Web" })];
    expect(quickPromptRefusal(pair, draft("x", null), pair[0].id)).toBeNull();
  });

  it("does not hold a prompt against its own twin", () => {
    const twins = [p("1", { text: "x" }), p("2", { text: "x", editedAt: T2 })];
    expect(quickPromptRefusal(twins, draft("x", "Web"), twins[1].id)).toBeNull();
  });
});

describe("quickPromptsFor", () => {
  const items = [p("1", { excluded: ["Web"] }), p("2", { text: "x" }), p("3", { text: "x", project: "Web" }), p("4", { project: "Ios" })];

  it("gives a project its own and the general ones it does not skip, a text once", () => {
    expect(quickPromptsFor(items, "Web")).toEqual({ own: [items[2]], general: [] });
    expect(quickPromptsFor(items, "Ios")).toEqual({ own: [items[3]], general: [items[0], items[1]] });
  });

  it("gives General the general ones only", () => {
    expect(quickPromptsFor(items, null)).toEqual({ own: [], general: [items[0], items[1]] });
  });
});

describe("QuickPromptBody", () => {
  it("trims the text and canonicalises Skip on", () => {
    expect(QuickPromptBody.parse({ text: " a\nb ", project: null, excluded: ["b", "a", "b"] })).toEqual({ text: "a\nb", project: null, excluded: ["a", "b"] });
    expect(QuickPromptBody.parse({ text: "a", project: "Web", excluded: ["b"] })).toEqual({ text: "a", project: "Web", excluded: [] });
    expect(QuickPromptBody.parse({ text: "a", project: null })).toEqual({ text: "a", project: null, excluded: [] });
  });

  it.each([
    ["a blank text", { text: " ", project: null }],
    ["one over the limit", { text: "x".repeat(QUICK_PROMPT_MAX + 1), project: null }],
    ["a NUL", { text: "a\0b", project: null }],
    ["an empty project", { text: "a", project: "" }],
  ])("refuses %s", (_label, body) => {
    expect(QuickPromptBody.safeParse(body).success).toBe(false);
  });
});

describe("QuickPromptMoveBody", () => {
  it("takes one step either way", () => {
    expect([-1, 1, 0, 2].map((delta) => QuickPromptMoveBody.safeParse({ delta }).success)).toEqual([true, true, false, false]);
  });
});

describe("readQuickPrompts", () => {
  it("keeps the valid entries, trimmed, and drops the others alone, with one warning", () => {
    const warn = vi.fn();
    expect(readQuickPrompts([" a ", 1, "", "a", "x".repeat(QUICK_PROMPT_MAX + 1), "nul\0", "b"], warn)).toEqual(["a", "b"]);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("is silent on a clean list", () => {
    const warn = vi.fn();
    expect(readQuickPrompts(["/impeccable audit", "two\nlines"], warn)).toEqual(["/impeccable audit", "two\nlines"]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("answers none for what is no list, with a warning", () => {
    const warn = vi.fn();
    expect(readQuickPrompts({}, warn)).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("keeps no more than the limit", () => {
    expect(readQuickPrompts(Array.from({ length: QUICK_PROMPTS_MAX + 1 }, (_, i) => `p${i}`))).toHaveLength(QUICK_PROMPTS_MAX);
  });
});

describe("QuickPromptsBody", () => {
  it("accepts slash commands and several lines, trimming each", () => {
    expect(QuickPromptsBody.parse([" /impeccable audit ", "two\nlines"])).toEqual(["/impeccable audit", "two\nlines"]);
  });

  it.each([
    ["a blank one", [" \n"]],
    ["one over the limit", ["x".repeat(QUICK_PROMPT_MAX + 1)]],
    ["a NUL", ["a\0b"]],
    ["a repeat, once trimmed", ["a", " a"]],
    ["too many", Array.from({ length: QUICK_PROMPTS_MAX + 1 }, (_, i) => `p${i}`)],
  ])("refuses %s", (_label, list) => {
    expect(QuickPromptsBody.safeParse(list).success).toBe(false);
  });
});
