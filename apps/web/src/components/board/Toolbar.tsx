import { useLayoutEffect, useRef } from "react";
import { CalendarClock, Container, EllipsisVertical, Keyboard, Plus, Settings, SquareTerminal } from "lucide-react";
import { Link } from "react-router";
import { useShowShortcuts } from "@/components/AppShell";
import { SidebarToggle } from "@/components/sidebar/SidebarToggle";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { usePeers } from "@/hooks/usePeers";
import { useWaiting } from "@/hooks/useWaiting";
import { sessionHref } from "@/lib/host";
import type { WaitingSession } from "@/lib/peers";
import { sessionName } from "@/lib/sidebar";
import { cn } from "@/lib/utils";

interface Props {
  onNewTicket: () => void;
  onNewSession: () => void;
  /** The filters: inline in the row from `@5xl` of the toolbar's own width, a line of their own below it. */
  children?: React.ReactNode;
}

/**
 * The amber pill: every session waiting on the human, on every host, opening the one waiting
 * longest. Counting this instance only hid an agent waiting on the other machine.
 */
function WaitingPill({ waiting, className }: { waiting: WaitingSession[]; className?: string }) {
  if (waiting.length === 0) return null;
  const { session, host } = waiting[0];
  const first = `${session.ticket ?? sessionName(session)}${host ? ` on ${host}` : ""}`;
  const label = `${waiting.length} ${waiting.length === 1 ? "session" : "sessions"} waiting for a reply; open ${first}`;
  return (
    <Button asChild size="sm" className={cn("bg-attention text-attention-foreground hover:bg-attention/90", className)}>
      <Link to={sessionHref(host, session.id)} aria-label={label} title={`Waiting longest: ${first}`}>
        <span className="tabular-nums">{waiting.length}</span> waiting
      </Link>
    </Button>
  );
}

/** Services, Schedules, Settings and the shortcuts: places, not actions, behind one button. */
function MoreMenu() {
  const showShortcuts = useShowShortcuts();
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Pages and settings">
          <EllipsisVertical size={16} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild>
          <Link to="/docker">
            <Container size={16} /> Services
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/schedules">
            <CalendarClock size={16} /> Schedules
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/settings">
            <Settings size={16} /> Settings
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator className="pointer-coarse:hidden" />
        {/* A keyboard's list: nothing to show on a touch screen. */}
        <DropdownMenuItem className="pointer-coarse:hidden" onSelect={showShortcuts}>
          <Keyboard size={16} /> Keyboard shortcuts
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * Sticky top bar. It pays the top safe-area inset itself: the board is full-bleed. Below `sm` its
 * actions move to a bar along the bottom edge (`PhoneActions`), where a thumb reaches them.
 */
export function Toolbar({ onNewTicket, onNewSession, children }: Props) {
  const waiting = useWaiting();
  const self = usePeers().data?.self || "Mojito";
  const bar = useRef<HTMLDivElement>(null);

  // Its height (filters and favourites wrap) is where the desk's sticky rail and Sessions stop.
  useLayoutEffect(() => {
    const el = bar.current;
    if (!el) return;
    const root = document.documentElement;
    const publish = () => root.style.setProperty("--board-toolbar", `${el.offsetHeight}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--board-toolbar");
    };
  }, []);

  return (
    <>
      <div ref={bar} className="@container/toolbar sticky top-0 z-10 border-b bg-background pt-[var(--sat)] pr-[var(--sar)] pl-[var(--sal)]">
        {/* One row from `@5xl` (the toolbar's width, which a docked sidebar narrows); below it the filters wrap onto a line of their own (`order-last`). */}
        <div className="mx-auto flex max-w-[120rem] flex-wrap items-center gap-x-2 gap-y-2 px-4 py-2 @5xl/toolbar:flex-nowrap lg:px-6">
          <SidebarToggle />
          <h1 className="min-w-0 flex-1 truncate text-base font-semibold @5xl/toolbar:max-w-64 @5xl/toolbar:flex-none @5xl/toolbar:pr-2">{self}</h1>
          {children && (
            <div className="flex min-w-0 items-center gap-2 @max-5xl/toolbar:order-last @max-5xl/toolbar:basis-full @5xl/toolbar:flex-1">{children}</div>
          )}
          <WaitingPill waiting={waiting} className="max-sm:hidden" />
          {/* The board's one primary action: the accent's. */}
          <Button size="sm" onClick={onNewTicket} className="max-sm:hidden">
            <Plus size={14} /> Ticket
          </Button>
          <Button variant="outline" size="sm" onClick={onNewSession} className="max-sm:hidden">
            <SquareTerminal size={14} /> Session
          </Button>
          <MoreMenu />
        </div>
      </div>
      <PhoneActions waiting={waiting} onNewTicket={onNewTicket} onNewSession={onNewSession} />
    </>
  );
}

/** The board's actions along a phone's bottom edge, paying the home indicator's inset. */
function PhoneActions({ waiting, onNewTicket, onNewSession }: { waiting: WaitingSession[]; onNewTicket: () => void; onNewSession: () => void }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-10 border-t bg-background pr-[max(1rem,var(--sar))] pb-[max(0.5rem,var(--sab))] pl-[max(1rem,var(--sal))] sm:hidden">
      <div className="flex items-center gap-2 pt-2">
        <WaitingPill waiting={waiting} />
        <Button size="sm" onClick={onNewTicket} className="flex-1">
          <Plus size={14} /> Ticket
        </Button>
        <Button variant="outline" size="sm" onClick={onNewSession} className="flex-1">
          <SquareTerminal size={14} /> Session
        </Button>
      </div>
    </div>
  );
}

/** What the board leaves free at its foot on a phone, under `PhoneActions`: its 40px buttons, its padding, the inset. */
export const PHONE_ACTIONS_SPACE = "max-sm:pb-[calc(3.5rem+max(0.5rem,var(--sab)))]";
