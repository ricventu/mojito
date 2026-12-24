import { canonicalExcluded } from "./commands";

/*
 * Quick prompts (RIC-660, RIC-671): pieces of prompt, slash commands included, that the human inserts
 * into an open claude session. Not commands (`commands.ts`), which start a new one. A prompt is its
 * text, for every project or for one, and follows the human to every node: the peer links merge the
 * lists (`mergeQuickPrompts`), the latest edit of each prompt winning. Every function here that
 * changes nothing answers the object it was given, so a caller skips the write by `===`.
 *
 * Without zod, as the web's Home chunk needs: the request bodies are in `quickPromptSchemas.ts`.
 */

export const QUICK_PROMPT_MAX = 4000;
/** Checked when one is added by hand only: a sync never drops a prompt for it. */
export const QUICK_PROMPTS_MAX = 100;

export interface QuickPrompt {
  id: string;
  text: string;
  /** Null: every project but `excluded`. A project this node does not map is kept: a peer has it. */
  project: string | null;
  /** Each node's own, as the order is: it names that node's projects. */
  excluded: string[];
  /** Of the text or the project, stamped by the server that took the edit. */
  editedAt: string;
}

/** A delete is remembered, or a node that was offline would bring the prompt back. */
export interface QuickPromptGone {
  id: string;
  deletedAt: string;
}

/** `items` in this node's order, twins included; `gone` the deletes, kept for good. */
export interface QuickPromptsState {
  items: QuickPrompt[];
  gone: QuickPromptGone[];
}

export type QuickPromptsAnswer = QuickPromptsState;
export type QuickPromptDraft = Pick<QuickPrompt, "text" | "project" | "excluded">;

/** The date of a prompt stored before they had one: any real edit or delete wins over it. */
export const OLDEST_EDIT = "1970-01-01T00:00:00.000Z";

const PROMPT_ID = /^qp-[0-9a-f]{16}$/;
export const isQuickPromptId = (id: string): boolean => PROMPT_ID.test(id);

const isStorableText = (text: string): boolean => text !== "" && text.length <= QUICK_PROMPT_MAX && !text.includes("\0");
const excludedOf = (project: string | null, excluded: readonly string[]): string[] => (project === null ? canonicalExcluded(excluded) : []);
const sameNames = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((name, i) => name === b[i]);

/** FNV-1a, 32 bits, as 8 hex digits. */
function fnv(text: string, seed: number): string {
  let h = seed;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, "0");
}

/**
 * RIC-660's stored list, texts alone, as general prompts. Here only the id comes from the text, so
 * the same text on two nodes is one prompt once they meet. A new prompt's id is random: made from its
 * text, one added again after the first was edited would have overwritten it.
 */
export function quickPromptsFromTexts(raw: unknown): QuickPromptsState {
  const texts = new Set<string>();
  for (const entry of Array.isArray(raw) ? (raw as unknown[]) : []) {
    const text = typeof entry === "string" ? entry.trim() : "";
    if (isStorableText(text)) texts.add(text);
  }
  const items = [...texts].map((text) => ({
    id: `qp-${fnv(text, 0x811c9dc5)}${fnv(text, 0x01234567)}`,
    text,
    project: null,
    excluded: [],
    editedAt: OLDEST_EDIT,
  }));
  return { items, gone: [] };
}

/** What a node knows of one id: the prompt, or its delete. */
type Known = QuickPrompt | QuickPromptGone;
const dateOf = (known: Known): number => Date.parse("deletedAt" in known ? known.deletedAt : known.editedAt);
const content = (prompt: QuickPrompt): string => JSON.stringify([prompt.text, prompt.project]);

/**
 * Whether `theirs` replaces `mine`: the later one; on equal dates a delete, then the greater content,
 * so two nodes always settle on the same one, and never answer each other once they agree.
 */
function wins(theirs: Known, mine: Known): boolean {
  const [a, b] = [dateOf(theirs), dateOf(mine)];
  if (a !== b) return a > b;
  if ("deletedAt" in mine) return false;
  return "deletedAt" in theirs || content(theirs) > content(mine);
}

const DATE = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const isDate = (value: unknown): value is string => typeof value === "string" && DATE.test(value) && !Number.isNaN(Date.parse(value));

function readItem(raw: unknown): QuickPrompt | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { id, text, project, excluded, editedAt } = raw as Record<string, unknown>;
  if (typeof id !== "string" || !isQuickPromptId(id) || typeof text !== "string" || !isDate(editedAt)) return null;
  if (project !== null && (typeof project !== "string" || project === "")) return null;
  const trimmed = text.trim();
  if (!isStorableText(trimmed)) return null;
  const names = Array.isArray(excluded) ? (excluded as unknown[]).filter((n): n is string => typeof n === "string" && n !== "") : [];
  return { id, text: trimmed, project, excluded: excludedOf(project, names), editedAt };
}

function readGone(raw: unknown): QuickPromptGone | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { id, deletedAt } = raw as Record<string, unknown>;
  return typeof id === "string" && isQuickPromptId(id) && isDate(deletedAt) ? { id, deletedAt } : null;
}

/**
 * The stored state, or a peer's, read leniently: each entry that is not valid is dropped alone, and of
 * an id met twice the newer record is kept. Served empty for one bad entry, the next write would wipe
 * the human's others. `warn` is called at most once per read, with every problem found.
 */
export function readQuickPromptsState(raw: unknown, warn?: (problem: string) => void): QuickPromptsState {
  const value = typeof raw === "object" && raw !== null ? (raw as { items?: unknown; gone?: unknown }) : {};
  if (!Array.isArray(value.items) || !Array.isArray(value.gone)) {
    warn?.("no items or gone list");
    if (!Array.isArray(value.items)) return { items: [], gone: [] };
  }
  const problems: string[] = [];
  const known = new Map<string, Known>();
  const keep = (label: string, entry: Known | null) => {
    if (!entry) return void problems.push(`${label} dropped (not valid)`);
    const other = known.get(entry.id);
    if (other) problems.push(`${label}: repeated id ${entry.id}`);
    if (!other || wins(entry, other)) known.set(entry.id, entry);
  };
  for (const [i, entry] of (value.items as unknown[]).entries()) keep(`item ${i}`, readItem(entry));
  for (const [i, entry] of (Array.isArray(value.gone) ? (value.gone as unknown[]) : []).entries()) keep(`delete ${i}`, readGone(entry));
  if (problems.length > 0) warn?.(problems.join("; "));
  return split([...known.values()]);
}

function split(known: Known[]): QuickPromptsState {
  const state: QuickPromptsState = { items: [], gone: [] };
  for (const entry of known) {
    if ("deletedAt" in entry) state.gone.push(entry);
    else state.items.push(entry);
  }
  return state;
}

/**
 * The prompts to show. Two nodes that add the same text for the same project while apart make twins:
 * both are kept (dropping one could undo the other node's edit of it) and only the later edited is
 * listed, the same one on every node.
 */
export function listedQuickPrompts(items: QuickPrompt[]): QuickPrompt[] {
  const listed = new Map<string, QuickPrompt>();
  for (const item of items) {
    const twin = listed.get(content(item));
    const later = !twin || dateOf(item) > dateOf(twin) || (dateOf(item) === dateOf(twin) && item.id > twin.id);
    if (later) listed.set(content(item), item);
  }
  return items.filter((item) => listed.get(content(item)) === item);
}

/** What a session of `project` offers (null: General). A text in both groups is the project's. */
export function quickPromptsFor(items: QuickPrompt[], project: string | null): { own: QuickPrompt[]; general: QuickPrompt[] } {
  const listed = listedQuickPrompts(items);
  const own = project === null ? [] : listed.filter((i) => i.project === project);
  const texts = new Set(own.map((i) => i.text));
  const general = listed.filter((i) => i.project === null && !texts.has(i.text) && (project === null || !i.excluded.includes(project)));
  return { own, general };
}

/**
 * Why a draft cannot be saved, or null. The same text is a repeat for the same project, or when either
 * is general; whatever it skips, since each node skips its own. `except`: the prompt being edited; its
 * twins are not held against it either.
 */
export function quickPromptRefusal(items: QuickPrompt[], draft: QuickPromptDraft, except?: string): string | null {
  const text = draft.text.trim();
  if (text === "") return "Text required";
  if (text.length > QUICK_PROMPT_MAX) return `At most ${QUICK_PROMPT_MAX} characters`;
  const edited = items.find((i) => i.id === except);
  // A rename, or a peer, can leave a pair that would be refused: its Skip on must stay editable.
  if (edited && edited.text === text && edited.project === draft.project) return null;
  const repeated = items.some(
    (i) =>
      i.text === text &&
      (i.project === draft.project || i.project === null || draft.project === null) &&
      !(edited && content(i) === content(edited)),
  );
  return repeated ? "This quick prompt already exists" : null;
}

/** The date of an edit made now: always after the version held, whose clock (a peer's) may run ahead. */
function stamp(held: Known | undefined, now: string): string {
  return held && dateOf(held) >= Date.parse(now) ? new Date(dateOf(held) + 1).toISOString() : now;
}

const remove = (state: QuickPromptsState, prompts: QuickPrompt[], now: string): QuickPromptsState => ({
  items: state.items.filter((i) => !prompts.includes(i)),
  gone: [...state.gone, ...prompts.map((i) => ({ id: i.id, deletedAt: stamp(i, now) }))],
});

export function addQuickPrompt(s: QuickPromptsState, draft: QuickPromptDraft, id: string, now: string): QuickPromptsState {
  const { text, project, excluded } = draft;
  return { ...s, items: [...s.items, { id, text: text.trim(), project, excluded: excludedOf(project, excluded), editedAt: now }] };
}

export function editQuickPrompt(s: QuickPromptsState, id: string, draft: QuickPromptDraft, now: string): QuickPromptsState {
  const held = s.items.find((i) => i.id === id);
  if (!held) return s;
  const next: QuickPrompt = { ...held, text: draft.text.trim(), project: draft.project, excluded: excludedOf(draft.project, draft.excluded) };
  if (content(next) === content(held)) {
    // Skip on alone is this node's own: no edit, so no date and no word to the others.
    return sameNames(next.excluded, held.excluded) ? s : { ...s, items: s.items.map((i) => (i === held ? next : i)) };
  }
  // Its twins go with the version the human changed, or the old text would come back in its place.
  const twins = s.items.filter((i) => i !== held && content(i) === content(held));
  const rest = remove(s, twins, now);
  return { ...rest, items: rest.items.map((i) => (i === held ? { ...next, editedAt: stamp(held, now) } : i)) };
}

export function removeQuickPrompt(s: QuickPromptsState, id: string, now: string): QuickPromptsState {
  const held = s.items.find((i) => i.id === id);
  return held ? remove(s, s.items.filter((i) => content(i) === content(held)), now) : s;
}

/** One step within its group, as listed: past the neighbour of the same project. */
export function moveQuickPrompt(s: QuickPromptsState, id: string, delta: -1 | 1): QuickPromptsState {
  const held = s.items.find((i) => i.id === id);
  if (!held) return s;
  const group = listedQuickPrompts(s.items).filter((i) => i.project === held.project);
  const at = group.indexOf(held);
  const other = at === -1 ? undefined : group[at + delta];
  if (!other) return s;
  return { ...s, items: s.items.map((i) => (i === held ? other : i === other ? held : i)) };
}

/** Its prompts go along, a dated edit that reaches the other nodes; in Skip on it is this node's. */
export function renameQuickPromptsProject(s: QuickPromptsState, from: string, to: string, now: string): QuickPromptsState {
  if (from === to || !s.items.some((i) => i.project === from || i.excluded.includes(from))) return s;
  const items = s.items.map((i) => {
    if (i.project === from) return { ...i, project: to, editedAt: stamp(i, now) };
    return i.excluded.includes(from) ? { ...i, excluded: canonicalExcluded(i.excluded.map((n) => (n === from ? to : n))) } : i;
  });
  return { ...s, items };
}

/**
 * A project gone from this node. Its own prompts stay, unlike its commands: a delete would reach the
 * nodes that still have the project.
 */
export function unskipProject(s: QuickPromptsState, project: string): QuickPromptsState {
  if (!s.items.some((i) => i.excluded.includes(project))) return s;
  return { ...s, items: s.items.map((i) => (i.excluded.includes(project) ? { ...i, excluded: i.excluded.filter((n) => n !== project) } : i)) };
}

/**
 * A peer's state taken into this node's, prompt by prompt (`wins`). Safe to repeat, and the same
 * prompts result whichever node merges. This node keeps its order, a new prompt going last, and its
 * Skip on; a new one arrives with the sender's, limited to `mapped`, this node's projects.
 */
export function mergeQuickPrompts(mine: QuickPromptsState, theirs: QuickPromptsState, mapped: string[]): QuickPromptsState {
  const known = new Map<string, Known>([...mine.items, ...mine.gone].map((k) => [k.id, k]));
  let changed = false;
  for (const their of [...theirs.items, ...theirs.gone]) {
    const held = known.get(their.id);
    if (held && !wins(their, held)) continue;
    changed = true;
    if ("deletedAt" in their) {
      known.set(their.id, their);
      continue;
    }
    if (held && "deletedAt" in held) known.delete(their.id); // back again: last, as a new one
    const keepsSkips = held && !("deletedAt" in held) && held.project === null && their.project === null;
    known.set(their.id, { ...their, excluded: keepsSkips ? held.excluded : their.excluded.filter((n) => mapped.includes(n)) });
  }
  return changed ? split([...known.values()]) : mine;
}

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
