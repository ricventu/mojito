import { TOUCH_KEY_IDS, type TouchKeyId, type TouchKeys } from "@mojito/shared";

/**
 * The touch bar's slots in their shipped order: the composer, the quick prompts, →, Tab, Esc, ^C, ⇧⏎,
 * ⏎, ↑, ↓, then the rest past the swipe (a phone shows about ten). The human puts them in their own
 * order in Settings → Touch keys (RIC-659), synced between nodes; `ACCESSORY_SLOTS` is the default.
 * Never learned from taps: an order that moved by itself would move keys under the thumb.
 *
 * Keys are names, not icons — no lucide glyph spells "Esc". The bytes are what xterm would send
 * for the same key; `⇧⏎` is LF, which claude's TUI reads as "newline" where a bare CR submits.
 */
export type AccessorySlot =
  | { id: TouchKeyId; kind: "compose" }
  | { id: TouchKeyId; kind: "prompts" }
  | { id: TouchKeyId; kind: "copy" }
  | { id: TouchKeyId; kind: "attach" }
  | { id: TouchKeyId; kind: "key"; label: string; bytes: string };

const key = (id: TouchKeyId, label: string, bytes: string): AccessorySlot => ({ id, kind: "key", label, bytes });

export const ACCESSORY_SLOTS: readonly AccessorySlot[] = [
  { id: "compose", kind: "compose" },
  { id: "prompts", kind: "prompts" },
  key("right", "→", "\x1b[C"),
  key("tab", "Tab", "\t"),
  key("esc", "Esc", "\x1b"),
  key("ctrl-c", "^C", "\x03"),
  key("shift-enter", "⇧⏎", "\n"),
  key("enter", "⏎", "\r"),
  key("up", "↑", "\x1b[A"),
  key("down", "↓", "\x1b[B"),
  key("left", "←", "\x1b[D"),
  { id: "copy", kind: "copy" },
  key("shift-tab", "⇧Tab", "\x1b[Z"),
  { id: "attach", kind: "attach" },
];

/**
 * The order to draw: the newest queued write's, else the stored one, else the shipped one — but none
 * until the settings have answered, since a bar drawn in the shipped order and then reordered can put
 * ^C where the thumb expects ⏎. Settings that cannot be read fall back to the shipped order.
 */
export function orderInForce(s: { queued: readonly TouchKeyId[][]; loaded: boolean; failed: boolean; stored: TouchKeys | null }): readonly TouchKeyId[] | null {
  if (s.queued.length > 0) return s.queued[s.queued.length - 1];
  if (s.loaded) return s.stored?.order ?? TOUCH_KEY_IDS;
  return s.failed ? TOUCH_KEY_IDS : null;
}

/** The slots in a stored order, which `readTouchKeys` always answers complete. */
export function slotsInOrder(order: readonly TouchKeyId[]): AccessorySlot[] {
  return order.flatMap((id) => ACCESSORY_SLOTS.filter((s) => s.id === id));
}

/** What a slot is called, for a label and the Settings card's hint. */
export function slotName(slot: AccessorySlot): string {
  switch (slot.kind) {
    case "compose":
      return "Compose";
    case "prompts":
      return "Quick prompts";
    case "copy":
      return "Copy text";
    case "attach":
      return "Attach file";
    case "key":
      return slot.label;
  }
}

/** The key at `from` taken to `to`, the others closing up; no move answers `order` itself. */
export function moveKey(order: readonly TouchKeyId[], from: number, to: number): TouchKeyId[] {
  const inRange = (i: number) => i >= 0 && i < order.length;
  if (from === to || !inRange(from) || !inRange(to)) return order as TouchKeyId[];
  const next = order.filter((_, i) => i !== from);
  next.splice(to, 0, order[from]);
  return next;
}
