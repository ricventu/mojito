import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Outlet, useMatch, useNavigate, useSearchParams } from "react-router";
import { CommandPalette } from "@/components/CommandPalette";
import { ShortcutsDialog } from "@/components/ShortcutsDialog";
import { NewSessionSheet } from "@/components/sheets/NewSessionSheet";
import { NewTicketSheet } from "@/components/sheets/NewTicketSheet";
import { SessionSidebar } from "@/components/sidebar/SessionSidebar";
import { usePeers } from "@/hooks/usePeers";
import { useProjects } from "@/hooks/useProjects";
import { keyboardTaken, moveCardFocus, useShortcuts } from "@/hooks/useShortcuts";
import { useSidebar, type SidebarState } from "@/hooks/useSidebar";
import { useWaiting } from "@/hooks/useWaiting";
import { boardHref } from "@/lib/boardReturn";
import type { PaletteItem } from "@/lib/palette";
import { appTitle, newlyWaiting, waitingKey, type WaitingSession } from "@/lib/peers";
import { sessionName } from "@/lib/sidebar";

interface Shell {
  sidebar: SidebarState;
  /** The terminal says when the mobile keyboard is up: a docked sidebar steps aside meanwhile. */
  setKeyboardUp(up: boolean): void;
  /** Opens the New ticket sheet, with `project` preselected when this instance maps it. */
  newTicket(project?: string | null): void;
  /** Opens the New session sheet, with `project` (and `host`, a peer's name) preselected. */
  newSession(project?: string | null, host?: string | null): void;
  /** Opens the keyboard shortcuts list. */
  showShortcuts(): void;
  /** A ticket the palette asked the board to open; the board takes it (`takeTicket`) once its tickets are in. */
  pendingTicket: string | null;
  takeTicket(): void;
}

const ShellContext = createContext<Shell | null>(null);

function useShell(): Shell {
  const shell = useContext(ShellContext);
  if (!shell) throw new Error("outside AppShell");
  return shell;
}

/** The session sidebar's state, for a page's toggle button. */
export const useAppSidebar = (): SidebarState => useShell().sidebar;

/** Opens the New ticket sheet: the board, the sidebar and the terminal header share one. */
export const useNewTicket = (): Shell["newTicket"] => useShell().newTicket;

/** Opens the New session sheet: the board and the terminal header share one. */
export const useNewSession = (): Shell["newSession"] => useShell().newSession;

/** Opens the keyboard shortcuts list (`?`). */
export const useShowShortcuts = (): Shell["showShortcuts"] => useShell().showShortcuts;

/** The ticket the palette asked the board to open, and how the board says it took it. */
export const usePendingTicket = (): Pick<Shell, "pendingTicket" | "takeTicket"> => {
  const { pendingTicket, takeTicket } = useShell();
  return { pendingTicket, takeTicket };
};

/**
 * Hides a docked sidebar while `up`, from the commit that raised the keyboard (a layout
 * effect: the terminal's box changes once, never a frame with both).
 */
export function useKeyboardUp(up: boolean): void {
  const { setKeyboardUp } = useShell();
  useLayoutEffect(() => {
    setKeyboardUp(up);
    return () => setKeyboardUp(false);
  }, [up, setKeyboardUp]);
}

/** What a screen reader hears when a session starts waiting: its ticket or name, and where. */
const waitingPhrase = ({ session, host }: WaitingSession): string =>
  `${session.ticket ?? sessionName(session)}${host ? ` on ${host}` : ""} needs you`;

/**
 * A polite live region that speaks up when a session starts waiting on the human, here or on a
 * peer: the amber pill and dot are silent. Nothing is announced for those already waiting when
 * the app loads, only for what changes after.
 */
function WaitingAnnouncer({ waiting }: { waiting: WaitingSession[] }) {
  const seen = useRef<ReadonlySet<string> | null>(null);
  const [message, setMessage] = useState("");
  useEffect(() => {
    const fresh = seen.current === null ? [] : newlyWaiting(seen.current, waiting);
    seen.current = new Set(waiting.map(waitingKey));
    if (fresh.length > 0) setMessage(fresh.map(waitingPhrase).join(". "));
  }, [waiting]);
  return (
    <div aria-live="polite" role="status" className="sr-only">
      {message}
    </div>
  );
}

/**
 * Every page's frame: the session sidebar, drawn once so a pinned one stays put from page to
 * page. Docked, it is a fixed column that sets `--dock-width` (index.css), and each page starts
 * after it; otherwise an overlay. The row of the terminal on screen is highlighted, and picking
 * a row from a terminal replaces the history entry (Back keeps meaning "the board"). It also
 * holds the New ticket and New session sheets, which every page can open.
 */
export function AppShell() {
  const sidebar = useSidebar();
  const [keyboardUp, setKeyboardUp] = useState(false);
  const projects = useProjects();
  // `{ project }` preselects one; `{}` opens it with none.
  const [ticketSheet, setTicketSheet] = useState<{ project?: string } | null>(null);
  const newTicket = useCallback((project?: string | null) => setTicketSheet({ project: project ?? undefined }), []);
  const [sessionSheet, setSessionSheet] = useState<{ project?: string; host: string | null } | null>(null);
  const newSession = useCallback(
    (project?: string | null, host?: string | null) => setSessionSheet({ project: project ?? undefined, host: host ?? null }),
    [],
  );
  // Only a project this instance maps: a peer's session may name one it does not (the task runs here).
  const preselected =
    ticketSheet?.project && projects.data?.some((p) => p.name === ticketSheet.project) ? ticketSheet.project : undefined;
  const self = usePeers().data?.self;
  const waiting = useWaiting();
  useEffect(() => {
    document.title = appTitle(self, waiting.length);
  }, [self, waiting.length]);
  const [shortcuts, setShortcuts] = useState(false);
  const showShortcuts = useCallback(() => setShortcuts(true), []);
  const [pendingTicket, setPendingTicket] = useState<string | null>(null);
  const takeTicket = useCallback(() => setPendingTicket(null), []);
  const terminal = useMatch("/session/:id");
  const [params] = useSearchParams();
  const current = terminal ? { host: params.get("host"), id: terminal.params.id ?? "" } : undefined;

  const navigate = useNavigate();
  const [palette, setPalette] = useState(false);
  useShortcuts({
    // Cmd-K closes it again, but never opens it over another sheet.
    palette: () => {
      if (!palette && keyboardTaken()) return false;
      setPalette(!palette);
      return true;
    },
    "new-ticket": () => {
      newTicket();
      return true;
    },
    "new-session": () => {
      newSession();
      return true;
    },
    "next-card": () => moveCardFocus(1),
    "previous-card": () => moveCardFocus(-1),
    help: () => {
      setShortcuts(true);
      return true;
    },
  });
  const board = useMatch("/");
  const pick = (item: PaletteItem) => {
    setPalette(false);
    const { action } = item;
    if (action.kind === "go") navigate(action.href);
    else if (action.kind === "new-ticket") newTicket();
    else if (action.kind === "new-session") newSession();
    else {
      // The ticket sheet is the board's: go there (with its last filters) and let it open it.
      setPendingTicket(action.identifier);
      if (!board) navigate(boardHref());
    }
  };

  return (
    <ShellContext.Provider value={{ sidebar, setKeyboardUp, newTicket, newSession, showShortcuts, pendingTicket, takeTicket }}>
      {/* The first stop for Tab: past the sidebar and the toolbar, to the page's own content. */}
      <a
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          const main = document.querySelector("main");
          main?.setAttribute("tabindex", "-1");
          main?.focus();
        }}
        className="sr-only z-50 rounded-md bg-background text-sm font-medium shadow-md ring-2 ring-ring focus:not-sr-only focus:fixed focus:px-3 focus:py-2 focus:top-[max(0.5rem,var(--sat))] focus:left-[max(0.5rem,var(--sal))]"
      >
        Skip to content
      </a>
      {!(keyboardUp && sidebar.docked) && (
        <SessionSidebar sidebar={sidebar} current={current} replace={terminal !== null} />
      )}
      <Outlet />
      <WaitingAnnouncer waiting={waiting} />
      {palette && <CommandPalette onClose={() => setPalette(false)} onPick={pick} />}
      {shortcuts && <ShortcutsDialog onClose={() => setShortcuts(false)} />}
      {ticketSheet && <NewTicketSheet project={preselected} onClose={() => setTicketSheet(null)} />}
      {sessionSheet && (
        <NewSessionSheet
          project={sessionSheet.project}
          host={sessionSheet.host}
          replace={terminal !== null}
          onClose={() => setSessionSheet(null)}
        />
      )}
    </ShellContext.Provider>
  );
}
