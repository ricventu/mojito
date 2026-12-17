/*
 * Quick prompts (RIC-660): pieces of prompt, slash commands included, that the human inserts into an
 * open claude session. Not commands (`commands.ts`), which start a new one. A prompt is its text
 * alone. Without zod, as the web's Home chunk needs: the write schema is `QuickPromptsBody` (api.ts).
 */

export const QUICK_PROMPT_MAX = 4000;
export const QUICK_PROMPTS_MAX = 100;

/**
 * The stored list, read leniently: each entry that is no longer valid, or repeats an earlier one, is
 * dropped alone. Served empty for one bad entry, the next write would wipe the human's others.
 * `warn` is called at most once per read, with every problem found.
 */
export function readQuickPrompts(raw: unknown, warn?: (problem: string) => void): string[] {
  if (!Array.isArray(raw)) {
    warn?.("not a list");
    return [];
  }
  const out: string[] = [];
  const problems: string[] = [];
  for (const [i, entry] of (raw as unknown[]).entries()) {
    const text = typeof entry === "string" ? entry.trim() : "";
    if (text === "" || text.length > QUICK_PROMPT_MAX || text.includes("\0")) problems.push(`item ${i} dropped (not a valid text)`);
    else if (out.includes(text)) problems.push(`item ${i} dropped (repeated)`);
    else if (out.length >= QUICK_PROMPTS_MAX) problems.push(`item ${i} dropped (over ${QUICK_PROMPTS_MAX})`);
    else out.push(text);
  }
  if (problems.length > 0) warn?.(problems.join("; "));
  return out;
}
