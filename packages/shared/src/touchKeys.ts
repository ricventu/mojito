/*
 * The touch key row's order (RIC-659): the human arranges it in Settings, and every node takes the
 * latest arrangement (`newerTouchKeys`, over the peer links). Without zod, as the web's Home chunk
 * needs: the write schema is `TouchKeysBody` (api.ts).
 */

/** Every slot of the row, in the shipped order. */
export const TOUCH_KEY_IDS = [
  "compose",
  "prompts",
  "right",
  "tab",
  "esc",
  "ctrl-c",
  "shift-enter",
  "enter",
  "up",
  "down",
  "left",
  "copy",
  "shift-tab",
  "attach",
] as const;

export type TouchKeyId = (typeof TOUCH_KEY_IDS)[number];

/** The human's order, and when it was last changed (stamped by the server that took the edit). */
export interface TouchKeys {
  order: TouchKeyId[];
  editedAt: string;
}

const isTouchKeyId = (id: unknown): id is TouchKeyId => (TOUCH_KEY_IDS as readonly unknown[]).includes(id);

/**
 * A stored order made whole: unknown ids (a newer node's) and repeats are dropped, and each key it
 * lacks (one a later version added) goes right after the nearest key that precedes it in the shipped
 * order, at the start when none does. The human's order of the rest is kept.
 */
export function completeOrder(ids: readonly unknown[]): TouchKeyId[] {
  const out: TouchKeyId[] = [];
  for (const id of ids) if (isTouchKeyId(id) && !out.includes(id)) out.push(id);
  TOUCH_KEY_IDS.forEach((id, i) => {
    if (out.includes(id)) return;
    let at = 0;
    for (let j = i - 1; j >= 0; j--) {
      const before = out.indexOf(TOUCH_KEY_IDS[j]);
      if (before !== -1) {
        at = before + 1;
        break;
      }
    }
    out.splice(at, 0, id);
  });
  return out;
}

/** The stored value, or null (never edited, or unreadable: the shipped order). */
export function readTouchKeys(raw: unknown): TouchKeys | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { order, editedAt } = raw as { order?: unknown; editedAt?: unknown };
  if (typeof editedAt !== "string" || !Array.isArray(order)) return null;
  return { order: completeOrder(order), editedAt };
}

/**
 * A peer's order when it is strictly newer than this node's, else null. Equal dates adopt nothing,
 * so two nodes that already agree never answer each other's announcement; a date that does not parse
 * never wins.
 */
export function newerTouchKeys(mine: TouchKeys | null, theirs: TouchKeys | null): TouchKeys | null {
  if (theirs === null) return null;
  const when = Date.parse(theirs.editedAt);
  if (Number.isNaN(when)) return null;
  return mine === null || when > Date.parse(mine.editedAt) ? theirs : null;
}

export const sameOrder = (a: readonly TouchKeyId[], b: readonly TouchKeyId[]): boolean =>
  a.length === b.length && a.every((id, i) => id === b[i]);
