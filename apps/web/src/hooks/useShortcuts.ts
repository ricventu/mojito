import { useEffect, useRef } from "react";
import { shortcutFor, type Shortcut } from "@/lib/shortcuts";

/** Typing into it: a field, a text area (xterm's included), something contenteditable. */
export function isEditable(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}

/**
 * Something else owns the keyboard: a modal sheet or dialog (its overlay is drawn only when modal —
 * the ticket inspector is not, and the board stays usable beside it), an open menu or select.
 */
export function keyboardTaken(): boolean {
  return document.querySelector('[data-slot="dialog-overlay"], [data-slot="sheet-overlay"], [role="menu"], [role="listbox"]') !== null;
}

/**
 * Focuses the next (or previous) visible card on the board (`data-card-focus`, its open control), from the focused one or from the top.
 * Both layouts are in the DOM and CSS hides one, so only cards with a box count.
 */
export function moveCardFocus(step: 1 | -1): boolean {
  const cards = [...document.querySelectorAll<HTMLElement>("[data-card-focus]")].filter((el) => el.getClientRects().length > 0);
  if (cards.length === 0) return false;
  const at = cards.indexOf(document.activeElement as HTMLElement);
  const next = at === -1 ? (step === 1 ? 0 : cards.length - 1) : Math.min(Math.max(at + step, 0), cards.length - 1);
  cards[next].focus();
  cards[next].scrollIntoView({ block: "nearest" });
  return true;
}

/**
 * The app's keys, on the document: Cmd-K anywhere (also Ctrl-K outside a field), the single keys
 * only outside fields and while nothing else owns the keyboard. A handler answers whether it acted;
 * a key nothing acted on keeps its default.
 */
export function useShortcuts(handlers: Record<Shortcut, () => boolean>): void {
  // The latest handlers, without re-adding the listener on every render.
  const current = useRef(handlers);
  current.current = handlers;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat) return;
      const shortcut = shortcutFor({ key: e.key, metaKey: e.metaKey, ctrlKey: e.ctrlKey, altKey: e.altKey, editable: isEditable(e.target) });
      if (shortcut === null) return;
      if (shortcut !== "palette" && keyboardTaken()) return;
      if (current.current[shortcut]()) e.preventDefault();
    };
    // Capture: xterm handles its keys on its own text area and may stop them there.
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, []);
}
