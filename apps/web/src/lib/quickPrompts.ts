import { QUICK_PROMPT_MAX } from "@mojito/shared";

/** Why `text` cannot join the list, or take the place of entry `except`; `null` when it can. */
export function quickPromptRefusal(list: string[], text: string, except = -1): string | null {
  const trimmed = text.trim();
  if (trimmed === "") return "Text required";
  if (trimmed.length > QUICK_PROMPT_MAX) return `At most ${QUICK_PROMPT_MAX} characters`;
  if (list.some((p, i) => i !== except && p === trimmed)) return "This quick prompt already exists";
  return null;
}

/** Adds at the end; callers check `quickPromptRefusal` first, a refused text changes nothing. */
export function addQuickPrompt(list: string[], text: string): string[] {
  return quickPromptRefusal(list, text) === null ? [...list, text.trim()] : list;
}

/** Replaces entry `index`; a refused or unchanged text, or an index out of range, changes nothing. */
export function editQuickPrompt(list: string[], index: number, text: string): string[] {
  const trimmed = text.trim();
  if (list[index] === undefined || list[index] === trimmed || quickPromptRefusal(list, trimmed, index) !== null) return list;
  return list.map((p, i) => (i === index ? trimmed : p));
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
