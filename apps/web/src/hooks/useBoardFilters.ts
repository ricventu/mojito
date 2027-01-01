import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { useMatch, useSearchParams } from "react-router";
import { boardSearch, rememberBoardSearch, subscribeBoardSearch } from "@/lib/boardReturn";
import { filterSearch, parseFilters, type BoardFilters } from "@/lib/filters";

/**
 * The work list's filters. On Home the url is the state, and every write replaces the history entry, so
 * Back leaves Home instead of undoing one chip at a time. Beside a terminal or a ticket, whose url is its
 * own, it is the search Home had last, kept for this tab, which is also where Home's link returns.
 */
export function useBoardFilters(): [BoardFilters, (next: BoardFilters) => void] {
  const home = useMatch("/") !== null;
  const [params, setParams] = useSearchParams();
  const kept = useSyncExternalStore(subscribeBoardSearch, boardSearch);
  const asked = home ? params.toString() : kept;
  const filters = useMemo(() => parseFilters(new URLSearchParams(asked)), [asked]);
  const search = filterSearch(filters);

  useEffect(() => {
    if (home) rememberBoardSearch(search);
  }, [home, search]);

  const setFilters = useCallback(
    (next: BoardFilters) => {
      if (home) setParams(new URLSearchParams(filterSearch(next)), { replace: true });
      else rememberBoardSearch(filterSearch(next));
    },
    [home, setParams],
  );
  return [filters, setFilters];
}
