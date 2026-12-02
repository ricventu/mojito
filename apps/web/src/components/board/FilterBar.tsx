import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ListFilter, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useFavorites } from "@/hooks/useFavorites";
import { activeFavorite } from "@/lib/favorites";
import { canonicalSearch, filterChips, filterCount, type BoardFilters } from "@/lib/filters";
import { cn } from "@/lib/utils";
import { FavoriteChips } from "./FavoriteChips";
import { FilterSheet } from "./FilterSheet";

interface Props {
  filters: BoardFilters;
  setFilters: (next: BoardFilters) => void;
}

/** Active-filter chips shown in the row before the rest is counted ("+2", opening the sheet). */
const CHIPS_SHOWN = 4;

/** A key typed into something editable is text, not a shortcut. */
function isEditable(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}

/**
 * The favourite chips, the search and the Filter button, laid inside the toolbar's row (`Toolbar`
 * moves them to a line of their own below `lg`). Search is the least used of them, so it never
 * takes the row: from `lg` a compact field that widens while focused, on a phone an icon that opens
 * the field in place of the chips (kept open while it holds a search). `/` focuses it.
 */
export function FilterBar({ filters, setFilters }: Props) {
  const [open, setOpen] = useState(false);
  const count = filterCount(filters);
  // What "Filter 3" means, from `lg`: a lit favourite already names it, so no chips then.
  const { favorites } = useFavorites();
  const chips = activeFavorite(favorites, canonicalSearch(filters)) === -1 ? filterChips(filters) : [];
  const input = useRef<HTMLInputElement>(null);

  // The input owns what is typed: the url follows through an asynchronous navigation, and an
  // input driven straight from it is reset under the caret mid-edit. The draft re-syncs only
  // when `q` changes to something this input did not write (a chip, Clear filters).
  const [draft, setDraft] = useState(filters.q);
  const written = useRef<string[]>([]);
  useEffect(() => {
    const at = written.current.indexOf(filters.q);
    if (at !== -1) written.current = written.current.slice(at + 1);
    else {
      written.current = [];
      setDraft(filters.q);
    }
  }, [filters.q]);
  const type = (q: string) => {
    setDraft(q);
    written.current.push(q);
    setFilters({ ...filters, q });
  };

  // Below `lg` the field shows only once asked for, or while it holds a search.
  const [searching, setSearching] = useState(false);
  const expanded = searching || draft !== "";
  // Synchronously, inside the tap: iOS raises its keyboard only for a focus within the gesture.
  const focusSearch = () => {
    flushSync(() => setSearching(true));
    input.current?.focus();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || isEditable(e.target)) return;
      // An open sheet or menu owns the keyboard.
      if (document.querySelector('[role="dialog"], [role="menu"]')) return;
      e.preventDefault();
      focusSearch();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <FavoriteChips filters={filters} setFilters={setFilters} className={cn("min-w-0 flex-1", expanded && "max-lg:hidden")} />
      {chips.length > 0 && (
        <ul aria-label="Active filters" className="hidden shrink-0 items-center gap-1 lg:flex">
          {chips.slice(0, CHIPS_SHOWN).map((chip) => (
            <li key={chip.key}>
              <button
                type="button"
                aria-label={`Remove the filter ${chip.label}`}
                title={`Remove ${chip.label}`}
                className="inline-flex h-7 max-w-40 items-center gap-1 rounded-full border px-2.5 text-xs font-medium outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
                onClick={() => setFilters(chip.without)}
              >
                <span className="truncate">{chip.label}</span>
                <X size={12} className="shrink-0 text-muted-foreground" />
              </button>
            </li>
          ))}
          {chips.length > CHIPS_SHOWN && (
            <li>
              <button
                type="button"
                className="inline-flex h-7 items-center rounded-full px-2 text-xs text-muted-foreground outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
                onClick={() => setOpen(true)}
              >
                +{chips.length - CHIPS_SHOWN}
              </button>
            </li>
          )}
        </ul>
      )}
      <div
        className={cn(
          "relative min-w-0 lg:w-48 lg:transition-[width] lg:focus-within:w-72 motion-reduce:transition-none",
          expanded ? "max-lg:flex-1" : "max-lg:hidden",
        )}
      >
        <Search size={14} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground" />
        <Input
          ref={input}
          type="search"
          aria-label="Search tickets"
          aria-keyshortcuts="/"
          placeholder="Search"
          value={draft}
          onChange={(e) => type(e.target.value)}
          onBlur={() => setSearching(false)}
          onKeyDown={(e) => {
            if (e.key === "Escape") e.currentTarget.blur();
          }}
          className="peer pr-9 pl-8 [&::-webkit-search-cancel-button]:appearance-none"
        />
        {draft !== "" ? (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Clear search"
            className="absolute top-1/2 right-0.5 -translate-y-1/2"
            onClick={() => {
              setDraft("");
              setFilters({ ...filters, q: "" });
            }}
          >
            <X size={14} />
          </Button>
        ) : (
          <kbd
            aria-hidden
            className="pointer-events-none absolute top-1/2 right-2 hidden -translate-y-1/2 rounded border px-1.5 font-mono text-xs text-muted-foreground peer-focus:hidden pointer-fine:block"
          >
            /
          </kbd>
        )}
      </div>
      {!expanded && (
        <Button variant="ghost" size="icon-sm" className="shrink-0 lg:hidden" aria-label="Search tickets" onClick={focusSearch}>
          <Search size={16} />
        </Button>
      )}
      <Button
        variant="outline"
        size="sm"
        className="shrink-0"
        aria-label={count > 0 ? `Filter, ${count} active` : "Filter"}
        onClick={() => setOpen(true)}
      >
        <ListFilter size={14} />
        <span className="max-lg:sr-only">Filter</span>
        {count > 0 && <span className="tabular-nums">{count}</span>}
      </Button>
      <FilterSheet open={open} onOpenChange={setOpen} filters={filters} setFilters={setFilters} />
    </>
  );
}
