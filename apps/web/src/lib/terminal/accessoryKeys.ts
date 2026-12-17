/**
 * The touch bar's slots, left to right, in the human's order of use (RIC-644, reordered
 * 2026-12-12; quick prompts second since RIC-660): the composer, the quick prompts, →, Tab, Esc, ^C, ⇧⏎, ⏎, ↑, ↓, then the rest past the swipe (a
 * phone shows about ten).
 * Fixed on purpose: an order learned from taps would move keys under the thumb.
 *
 * Keys are names, not icons — no lucide glyph spells "Esc". The bytes are what xterm would send
 * for the same key; `⇧⏎` is LF, which claude's TUI reads as "newline" where a bare CR submits.
 */
export type AccessorySlot =
  | { kind: "compose" }
  | { kind: "prompts" }
  | { kind: "copy" }
  | { kind: "attach" }
  | { kind: "key"; label: string; bytes: string };

const key = (label: string, bytes: string): AccessorySlot => ({ kind: "key", label, bytes });

export const ACCESSORY_SLOTS: readonly AccessorySlot[] = [
  { kind: "compose" },
  { kind: "prompts" },
  key("→", "\x1b[C"),
  key("Tab", "\t"),
  key("Esc", "\x1b"),
  key("^C", "\x03"),
  key("⇧⏎", "\n"),
  key("⏎", "\r"),
  key("↑", "\x1b[A"),
  key("↓", "\x1b[B"),
  key("←", "\x1b[D"),
  { kind: "copy" },
  key("⇧Tab", "\x1b[Z"),
  { kind: "attach" },
];
