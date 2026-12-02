import { useLayoutEffect, useRef } from "react";
import { CalendarClock, Container, Plus, Settings, SquareTerminal } from "lucide-react";
import { Link } from "react-router";
import type { SessionMeta } from "@mojito/shared";
import { SidebarToggle } from "@/components/sidebar/SidebarToggle";
import { Button } from "@/components/ui/button";
import { usePeers } from "@/hooks/usePeers";
import { needsInput } from "@/lib/board";

interface Props {
  sessions: SessionMeta[];
  onNewTicket: () => void;
  onNewSession: () => void;
  /** Extra rows kept inside the sticky bar, under the title row. */
  children?: React.ReactNode;
}

/** Sticky top bar. It pays the top safe-area inset itself: the board is full-bleed. */
export function Toolbar({ sessions, onNewTicket, onNewSession, children }: Props) {
  const waiting = needsInput(sessions);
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
    <div ref={bar} className="sticky top-0 z-10 border-b bg-background/95 pt-[var(--sat)] pr-[var(--sar)] pl-[var(--sal)] backdrop-blur">
      {/* Tighter on a phone: its 40px touch targets would otherwise squeeze the host name out. */}
      <div className="mx-auto flex max-w-[120rem] items-center gap-1 px-4 py-2 min-[420px]:gap-2 lg:px-6">
        <SidebarToggle />
        <h1 className="min-w-0 flex-1 truncate text-base font-semibold">{self}</h1>
        {waiting.length > 0 && (
          <Button
            asChild
            size="sm"
            className="bg-attention text-attention-foreground hover:bg-attention/90"
          >
            <Link to={`/session/${encodeURIComponent(waiting[0].id)}`} aria-label={`${waiting.length} sessions waiting for a reply`}>
              {waiting.length}
              <span className="max-[420px]:sr-only">waiting</span>
            </Link>
          </Button>
        )}
        {/* The board's one primary action: the accent's. */}
        <Button size="sm" onClick={onNewTicket}>
          <Plus size={14} /> Ticket
        </Button>
        <Button variant="outline" size="sm" onClick={onNewSession}>
          <SquareTerminal size={14} /> Session
        </Button>
        {/* From `sm` only: at 320px this row already squeezes the host name; the sidebar's header has it at every width. */}
        <Button asChild variant="ghost" size="icon-sm" className="max-sm:hidden">
          <Link to="/docker" aria-label="Services" title="Services">
            <Container size={16} />
          </Link>
        </Button>
        <Button asChild variant="ghost" size="icon-sm" className="max-sm:hidden">
          <Link to="/schedules" aria-label="Schedules" title="Schedules">
            <CalendarClock size={16} />
          </Link>
        </Button>
        <Button asChild variant="ghost" size="icon-sm">
          <Link to="/settings" aria-label="Settings">
            <Settings size={16} />
          </Link>
        </Button>
      </div>
      {children && <div className="mx-auto max-w-[120rem] px-4 pb-2 lg:px-6">{children}</div>}
    </div>
  );
}
