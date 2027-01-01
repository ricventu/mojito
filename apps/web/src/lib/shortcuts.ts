/**
 * The app's single-key shortcuts and Cmd-K, decided from the key event alone (the hook adds the
 * page's own state: an open dialog or menu owns the keyboard). `/` is the board's search's own.
 */
export type Shortcut = "palette" | "new-ticket" | "new-session" | "next-card" | "previous-card" | "help";

/** Every key the app answers, for the `?` list: the one place a shortcut is documented for the human. */
export const SHORTCUT_LIST: readonly { keys: string[]; label: string }[] = [
  { keys: ["⌘", "K"], label: "Go to a session, ticket, page or project" },
  { keys: ["N"], label: "New ticket" },
  { keys: ["S"], label: "New session" },
  { keys: ["J"], label: "Next session or ticket" },
  { keys: ["K"], label: "Previous session or ticket" },
  { keys: ["Enter"], label: "Open the focused one" },
  { keys: ["R"], label: "Reply to the focused session" },
  { keys: ["/"], label: "Search the tickets" },
  { keys: ["⌘", "Enter"], label: "Launch the open ticket" },
  { keys: ["Esc"], label: "Close a sheet, leave a reply or the search" },
  { keys: ["?"], label: "This list" },
];

export interface KeyLike {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  /** Typing into it: a field, a text area (xterm's too), something contenteditable. */
  editable: boolean;
}

const SINGLE: Record<string, Shortcut> = { n: "new-ticket", s: "new-session", j: "next-card", k: "previous-card", "?": "help" };

export function shortcutFor(e: KeyLike): Shortcut | null {
  const k = e.key.toLowerCase();
  // Cmd-K anywhere, the terminal included; Ctrl-K only outside what is being typed into, where it
  // is readline's kill-line (claude's prompt, a shell).
  if (k === "k" && !e.altKey && (e.metaKey || (e.ctrlKey && !e.editable))) return "palette";
  if (e.editable || e.metaKey || e.ctrlKey || e.altKey) return null;
  return SINGLE[e.key] ?? null;
}
