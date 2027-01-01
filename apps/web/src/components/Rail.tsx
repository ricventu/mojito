import type { ComponentProps, MouseEvent, ReactNode } from "react";
import { CircleHelp, Plus, Search } from "lucide-react";
import { Link, useMatch, useNavigate } from "react-router";
import { Brand } from "@/components/Brand";
import { NewMenu } from "@/components/NewMenu";
import { Button } from "@/components/ui/button";
import { useBoardFilters } from "@/hooks/useBoardFilters";
import { useWaiting } from "@/hooks/useWaiting";
import { useWork } from "@/hooks/useWork";
import { NO_FILTERS } from "@/lib/filters";
import { sessionHref } from "@/lib/host";
import { PAGES, type PageId } from "@/lib/pages";
import { railProjects } from "@/lib/projectLine";
import { sessionName } from "@/lib/sidebar";
import { cn } from "@/lib/utils";

interface Props {
  current: PageId | null;
  onPalette: () => void;
  onShortcuts: () => void;
}

const ITEM =
  "flex h-8 w-full min-w-0 items-center gap-2.5 rounded-md px-2 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-focus pointer-coarse:h-10 max-xl:justify-center";
const QUIET = "text-muted-foreground hover:bg-accent hover:text-foreground";
const NAME = "min-w-0 flex-1 truncate text-left max-xl:sr-only";

/** A named line of the rail; an icon with a tooltip where there is no room for the name. */
function Item({ on, icon, label, ...props }: { on?: boolean; icon: ReactNode; label: string } & ComponentProps<typeof Link>) {
  return (
    <Link title={label} aria-current={on ? "page" : undefined} {...props} className={cn(ITEM, on ? "bg-selection font-medium" : QUIET)}>
      {icon}
      <span className={NAME}>{label}</span>
      {props.children}
    </Link>
  );
}

/**
 * The desktop's first column, on every page: the pages, and the projects with something open, each narrowing the
 * work list to itself. A project picked beside an open terminal leaves the terminal there. What waits for the
 * human is counted on Home's line, and the count opens the one waiting longest.
 */
export function Rail({ current, onPalette, onShortcuts }: Props) {
  const [filters, setFilters] = useBoardFilters();
  const waiting = useWaiting();
  const navigate = useNavigate();
  const beside = [useMatch("/session/:id"), useMatch("/ticket/:id")].some((m) => m !== null);
  const inWorkspace = current === "home";
  const picked = inWorkspace ? filters.projects : [];
  const open = railProjects(useWork(NO_FILTERS).work.groups, picked);
  const first = waiting[0];

  const stay = (e: MouseEvent, next: string[]) => {
    if (!beside || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    setFilters({ ...filters, projects: next });
  };

  return (
    <nav
      aria-label="Mojito"
      className="fixed inset-y-0 left-0 z-20 hidden w-[var(--rail-width)] flex-col gap-0.5 overflow-y-auto border-r bg-rail pt-[var(--sat)] pr-2 pb-[max(0.5rem,var(--sab))] pl-[max(0.5rem,var(--sal))] lg:flex"
    >
      <div className="flex h-12 shrink-0 items-center gap-1 max-xl:justify-center">
        <div className="min-w-0 flex-1 max-xl:hidden">
          <Brand />
        </div>
        <NewMenu quiet className="text-muted-foreground" />
      </div>
      <button type="button" title="Go to (⌘K)" aria-keyshortcuts="Meta+K" onClick={onPalette} className={cn(ITEM, QUIET)}>
        <Search size={16} className="shrink-0" />
        <span className={NAME}>Go to</span>
        <kbd aria-hidden className="text-xs max-xl:hidden">⌘K</kbd>
      </button>
      {PAGES.map((page) => (
        <div key={page.id} className="relative">
          <Item to={page.href} label={page.label} icon={<page.Icon size={16} className="shrink-0" />} on={page.id === current && picked.length === 0} />
          {page.id === "home" && first && (
            <button
              type="button"
              onClick={() => void navigate(sessionHref(first.host, first.session.id), { replace: beside })}
              aria-label={`${waiting.length} waiting for you; open ${first.session.ticket ?? sessionName(first.session)}`}
              title={`Waiting longest: ${first.session.ticket ?? sessionName(first.session)}`}
              className="absolute top-1/2 right-1.5 flex h-5 min-w-5 -translate-y-1/2 items-center justify-center rounded-full bg-attention px-1.5 text-xs font-semibold text-attention-foreground tabular-nums outline-none focus-visible:ring-[3px] focus-visible:ring-focus max-xl:top-0 max-xl:-right-1 max-xl:h-4 max-xl:min-w-4 max-xl:translate-y-0 max-xl:px-1"
            >
              {waiting.length}
            </button>
          )}
        </div>
      ))}
      <div className="mt-4 flex h-8 shrink-0 items-center justify-between pl-2 max-xl:hidden">
        <h2 className="text-xs font-medium text-muted-foreground">Projects</h2>
        <Button asChild variant="ghost" size="icon-xs" className="text-muted-foreground" aria-label="Add a project">
          <Link to="/settings#projects">
            <Plus />
          </Link>
        </Button>
      </div>
      <ul className="flex flex-col gap-0.5 max-xl:hidden">
        {open.map(({ project, count }) => {
          const on = picked.length === 1 && picked[0] === project;
          return (
            <li key={project}>
              <Link
                to={on ? "/" : `/?project=${encodeURIComponent(project)}`}
                onClick={(e) => stay(e, on ? [] : [project])}
                aria-current={on ? "true" : undefined}
                title={on ? "Show every project" : `Show only ${project}`}
                className={cn(ITEM, on ? "bg-selection font-medium" : QUIET)}
              >
                <span className={NAME}>{project}</span>
                {count > 0 && <span className="text-xs text-muted-foreground tabular-nums">{count}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
      <button type="button" title="Keyboard shortcuts (?)" onClick={onShortcuts} className={cn(ITEM, QUIET, "mt-auto shrink-0")}>
        <CircleHelp size={16} className="shrink-0" />
        <span className={NAME}>Shortcuts</span>
      </button>
    </nav>
  );
}
