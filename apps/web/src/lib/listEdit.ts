/*
 * What the settings' ordered lists share (favourites, quick prompts). An edit that changes nothing
 * answers the list itself: `useSettingsList` then writes nothing.
 */

/** Swaps the entry with its neighbour; at either end, or out of range, nothing moves. */
export function moveItem<T>(list: T[], index: number, delta: -1 | 1): T[] {
  const to = index + delta;
  if (index < 0 || index >= list.length || to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}

export function removeItem<T>(list: T[], index: number): T[] {
  return index < 0 || index >= list.length ? list : list.filter((_, i) => i !== index);
}

/**
 * The list to show and to compute the next write from: the newest queued write (its PUT may
 * not have landed yet), else the cached settings. A refetch landing mid-queue therefore
 * never shows an older list or becomes the base of the next write. `undefined` while
 * settings have never loaded: a write then would replace the server's list with a guess.
 */
export function currentList<T>(cached: T[] | undefined, queued: T[][]): T[] | undefined {
  return queued.length > 0 ? queued[queued.length - 1] : cached;
}
