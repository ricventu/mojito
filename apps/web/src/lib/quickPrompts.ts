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
