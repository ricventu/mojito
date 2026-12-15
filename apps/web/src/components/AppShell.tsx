import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Outlet, useMatch, useNavigate } from "react-router";
import { CommandPalette } from "@/components/CommandPalette";
import { ShortcutsDialog } from "@/components/ShortcutsDialog";
import { NewSessionSheet } from "@/components/sheets/NewSessionSheet";
import { NewTicketSheet } from "@/components/sheets/NewTicketSheet";
import { usePeers } from "@/hooks/usePeers";
import { keyboardTaken, moveCardFocus, useShortcuts } from "@/hooks/useShortcuts";
import { useWaiting } from "@/hooks/useWaiting";
import { boardHref } from "@/lib/boardReturn";
import type { PaletteItem } from "@/lib/palette";
import { appTitle, newlyWaiting, waitingKey, type WaitingSession } from "@/lib/peers";
import { sessionName } from "@/lib/sidebar";

interface Shell {
  /** Opens the New ticket sheet, with `project` preselected when this instance maps it. */
  newTicket(project?: string | null): void;
  /** Opens the New session sheet, with `project` (and `host`, a peer's name) preselected. */
  newSession(project?: string | null, host?: string | null): void;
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

/** Opens the New ticket sheet: every page shares one. */
export const useNewTicket = (): Shell["newTicket"] => useShell().newTicket;

/** Opens the New session sheet: every page shares one. */
export const useNewSession = (): Shell["newSession"] => useShell().newSession;

/** The ticket the palette asked the board to open, and how the board says it took it. */
export const usePendingTicket = (): Pick<Shell, "pendingTicket" | "takeTicket"> => {
  const { pendingTicket, takeTicket } = useShell();
  return { pendingTicket, takeTicket };
};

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
 * What every page shares: the New ticket and New session sheets, the palette and the keyboard, the
 * tab's title and the announcer. It draws nothing of its own around the page.
 */
export function AppShell() {
  // `{ project }` preselects one; `{}` opens it with none.
  const [ticketSheet, setTicketSheet] = useState<{ project?: string } | null>(null);
  const newTicket = useCallback((project?: string | null) => setTicketSheet({ project: project ?? undefined }), []);
  const [sessionSheet, setSessionSheet] = useState<{ project?: string; host: string | null } | null>(null);
  const newSession = useCallback(
    (project?: string | null, host?: string | null) => setSessionSheet({ project: project ?? undefined, host: host ?? null }),
    [],
  );
  const self = usePeers().data?.self;
  const waiting = useWaiting();
  useEffect(() => {
    document.title = appTitle(self, waiting.length);
  }, [self, waiting.length]);
  const [shortcuts, setShortcuts] = useState(false);
  const [pendingTicket, setPendingTicket] = useState<string | null>(null);
  const takeTicket = useCallback(() => setPendingTicket(null), []);
  const terminal = useMatch("/session/:id");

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
    else if (action.kind === "shortcuts") setShortcuts(true);
    else {
      // The ticket sheet is the board's: go there (with its last filters) and let it open it.
      setPendingTicket(action.identifier);
      if (!board) navigate(boardHref());
    }
  };

  return (
    <ShellContext.Provider value={{ newTicket, newSession, pendingTicket, takeTicket }}>
      {/* The first stop for Tab: past the bar, to the page's own content. */}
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
      <Outlet />
      <WaitingAnnouncer waiting={waiting} />
      {palette && <CommandPalette onClose={() => setPalette(false)} onPick={pick} />}
      {shortcuts && <ShortcutsDialog onClose={() => setShortcuts(false)} />}
      {ticketSheet && <NewTicketSheet project={ticketSheet.project} onClose={() => setTicketSheet(null)} />}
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
