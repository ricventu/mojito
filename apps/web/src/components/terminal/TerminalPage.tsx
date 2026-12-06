import { type ReactNode, useState } from "react";
import type { Terminal } from "@xterm/xterm";
import { ArrowLeft, EllipsisVertical, FileText, GitGraph, NotebookPen, Plus, RotateCcw, SquareTerminal, Ticket, Trash2 } from "lucide-react";
import { Link, Navigate, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import type { SessionMeta } from "@mojito/shared";
import { StateBadge } from "@/components/StateBadge";
import { useKeyboardUp, useNewSession, useNewTicket } from "@/components/AppShell";
import { SidebarToggle } from "@/components/sidebar/SidebarToggle";
import { AccessoryBar } from "@/components/terminal/AccessoryBar";
import { Composer } from "@/components/terminal/Composer";
import { copyWithToast } from "@/components/terminal/copyWithToast";
import { CopyBuffer } from "@/components/terminal/CopyBuffer";
import { ImageViewer } from "@/components/terminal/ImageViewer";
import { LinkMenu } from "@/components/terminal/LinkMenu";
import { NotesSheet } from "@/components/terminal/NotesSheet";
import { TerminalView } from "@/components/terminal/TerminalView";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useHost } from "@/hooks/useHost";
import { useKeyboardOpen } from "@/hooks/useKeyboardOpen";
import { useKeepNote, useNotes, useRemovingNotes } from "@/hooks/useNotes";
import { useRemoveSession } from "@/hooks/useRemoveSession";
import { useResume } from "@/hooks/useResume";
import { useSessions } from "@/hooks/useSessions";
import { useTickets } from "@/hooks/useTickets";
import { boardHref } from "@/lib/boardReturn";
import { docsHref } from "@/lib/docs/url";
import { canResume, endLook } from "@/lib/endReason";
import { gitHref } from "@/lib/git/url";
import { hostOf } from "@/lib/host";
import { isKept, visibleNotes } from "@/lib/notes";
import { exitAction, pageSession } from "@/lib/peerSession";
import { sessionName } from "@/lib/sidebar";
import { safeHref } from "@/lib/url";
import { attachFiles, uploadAttachments } from "@/lib/terminal/attachments";
import type { PickedLink } from "@/lib/terminal/links";
import { cn } from "@/lib/utils";

/** A peer's session: which machine, as a second line under the title (RIC-642: kept on the title's
 * line, its fixed width pushed the header's actions past a phone's edge). */
type PageHost = { name: string; offline: boolean } | null;

/**
 * The header's left block: who the session is, and — for a peer — on which machine, under it.
 * Both lines truncate; the host line never takes the title's width.
 */
function IdentityBlock({ host, children }: { host: PageHost; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      {children}
      {host && (
        <p className="truncate text-xs text-muted-foreground">
          on {host.name}
          {host.offline && " · offline"}
        </p>
      )}
    </div>
  );
}

/**
 * Who the session is: the ticket (id, live status and title) or `<name> · <project>`, in whatever
 * width the header leaves: the title gives way first, then the status, the id last. A peer's
 * ticket is its title alone: no status, no link (its Linear is not read by this instance).
 */
function Identity({
  session,
  ticket,
}: {
  session: SessionMeta;
  ticket: { title: string; statusName?: string; url?: string } | undefined;
}) {
  if (session.ticket) {
    const href = safeHref(ticket?.url);
    // Never paints over the badge. The id ellipsizes rather than being clipped into another
    // ticket's id (RIC-505 shown as RIC-5); status and title share one truncating span, so their
    // spacing goes with them instead of eating the id's width.
    return (
      <h1 className="flex min-w-0 items-center overflow-hidden text-sm">
        {href ? (
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            className="min-w-0 truncate font-mono font-semibold underline-offset-2 hover:underline"
          >
            {session.ticket}
          </a>
        ) : (
          <span className="min-w-0 truncate font-mono font-semibold">{session.ticket}</span>
        )}
        {ticket && (
          <span className="min-w-0 flex-1 truncate text-muted-foreground">
            {ticket.statusName && <span className="ml-2 text-xs">{ticket.statusName}</span>}
            <span className="ml-2">{ticket.title}</span>
          </span>
        )}
      </h1>
    );
  }
  return (
    <h1 className="min-w-0 truncate text-sm font-medium">
      {sessionName(session)}
      <span className="font-normal text-muted-foreground"> · {session.project ?? "General"}</span>
    </h1>
  );
}

/**
 * `/session/:id`: the header and the terminal. The fixed root is pinned to the visible
 * band (`useKeyboardOpen`) and pays the top safe-area inset itself — not the header, which
 * unmounts while the keyboard is up and would take the terminal back under the clock.
 */
export function TerminalPage() {
  const { id = "" } = useParams();
  const sessions = useSessions();
  const tickets = useTickets();
  const band = useKeyboardOpen();
  useKeyboardUp(band.open);
  const navigate = useNavigate();
  const host = useHost();
  const newTicket = useNewTicket();
  const newSession = useNewSession();
  // The peer's name; null for this instance and for a host not resolved yet (nothing uses it then).
  const hostName = hostOf(host);
  // Keyed by host and id: the route reuses this component when one terminal links to another,
  // and two machines can hold the same id (`mj-RIC-49`).
  const scope = `${hostName ?? ""}\n${id}`;
  const [goneScope, setGoneScope] = useState<string | null>(null);
  const gone = goneScope === scope;
  // The last row of a peer's session this page saw: the snapshot drops it when the session
  // ends or the peer goes offline, and the header must not blank (nor 4404 mean "never was").
  const [known, setKnown] = useState<{ scope: string; session: SessionMeta } | null>(null);
  const peerRow = host.kind === "peer" ? host.peer.sessions.find((s) => s.id === id) : undefined;
  if (peerRow && known?.session !== peerRow) setKnown({ scope, session: peerRow });
  const lastKnown = known?.scope === scope ? known.session : null;
  // The live xterm, handed up by TerminalView, for the accessory bar and its two panels.
  const [term, setTerm] = useState<Terminal | null>(null);
  // At most one panel: both take their room from the terminal's box. Keyed by scope like
  // `goneScope`, so a panel open on one terminal does not follow a link to the next.
  const [panelState, setPanel] = useState<{ scope: string; kind: "compose" | "copy" } | null>(null);
  const panel = panelState?.scope === scope ? panelState.kind : null;
  const togglePanel = (kind: "compose" | "copy") => setPanel(panel === kind ? null : { scope, kind });
  // An image path tapped in the output, shown over the terminal. Keyed by scope, as the panels.
  const [imageState, setImage] = useState<{ scope: string; path: string } | null>(null);
  const image = imageState?.scope === scope ? imageState.path : null;
  // The link last clicked or tapped in the output, and whether its menu is open. Kept once closed,
  // so Keep and Open do not change under the menu while it animates out. Keyed by scope too.
  const [pickedState, setPicked] = useState<{ scope: string; link: PickedLink; open: boolean } | null>(null);
  const picked = pickedState?.scope === scope ? pickedState : null;
  // The notes, for the header's count and Keep's "Kept"; a peer's only while it is online (offline,
  // the relay answers 502).
  const notesReachable = host.kind === "self" || (host.kind === "peer" && host.peer.online);
  const notes = useNotes(hostName, id, notesReachable);
  const removingNotes = useRemovingNotes();
  const noteCount = visibleNotes(notes.data?.notes, removingNotes).length;
  // The notes panel, keyed by scope as the others: a Show from a toast raised on another terminal
  // opens it for that one, so it stays shut here.
  const [notesScope, setNotesScope] = useState<string | null>(null);
  const notesOpen = notesScope === scope;
  const openNotes = () => setNotesScope(scope);
  const keep = useKeepNote(hostName, id, openNotes);

  // Files pasted or dropped on the terminal, or picked from the accessory bar: uploaded, then
  // their paths pasted into claude (attachments.ts). The path at its prompt is the success.
  const attach = (files: File[]) => {
    if (!term || files.length === 0) return;
    const toastId = toast.loading(files.length === 1 ? "Uploading file…" : `Uploading ${files.length} files…`);
    void attachFiles(files, { upload: (fs) => uploadAttachments(hostName, id, fs), paste: (text) => term.paste(text) }).then((r) => {
      if (r.ok) toast.dismiss(toastId);
      else toast.error(r.error, { id: toastId });
    });
  };

  // This instance's list, or — for a peer — its snapshot's row (kept once seen).
  const offline = host.kind === "peer" && !host.peer.online;
  const session = pageSession(host, sessions.data, id, lastKnown) ?? undefined;
  // Resume (this instance only: a peer's ended sessions are not in its snapshot). Clearing
  // `gone` mounts a fresh terminal, which attaches to the session claude is starting again in.
  const resume = useResume(id, () => setGoneScope(null));
  const resumable = hostName === null && session !== undefined && canResume(session);
  // Remove, as on the board's ended row: this instance only (a peer's rows are forgotten on the
  // peer, and the relay carries no DELETE). It goes to the board, where the row is already gone
  // and the toast's Undo still brings it back; the replace keeps Back off a forgotten session.
  const remove = useRemoveSession();
  const removable = hostName === null && session?.state === "ended";
  // A markdown path claude printed opens in its project's docs; General sessions have none.
  const docsProject = session?.project ?? null;
  const openDoc = docsProject
    ? (path: string) => void navigate(docsHref(docsProject, { host: hostName, ticket: session?.ticket, path }))
    : undefined;
  // A link's menu (LinkMenu). Open does what a tap did before the menu: a URL in a new tab, a
  // markdown path in the docs, an image path in the viewer over the terminal.
  const openLink = (link: PickedLink) => {
    if (link.kind === "url") window.open(link.text, "_blank", "noopener,noreferrer");
    else if (link.kind === "doc") openDoc?.(link.text);
    else setImage({ scope, path: link.text });
  };
  // The session's project views, carrying the host and the ticket; General has none.
  const gitTo = session?.project ? gitHref(session.project, { host: hostName, ticket: session.ticket ?? undefined }) : null;
  const docsTo = session?.project ? docsHref(session.project, { host: hostName, ticket: session.ticket }) : null;
  // A peer's ticket is known by its title alone (`ticketTitles`); this instance's by its summary.
  const peerTitle = host.kind === "peer" && session?.ticket ? host.peer.ticketTitles[session.ticket] : undefined;
  const ticket =
    host.kind === "peer"
      ? peerTitle === undefined
        ? undefined
        : { title: peerTitle }
      : session?.ticket
        ? tickets.data?.tickets.find((t) => t.identifier === session.ticket)
        : undefined;

  // A host nobody knows is not found, never this instance's session under that id.
  if (host.kind === "unknown") return <Navigate to={boardHref()} replace />;
  // Unknown only once the list has really answered: a launch navigates here while its
  // refetch is still in flight. A peer's session is not in this list; its terminal is the
  // judge (a 4404 on a session never seen goes to the board, `exitAction`).
  if (host.kind === "self" && sessions.isSuccess && !sessions.isFetching && !session)
    return <Navigate to={boardHref()} replace />;

  return (
    // The bottom inset is the root's to pay only where the accessory bar is not: a fine
    // pointer hides it, and the "terminated" panel never mounts it, touch or not. Where
    // the bar is mounted on a touch screen it pays the inset itself. Never with the
    // keyboard up, whose top edge is then the band's bottom. It starts after a docked sidebar
    // (AppShell): TerminalView's ResizeObserver re-fits once on dock and undock — never while
    // the keyboard is up, when the shell takes a docked sidebar away (`useKeyboardUp`).
    <div
      className={cn(
        "fixed top-0 right-0 left-[var(--dock-width)] flex h-dvh flex-row overscroll-none bg-background pt-[var(--sat)] pr-[var(--sar)] pl-[var(--sal)]",
        !band.open && (gone ? "pb-[var(--sab)]" : "pb-[var(--sab)] pointer-coarse:pb-0"),
      )}
      style={band.rootStyle}
    >
      <main className="flex min-w-0 flex-1 flex-col">
        {!band.open && (
          // Tighter on a phone, as the board's toolbar: the 40px touch targets would clip the ticket id.
          <header className="flex items-center gap-1 border-b px-3 py-2 min-[420px]:gap-2">
            <SidebarToggle />
            <Button asChild variant="ghost" size="sm" className="shrink-0">
              <Link to={boardHref()}>
                <ArrowLeft size={16} /> <span className="max-[480px]:sr-only">Board</span>
              </Link>
            </Button>
            {session || host.kind === "peer" ? (
              <IdentityBlock host={host.kind === "peer" ? { name: host.peer.name, offline } : null}>
                {session ? (
                  <Identity session={session} ticket={ticket} />
                ) : (
                  // Cold load, before the snapshot has the row: the url's id is all there is.
                  <h1 className="min-w-0 truncate font-mono text-sm">{id}</h1>
                )}
              </IdentityBlock>
            ) : (
              <div className="flex-1" />
            )}
            {session?.state === "needs-input" && session.alert && (
              <span className="min-w-0 shrink truncate text-xs text-warning">
                {session.alert}
              </span>
            )}
            {session && <StateBadge state={session.state} endReason={session.endReason} className="shrink-0" />}
            {/* On the ended terminal too, which has no accessory bar: the notes outlive the session. */}
            {host.kind !== "loading" && (
              <Button
                variant="ghost"
                size={noteCount > 0 ? "sm" : "icon-sm"}
                className="shrink-0 gap-1 has-[>svg]:px-2"
                aria-label={noteCount ? `Notes (${noteCount})` : "Notes"}
                title="Notes"
                onClick={openNotes}
              >
                <NotebookPen size={16} />
                {noteCount > 0 && <span className="text-xs text-muted-foreground">{noteCount}</span>}
              </Button>
            )}
            {/* Git, Docs and the two New actions are separate buttons from `sm`; below it they are one ⋮
                menu: a phone header with all of them ran past its right edge (RIC-642). Notes stays a
                button there, its count worth a glance. */}
            {gitTo && (
              <Button asChild variant="ghost" size="icon-sm" className="shrink-0 max-sm:hidden">
                <Link
                  to={gitTo}
                  aria-label={`Git graph of ${docsProject}`}
                  title="Git graph"
                >
                  <GitGraph size={16} />
                </Link>
              </Button>
            )}
            {docsTo && (
              <Button asChild variant="ghost" size="icon-sm" className="shrink-0 max-sm:hidden">
                <Link
                  to={docsTo}
                  aria-label={`Docs of ${docsProject}`}
                  title="Docs"
                >
                  <FileText size={16} />
                </Link>
              </Button>
            )}
            {/* A ticket is created on this instance; the sheet keeps the project only if it maps it. A
                session starts on this session's host and project, both still changeable in its sheet. */}
            <Button
              variant="ghost"
              size="icon-sm"
              className="shrink-0 max-sm:hidden"
              aria-label="New ticket"
              title="New ticket"
              onClick={() => newTicket(session?.project)}
            >
              <Plus size={16} />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              className="shrink-0 max-sm:hidden"
              aria-label="New session"
              title="New session"
              onClick={() => newSession(session?.project, hostName)}
            >
              <SquareTerminal size={16} />
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" className="shrink-0 sm:hidden" aria-label="More">
                  <EllipsisVertical size={16} />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => newTicket(session?.project)}>
                  <Ticket size={16} />
                  New ticket
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => newSession(session?.project, hostName)}>
                  <SquareTerminal size={16} />
                  New session
                </DropdownMenuItem>
                {gitTo && docsTo && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem asChild>
                      <Link to={gitTo}>
                        <GitGraph size={16} />
                        Git graph
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link to={docsTo}>
                        <FileText size={16} />
                        Docs
                      </Link>
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </header>
        )}
        {gone ? (
          // The terminal's own black (`terminalOptions`) in either theme: `dark` scopes the dark
          // tokens here, so its text and buttons are drawn for that black, not for the app's theme.
          <div className="dark flex flex-1 flex-col items-center justify-center gap-3 bg-[#08090a] p-6 text-center text-foreground">
            <p className="text-sm">Session ended</p>
            {session?.endReason && <p className="max-w-sm text-xs text-muted-foreground">{endLook(session.endReason).description}</p>}
            <div className="flex flex-wrap justify-center gap-2">
              {resumable && (
                <Button size="sm" disabled={resume.isPending} onClick={() => resume.mutate()}>
                  <RotateCcw size={16} /> {resume.isPending ? "Resuming…" : "Resume"}
                </Button>
              )}
              <Button asChild variant="secondary" size="sm">
                <Link to={boardHref()}>
                  <ArrowLeft size={16} /> Back to the board
                </Link>
              </Button>
              {removable && session && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    remove(session);
                    navigate(boardHref(), { replace: true });
                  }}
                >
                  <Trash2 size={16} /> Remove
                </Button>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* A host still being resolved has nothing to attach to: no terminal, no socket. */}
            {host.kind !== "loading" && (
              <TerminalView
                host={hostName}
                sessionId={id}
                keyboardOpen={band.open}
                onExit={() => {
                  if (exitAction(hostName, lastKnown !== null) === "ended") setGoneScope(scope);
                  else navigate(boardHref(), { replace: true });
                }}
                onReady={setTerm}
                onFiles={attach}
                docLinks={openDoc !== undefined}
                onLink={(link) => setPicked({ scope, link, open: true })}
                onKeepText={notesReachable ? keep.mutate : undefined}
              />
            )}
            <LinkMenu
              link={picked?.open ? picked.link : null}
              kept={picked !== null && isKept(visibleNotes(notes.data?.notes, removingNotes), picked.link.kind, picked.link.text)}
              canOpen={picked?.link.kind !== "doc" || openDoc !== undefined}
              onOpen={() => picked && openLink(picked.link)}
              onKeep={() => picked && keep.mutate({ kind: picked.link.kind, text: picked.link.text })}
              onKeepAndOpen={() => {
                if (!picked) return;
                // The keep is only queued here, so the open still runs inside the user's gesture (a new
                // tab); queued first, it survives a doc link's navigation away from this page.
                keep.mutate({ kind: picked.link.kind, text: picked.link.text });
                openLink(picked.link);
              }}
              onCopy={() => picked && copyWithToast(picked.link.text)}
              onClose={() => setPicked((s) => s && { ...s, open: false })}
              onFocusTerminal={() => term?.focus()}
            />
            {term && panel === "compose" && <Composer term={term} onClose={() => setPanel(null)} onAttach={attach} />}
            {term && panel === "copy" && <CopyBuffer term={term} onClose={() => setPanel(null)} />}
            <AccessoryBar
              term={term}
              keyboardOpen={band.open}
              onCompose={() => togglePanel("compose")}
              onAttach={attach}
              onCopy={() => togglePanel("copy")}
            />
          </>
        )}
        {/* Both outside the header, which unmounts while the keyboard is up, and outside the live
            branch: an image note opens over the "Session ended" panel too. */}
        {host.kind !== "loading" && (
          <NotesSheet
            host={hostName}
            sessionId={id}
            open={notesOpen}
            onOpenChange={(open) => setNotesScope(open ? scope : null)}
            offline={!notesReachable}
            openDoc={openDoc}
            openImage={(path) => setImage({ scope, path })}
          />
        )}
        {image && (
          <ImageViewer key={image} host={hostName} sessionId={id} path={image} onClose={() => setImage(null)} />
        )}
      </main>
    </div>
  );
}
