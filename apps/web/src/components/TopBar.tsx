import { useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { ChevronDown, Monitor, Plus, SquareTerminal } from "lucide-react";
import { Link } from "react-router";
import { useNewSession, useNewTicket } from "@/components/AppShell";
import { PagesMenu } from "@/components/PagesMenu";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { WaitingPill } from "@/components/WaitingPill";
import { usePeers } from "@/hooks/usePeers";
import { PAGES, type PageId } from "@/lib/pages";
import { peerHref } from "@/lib/peers";
import type { CurrentSession } from "@/lib/sidebar";
import { getToken, subscribeToken } from "@/lib/token";
import { cn } from "@/lib/utils";

interface Props {
  /** The page it is on; none for a project's Git graph and Docs. */
  current?: PageId;
  /** The page's project and host, preselected by New ticket and New session. */
  project?: string | null;
  host?: string | null;
  /** Where Home goes: the terminal returns to Home's last filters. */
  homeHref?: string;
  /** The session on screen (the terminal), left out of the waiting pill. */
  session?: CurrentSession;
  /** Off where the page's own header stands for it below `sm` (Git graph, Docs). */
  phone?: boolean;
  /** The page's own header row: one sticky block, not two. */
  children?: ReactNode;
}

/**
 * The bar every page starts with (the terminal from `lg` only): where one is, where one can go, by
 * name, and the two things one can start. Narrow, the names fold into a menu (by the bar's own
 * width); on a phone the two actions go there too, or on Home to the foot. It pays the insets of the
 * edges it touches and publishes its height as `--top-bar`, where sticky things, the ticket inspector
 * and the terminal start.
 */
export function TopBar({ current, project = null, host = null, homeHref = "/", session, phone = true, children }: Props) {
  const newTicket = useNewTicket();
  const newSession = useNewSession();
  const bar = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = bar.current;
    if (!el) return;
    const root = document.documentElement;
    const publish = () => root.style.setProperty("--top-bar", `${el.offsetHeight}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--top-bar");
    };
  }, []);
  const home = current === "home";

  return (
    <header
      ref={bar}
      className="@container/bar sticky top-0 z-10 border-b bg-background pt-[var(--sat)] pr-[var(--sar)] pl-[var(--sal)]"
    >
      <div className={cn("mx-auto flex max-w-[120rem] items-center gap-2 px-4 py-2 lg:pr-6", !phone && "max-sm:hidden")}>
        <Brand />
        <nav aria-label="Pages" className="hidden items-center gap-1 @4xl/bar:flex">
          {PAGES.map((page) => (
            <Link
              key={page.id}
              to={page.id === "home" ? homeHref : page.href}
              aria-current={page.id === current ? "page" : undefined}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-coarse:h-10",
                page.id === current ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <page.Icon size={14} className="shrink-0" /> {page.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {!home && <WaitingPill except={session} />}
          {/* The bar's one primary action: the accent's. */}
          <Button size="sm" onClick={() => newTicket(project)} className="max-sm:hidden">
            <Plus size={14} /> New ticket
          </Button>
          <Button variant="outline" size="sm" onClick={() => newSession(project, host)} className="max-sm:hidden">
            <SquareTerminal size={14} /> New session
          </Button>
          <PagesMenu current={current} project={project} host={host} actions={!home} className="@4xl/bar:hidden" />
        </div>
      </div>
      {children}
    </header>
  );
}

/**
 * "Mojito", and with other machines the name of this one, opening a menu of the others: each a plain
 * link to its own client (`peerHref`, the token it already shares), in the same tab, so Back returns.
 */
function Brand() {
  const answer = usePeers().data;
  const token = useSyncExternalStore(subscribeToken, getToken);
  const peers = answer?.peers ?? [];
  if (!answer || peers.length === 0) return <span className="shrink-0 pr-2 text-base font-semibold">Mojito</span>;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        aria-label={`Mojito on ${answer.self}: other machines`}
        className="-ml-1.5 flex h-8 min-w-0 items-center gap-1.5 rounded-md px-1.5 text-base outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-coarse:h-10"
      >
        <span className="shrink-0 font-semibold">Mojito</span>
        <span className="min-w-0 truncate text-sm text-muted-foreground">{answer.self}</span>
        <ChevronDown size={14} className="shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-48">
        <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Open Mojito on</DropdownMenuLabel>
        {peers.map((peer) =>
          peer.online ? (
            <DropdownMenuItem key={peer.name} asChild>
              <a href={peerHref(peer, "/", token)}>
                <Monitor size={16} /> {peer.name}
              </a>
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem key={peer.name} disabled>
              <Monitor size={16} /> {peer.name} <span className="ml-auto pl-4 text-xs">offline</span>
            </DropdownMenuItem>
          ),
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
