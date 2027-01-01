import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ListFilter, PanelLeftClose, Plus, Search, SquareTerminal, X } from "lucide-react";
import { useNewSession, useNewTicket } from "@/components/AppShell";
import { Brand } from "@/components/Brand";
import { NewMenu } from "@/components/NewMenu";
import { PagesMenu } from "@/components/PagesMenu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useFavorites } from "@/hooks/useFavorites";
import { isEditable, keyboardTaken } from "@/hooks/useShortcuts";
import type { BoardSession } from "@/lib/board";
import { activeFavorite, listTitle } from "@/lib/favorites";
import { canonicalSearch, filterChips, filterCount, type BoardFilters } from "@/lib/filters";
import { AnswerNext } from "./AnswerNext";
import { FavoriteChips } from "./FavoriteChips";
import { FilterSheet } from "./FilterSheet";

interface Props {
  filters: BoardFilters;
  setFilters: (next: BoardFilters) => void;
  /** The one project picked, when it is mapped here: what is started from here is most likely its own. */
  project: string | undefined;
  /** Every live session, for a phone's way to those that wait for an answer. */
  live: BoardSession[];
  /** Unfolds a project, General for null, so that its rows are there. */
  onReveal: (project: string | null) => void;
  /** Given beside a terminal, which may want the width. */
  onHide?: () => void;
}

/**
 * The work list's head: what it shows (`listTitle`), the search, the filters, and New ticket. Search is the least used,
 * so it is an icon that opens its field on a row of its own, where the favourites and the active filters
 * stand otherwise; with none of them there is no second row. `/` opens it.
 */
export function ListHeader({ filters, setFilters, project, live, onReveal, onHide }: Props) {
  const newTicket = useNewTicket();
  const newSession = useNewSession();
  const [sheet, setSheet] = useState(false);
  const count = filterCount(filters);
  const { favorites } = useFavorites();
  // A lit favourite already names its filters.
  const chips = activeFavorite(favorites, canonicalSearch(filters)) === -1 ? filterChips(filters) : [];

  // The input owns what is typed: the url follows through an asynchronous navigation, and an input driven
  // straight from it is reset under the caret mid-edit. The draft re-syncs only when `q` changes to
  // something this input did not write (a chip, Clear filters).
  const input = useRef<HTMLInputElement>(null);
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
  const [searching, setSearching] = useState(false);
  const searchOpen = searching || draft !== "";
  // Synchronously, inside the tap: iOS raises its keyboard only for a focus within the gesture.
  const openSearch = () => {
    flushSync(() => setSearching(true));
    input.current?.focus();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || isEditable(e.target) || keyboardTaken()) return;
      if (!input.current && document.querySelector("[data-work-list]")?.getClientRects().length === 0) return;
      e.preventDefault();
      openSearch();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <header className="sticky top-0 z-10 border-b bg-background pt-[var(--sat)] max-lg:pr-[var(--sar)] max-lg:pl-[var(--sal)]">
      <div className="flex h-12 items-center gap-1 pr-2 pl-4 max-lg:h-14 max-lg:pr-3">
        <div className="min-w-0 flex-1 lg:hidden">
          <Brand />
        </div>
        <h1 className="min-w-0 flex-1 truncate text-sm font-semibold max-lg:sr-only">{listTitle(favorites, filters)}</h1>
        {!searchOpen && (
          <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label="Search tickets" aria-keyshortcuts="/" onClick={openSearch}>
            <Search />
          </Button>
        )}
        <Button
          variant="ghost"
          size={count > 0 ? "sm" : "icon-sm"}
          className="text-muted-foreground"
          aria-label={count > 0 ? `Filter, ${count} active` : "Filter"}
          onClick={() => setSheet(true)}
        >
          <ListFilter />
          {count > 0 && <span className="tabular-nums">{count}</span>}
        </Button>
        {onHide && (
          <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label="Hide the list" onClick={onHide}>
            <PanelLeftClose />
          </Button>
        )}
        {/* Narrower, its place goes to the title: the rail's New has it at every width. */}
        <Button variant="ghost" size="icon-sm" className="text-muted-foreground max-[90rem]:hidden" aria-label="New session" onClick={() => newSession(project)}>
          <SquareTerminal />
        </Button>
        <Button size="sm" className="max-lg:hidden" onClick={() => newTicket(project)}>
          <Plus /> New ticket
        </Button>
        <NewMenu project={project} className="lg:hidden" />
        <PagesMenu current="home" className="lg:hidden" />
      </div>
      <div className="flex items-center gap-2 px-4 pb-2 empty:hidden">
        {searchOpen ? (
          <div className="relative min-w-0 flex-1">
            <Search size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={input}
              type="search"
              aria-label="Search tickets"
              placeholder="Search by id, title or label"
              value={draft}
              onChange={(e) => type(e.target.value)}
              onBlur={() => setSearching(false)}
              onKeyDown={(e) => e.key === "Escape" && e.currentTarget.blur()}
              className="h-8 pr-9 pl-8 [&::-webkit-search-cancel-button]:appearance-none"
            />
            {draft !== "" && (
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label="Clear search"
                className="absolute top-1/2 right-1 -translate-y-1/2"
                onClick={() => {
                  setDraft("");
                  setFilters({ ...filters, q: "" });
                }}
              >
                <X />
              </Button>
            )}
          </div>
        ) : (
          <>
            <AnswerNext live={live} onReveal={onReveal} />
            {chips.length > 0 && (
              <ul aria-label="Active filters" className="flex min-w-0 flex-wrap gap-1">
                {chips.map((chip) => (
                  <li key={chip.key} className="min-w-0">
                    <Button variant="secondary" size="xs" aria-label={`Remove the filter ${chip.label}`} className="max-w-full pointer-coarse:h-10" onClick={() => setFilters(chip.without)}>
                      <span className="truncate">{chip.label}</span>
                      <X />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {chips.length === 0 && favorites.length > 0 && <FavoriteChips filters={filters} setFilters={setFilters} className="min-w-0 flex-1 first:-ml-2 lg:-ml-2" />}
          </>
        )}
      </div>
      <FilterSheet open={sheet} onOpenChange={setSheet} filters={filters} setFilters={setFilters} />
    </header>
  );
}
