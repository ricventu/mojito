// Which projects are folded on Home. The human's choice is kept in this browser; a filter, or a
// project shown alone, holds every block open without touching it, so that no match hides in a fold.
import { canonicalSearch, narrowsTickets, type BoardFilters } from "@/lib/filters";

/** localStorage: a JSON array of the folded projects' names, "" for General. */
export const FOLDED_KEY = "mojito-home-folded";

export interface Folds {
  kept: ReadonlySet<string>;
  /** Folded while the filters hold every block open: it lasts as long as that search. */
  passing: { search: string; folded: ReadonlySet<string> };
}

const NONE: ReadonlySet<string> = new Set();

const keyOf = (project: string | null): string => project ?? "";

function flipped(set: ReadonlySet<string>, key: string): ReadonlySet<string> {
  const next = new Set(set);
  if (!next.delete(key)) next.add(key);
  return next;
}

/** Nothing folded when there is no store, it throws (Safari private mode) or it holds anything else. */
export function readFolds(store: Storage | null): Folds {
  let kept = NONE;
  try {
    const value: unknown = JSON.parse(store?.getItem(FOLDED_KEY) ?? "[]");
    if (Array.isArray(value)) kept = new Set(value.filter((v): v is string => typeof v === "string"));
  } catch {
    // Everything open.
  }
  return { kept, passing: { search: "", folded: NONE } };
}

/** Best effort: not stored, the choice lasts until the page goes away. */
export function keepFolds(folds: Folds, store: Storage | null): void {
  try {
    store?.setItem(FOLDED_KEY, JSON.stringify([...folds.kept].sort()));
  } catch {
    // Not remembered.
  }
}

const holdsOpen = (f: BoardFilters): boolean => narrowsTickets(f) || f.projects.length === 1;

function passingNow(folds: Folds, filters: BoardFilters): ReadonlySet<string> {
  return folds.passing.search === canonicalSearch(filters) ? folds.passing.folded : NONE;
}

/** The folds once the filters are these: one made under a search goes when it is left, so typing it again hides no match. */
export function foldsUnder(folds: Folds, filters: BoardFilters): Folds {
  const { search, folded } = folds.passing;
  if (folded.size === 0 || search === canonicalSearch(filters)) return folds;
  return { ...folds, passing: { search: "", folded: NONE } };
}

export function isFolded(folds: Folds, filters: BoardFilters, project: string | null): boolean {
  return (holdsOpen(filters) ? passingNow(folds, filters) : folds.kept).has(keyOf(project));
}

export function toggleFold(folds: Folds, filters: BoardFilters, project: string | null): Folds {
  const key = keyOf(project);
  if (!holdsOpen(filters)) return { ...folds, kept: flipped(folds.kept, key) };
  return { ...folds, passing: { search: canonicalSearch(filters), folded: flipped(passingNow(folds, filters), key) } };
}
