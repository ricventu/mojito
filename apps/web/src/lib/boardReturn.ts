/** sessionStorage key of the board's last search: per browser tab, so two tabs keep two filter sets. */
export const BOARD_SEARCH_KEY = "mojito-board-search";

function defaultStore(): Storage | null {
  return typeof sessionStorage !== "undefined" ? sessionStorage : null;
}

/**
 * Remember the board's search so the terminal's Board link can return to it.
 * Best effort: a store that throws (Safari private mode) or no store means nothing is kept.
 */
export function rememberBoardSearch(search: string, store: Storage | null = defaultStore()): void {
  try {
    store?.setItem(BOARD_SEARCH_KEY, search);
  } catch {
    // Nothing remembered: the Board link falls back to "/".
  }
  for (const listener of listeners) listener();
}

const listeners = new Set<() => void>();

/** The remembered search, "" when there is none: what the work list is narrowed by beside a terminal. */
export function boardSearch(store: Storage | null = defaultStore()): string {
  try {
    return store?.getItem(BOARD_SEARCH_KEY) ?? "";
  } catch {
    return "";
  }
}

export function subscribeBoardSearch(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Where the Board link goes: `/?<search>` when a search is remembered, else `/`. */
export function boardHref(store: Storage | null = defaultStore()): string {
  const search = boardSearch(store);
  return search ? `/?${search}` : "/";
}
