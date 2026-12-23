import { useState } from "react";
import type { BoardFilters } from "@/lib/filters";
import { foldsUnder, isFolded, keepFolds, readFolds, toggleFold } from "@/lib/homeFolds";

/** Reading `localStorage` itself throws where storage is blocked. */
function store(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

/**
 * Home's folded projects. Read in the state's initialiser, so the first render is the final layout
 * and nothing closes under the reader.
 */
export function useFolds(filters: BoardFilters): {
  folded(project: string | null): boolean;
  toggle(project: string | null): void;
} {
  const [held, setFolds] = useState(() => readFolds(store()));
  const folds = foldsUnder(held, filters);
  if (folds !== held) setFolds(folds);
  return {
    folded: (project) => isFolded(folds, filters, project),
    toggle: (project) => {
      const next = toggleFold(folds, filters, project);
      setFolds(next);
      keepFolds(next, store());
    },
  };
}
