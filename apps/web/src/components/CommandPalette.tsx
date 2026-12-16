import { useMemo, useState, type KeyboardEvent } from "react";
import { FileText, GitGraph, Keyboard, Plus, Search, SquareTerminal, Ticket, type LucideIcon } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { usePeers } from "@/hooks/usePeers";
import { useProjects } from "@/hooks/useProjects";
import { useSessions } from "@/hooks/useSessions";
import { useTickets } from "@/hooks/useTickets";
import { byProjectName } from "@/lib/board";
import { PAGES } from "@/lib/pages";
import { filterPalette, paletteItems, type PaletteItem } from "@/lib/palette";
import { stateLook } from "@/lib/sessionState";
import { cn } from "@/lib/utils";

interface Props {
  onClose: () => void;
  onPick: (item: PaletteItem) => void;
}

/** The keys a palette user may want next, under the list. */
const HINTS = [
  ["n", "new ticket"],
  ["s", "new session"],
  ["j k", "cards"],
  ["/", "search"],
  ["?", "all keys"],
] as const;

/**
 * Cmd-K: jump to a live session (here or on a peer), a ticket (once typed), a page, a project's Git graph or Docs, or
 * start a ticket or a session. A combobox over a listbox: the field keeps focus, ↑↓ move the
 * active row, Enter picks it, Escape closes. Mounted only while open, so each opening starts blank.
 */
export function CommandPalette({ onClose, onPick }: Props) {
  const sessions = useSessions().data;
  const tickets = useTickets().data?.tickets;
  const peers = usePeers().data?.peers;
  const projects = useProjects().data;
  const items = useMemo(
    () =>
      paletteItems({
        sessions: sessions ?? [],
        tickets: tickets ?? [],
        peers: peers ?? [],
        projects: (projects ?? []).map((p) => p.name).sort(byProjectName),
      }),
    [sessions, tickets, peers, projects],
  );
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const shown = useMemo(() => filterPalette(items, query), [items, query]);
  const current = Math.min(active, shown.length - 1);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      const next = (current + step + shown.length) % Math.max(shown.length, 1);
      setActive(next);
      document.getElementById(`palette-${next}`)?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter" && shown[current]) {
      e.preventDefault();
      onPick(shown[current]);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="top-[15%] max-h-[70dvh] translate-y-0 grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0 sm:max-w-xl"
      >
        <DialogTitle className="sr-only">Go to</DialogTitle>
        <DialogDescription className="sr-only">Sessions, pages and projects; type to find a ticket too.</DialogDescription>
        <div className="flex items-center gap-2 border-b px-3">
          <Search size={16} className="shrink-0 text-muted-foreground" />
          <input
            autoFocus
            role="combobox"
            aria-expanded
            aria-controls="palette-list"
            aria-activedescendant={shown[current] ? `palette-${current}` : undefined}
            aria-label="Go to"
            placeholder="Go to a session, ticket, page or project…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            className="h-12 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </div>
        <ul id="palette-list" role="listbox" aria-label="Results" className="overflow-y-auto p-1">
          {shown.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted-foreground">Nothing matches.</li>}
          {shown.map((item, i) => (
            <PaletteRow
              key={item.id}
              item={item}
              index={i}
              active={i === current}
              heading={i === 0 || shown[i - 1].group !== item.group ? item.group : null}
              onHover={() => setActive(i)}
              onPick={() => onPick(item)}
            />
          ))}
        </ul>
        <p className="flex flex-wrap gap-x-4 gap-y-1 border-t px-3 py-2 text-xs text-muted-foreground pointer-coarse:hidden">
          {HINTS.map(([keys, label]) => (
            <span key={keys}>
              <kbd className="rounded border px-1 font-mono">{keys}</kbd> {label}
            </span>
          ))}
        </p>
      </DialogContent>
    </Dialog>
  );
}

/** A row's icon, the one its action has elsewhere; none for a session, which has its state's dot. */
function paletteIcon({ id, group, action }: PaletteItem): LucideIcon | null {
  switch (action.kind) {
    case "new-ticket":
      return Plus;
    case "new-session":
      return SquareTerminal;
    case "shortcuts":
      return Keyboard;
    case "ticket":
      return Ticket;
    case "go":
      if (group === "Projects") return id.startsWith("git:") ? GitGraph : FileText;
      return PAGES.find((p) => group === "Pages" && p.href === action.href)?.Icon ?? null;
  }
}

function PaletteRow(props: {
  item: PaletteItem;
  index: number;
  active: boolean;
  heading: string | null;
  onHover: () => void;
  onPick: () => void;
}) {
  const { item, index, active, heading } = props;
  const Icon = paletteIcon(item);
  return (
    <>
      {heading && (
        <li role="presentation" className="px-3 pt-2 pb-1 text-xs font-medium text-muted-foreground">
          {heading}
        </li>
      )}
      <li
        id={`palette-${index}`}
        role="option"
        aria-selected={active}
        // The field keeps focus: a click must not take it away before it picks.
        onMouseDown={(e) => e.preventDefault()}
        onMouseMove={props.onHover}
        onClick={props.onPick}
        className={cn("flex min-h-9 cursor-pointer items-center gap-2.5 rounded-md px-3 py-1.5", active && "bg-accent")}
      >
        {item.session && (
          <span
            role="img"
            aria-label={stateLook(item.session).word}
            className={cn("size-2 shrink-0 rounded-full", stateLook(item.session).dot)}
          />
        )}
        {Icon && <Icon size={16} className="shrink-0 text-muted-foreground" />}
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-sm">{item.label}</span>
          {item.hint && <span className="truncate text-xs text-muted-foreground">{item.hint}</span>}
        </span>
      </li>
    </>
  );
}
