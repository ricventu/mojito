import type { QuickPrompt, QuickPromptDraft } from "@mojito/shared";
import { byProjectName } from "@/lib/board";
import type { ClaudeInput } from "@/lib/terminal/claudeInput";

/**
 * Settings' groups: "All projects" (null) first, then each project by name; the list's order inside.
 * `here` is false for a project this node does not map: a peer's, whose prompts arrive all the same.
 */
export function quickPromptGroups(items: QuickPrompt[], mapped: string[]): { project: string | null; here: boolean; prompts: QuickPrompt[] }[] {
  const byProject = new Map<string | null, QuickPrompt[]>();
  for (const p of items) byProject.set(p.project, [...(byProject.get(p.project) ?? []), p]);
  const projects = [...byProject.keys()].filter((p): p is string => p !== null).sort(byProjectName);
  const order = byProject.has(null) ? [null, ...projects] : projects;
  return order.map((project) => ({ project, here: project === null || mapped.includes(project), prompts: byProject.get(project)! }));
}

/**
 * What a form saves: the fields changed since it `opened`, over the prompt as it is `held` now. The
 * whole draft sent as it stands, a Skip on changed in a form left open would put the old text back
 * over a newer one, on every node.
 */
export function rebaseDraft(draft: QuickPromptDraft, opened: QuickPromptDraft, held: QuickPromptDraft | undefined): QuickPromptDraft {
  if (!held) return draft;
  const sameSkips = draft.excluded.length === opened.excluded.length && draft.excluded.every((name) => opened.excluded.includes(name));
  return {
    text: draft.text === opened.text ? held.text : draft.text,
    project: draft.project === opened.project ? held.project : draft.project,
    excluded: sameSkips ? held.excluded : draft.excluded,
  };
}

/** A new prompt's text to start from, and what of it could not be read (`ClaudeInput`). */
export type Prefill = ClaudeInput;

/** What Add starts from: the composer's draft, else what is typed in claude's input box, else nothing. */
export function quickPromptPrefill(draft: string | null, input: ClaudeInput | null): Prefill {
  const written = draft?.trim() ?? "";
  if (written !== "") return { text: written, missing: null };
  return input ?? { text: "", missing: null };
}

/**
 * `text` in place of a draft's selection, parted by a space from a word on either side, and followed
 * by one at the end, so the next piece chains. The caret lands after that space (before a line break).
 */
export function insertIntoDraft(draft: string, start: number, end: number, text: string): { draft: string; caret: number } {
  const before = draft.slice(0, start);
  const after = draft.slice(end);
  const inserted = (before === "" || /\s$/.test(before) ? "" : " ") + text;
  const spaced = /^\s/.test(after) ? after : ` ${after}`;
  return { draft: before + inserted + spaced, caret: before.length + inserted.length + (spaced[0] === "\n" ? 0 : 1) };
}
