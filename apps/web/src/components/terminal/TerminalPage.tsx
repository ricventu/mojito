import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Terminal } from "@xterm/xterm";
import { ArrowLeft, EllipsisVertical, FileText, GitGraph, NotebookPen, PanelLeft, Plus, RotateCcw, SquareTerminal, Trash2 } from "lucide-react";
import { Link, Navigate, useNavigate, useOutletContext, useParams } from "react-router";
import { toast } from "sonner";
import type { SessionMeta } from "@mojito/shared";
import { StateBadge } from "@/components/StateBadge";
import { StatusGlyph } from "@/components/StatusGlyph";
import type { WorkspaceContext } from "@/components/workspace/Workspace";
import { useNewSession, useNewTicket } from "@/components/AppShell";
import { QuickPromptSheet } from "@/components/QuickPromptSheet";
import { AccessoryBar } from "@/components/terminal/AccessoryBar";
import { AttachmentPreview } from "@/components/terminal/AttachmentPreview";
import { Composer, type ComposerHandle } from "@/components/terminal/Composer";
import { copyWithToast } from "@/components/terminal/copyWithToast";
import { CopySheet } from "@/components/terminal/CopySheet";
import { ImageViewer } from "@/components/terminal/ImageViewer";
import { LinkMenu } from "@/components/terminal/LinkMenu";
import { NotesSheet } from "@/components/terminal/NotesSheet";
import { QuickPromptsMenu } from "@/components/terminal/QuickPromptsMenu";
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
import { usePeers } from "@/hooks/usePeers";
import { useRemoveSession } from "@/hooks/useRemoveSession";
import { useResume } from "@/hooks/useResume";
import { useSessions } from "@/hooks/useSessions";
import { useTickets } from "@/hooks/useTickets";
import { useWaiting } from "@/hooks/useWaiting";
import { boardHref } from "@/lib/boardReturn";
import { sessionDocsHref } from "@/lib/docs/url";
import { canResume, endLook } from "@/lib/endReason";
import { sessionGitHref } from "@/lib/git/url";
import { hostOf } from "@/lib/host";
import { isKept, visibleNotes } from "@/lib/notes";
import { othersWaiting } from "@/lib/peers";
import { exitAction, pageSession, peerRow } from "@/lib/peerSession";
import { dotSaysState } from "@/lib/sessionState";
import { quickPromptPrefill, type Prefill } from "@/lib/quickPrompts";
import { publishTerminalHeader } from "@/lib/publishHeight";
import { sessionName } from "@/lib/sidebar";
import { slide } from "@/lib/slide";
import { ticketHref } from "@/lib/ticketHref";
import { attachFiles, previewHandle, uploadAttachments } from "@/lib/terminal/attachments";
import { readClaudeInput } from "@/lib/terminal/claudeInput";
import type { PickedLink } from "@/lib/terminal/links";
import { cn } from "@/lib/utils";

/** Names each attachment's toast; never repeated, as sonner remembers the ids it dismissed. */
let attachmentCount = 0;

/**
 * Who the session is: the ticket (a link to its page, its status, its title) or its name, in whatever width the
 * header leaves: the title gives way, never the id. A peer's ticket is its title alone: no status, no
 * link (its Linear is not read by this instance).
 */
function Identity({
  session,
  ticket,
}: {
  session: SessionMeta;
  ticket: { title: string; statusName?: string } | undefined;
}) {
  if (!session.ticket) return <h1 className="min-w-0 truncate text-sm font-medium">{sessionName(session)}</h1>;
  const id = <span className="tabular-nums">{session.ticket}</span>;
  return (
    <h1 className="flex min-w-0 items-center gap-2 text-sm font-medium">
      {ticket?.statusName ? (
        <Link
          to={ticketHref(session.ticket)}
          replace
          title={`${session.ticket}, ${ticket.statusName}: open the ticket`}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-focus"
        >
          <StatusGlyph status={ticket.statusName} /> {id}
        </Link>
      ) : (
        <span className="shrink-0">{id}</span>
      )}
      {ticket && <span className="min-w-0 truncate font-normal text-muted-foreground">{ticket.title}</span>}
    </h1>
  );
}

/**
 * `/session/:id`: the header and the terminal. The fixed root is pinned to the visible
 * band (`useKeyboardOpen`) and pays the top safe-area inset itself, as
 * padding — not the header, which unmounts while the keyboard is up and would take the terminal
 * back under the clock.
 */
export function TerminalPage() {
  const { id = "" } = useParams();
  const sessions = useSessions();
  const tickets = useTickets();
  const band = useKeyboardOpen();
  const { listHidden, showList } = useOutletContext<WorkspaceContext>();
  const navigate = useNavigate();
  const host = useHost();
  const newTicket = useNewTicket();
  const newSession = useNewSession();
  // The peer's name; null for this instance and for a host not resolved yet (nothing uses it then).
  const hostName = hostOf(host);
  const peersAnswer = usePeers().data;
  const peers = peersAnswer?.peers ?? [];
  // Another session asking for the human shows in the list beside; where there is none, Home carries a dot.
  const elsewhere = othersWaiting(useWaiting(), { host: hostName, id }).length;
  // Keyed by host and id: the route reuses this component when one terminal links to another,
  // and two machines can hold the same id (`mj-RIC-49`).
  const scope = `${hostName ?? ""}\n${id}`;
  const [goneScope, setGoneScope] = useState<string | null>(null);
  const gone = goneScope === scope;
  // The last row of a peer's session this page saw: the snapshot drops it when the peer goes
  // offline, and the header must not blank (nor 4404 mean "never was").
  const [known, setKnown] = useState<{ scope: string; session: SessionMeta } | null>(null);
  const seen = host.kind === "peer" ? peerRow(host.peer, id) : undefined;
  if (seen && known?.session !== seen) setKnown({ scope, session: seen });
  const lastKnown = known?.scope === scope ? known.session : null;
  // The live xterm, handed up by TerminalView, for the accessory bar, the composer and Copy.
  const [term, setTerm] = useState<Terminal | null>(null);
  // The composer takes its room from the terminal's box; Copy is a sheet over it, so the pty keeps its
  // size and an open composer its draft. Both keyed by scope like `goneScope`: open on one terminal,
  // they do not follow a link to the next.
  const [composeScope, setComposeScope] = useState<string | null>(null);
  const composing = composeScope === scope;
  const [copyScope, setCopyScope] = useState<string | null>(null);
  const composer = useRef<ComposerHandle>(null);
  // The quick prompts (RIC-660), in the header or in the touch bar. A pick is inserted, never sent: into
  // the composer's draft while it is open, else as a paste, with a space after it so pieces chain (none
  // before it: what is already typed in claude can only be read off the screen, not relied on here).
  const focusInput = () => {
    if (composer.current) composer.current.focus();
    // On a touch screen focusing the terminal would raise the keyboard.
    else if (window.matchMedia("(pointer: fine)").matches) term?.focus();
  };
  // Add's form, with the text found when it was tapped: neither the draft nor claude's input changes.
  // Keyed by scope as the panels.
  const [adding, setAdding] = useState<{ scope: string; prefill: Prefill } | null>(null);
  const quickPrompts = (place: "header" | "bar") => (
    <QuickPromptsMenu
      place={place}
      disabled={!term}
      project={session?.project ?? null}
      onPick={(text) => {
        if (composer.current) composer.current.insert(text);
        else term?.paste(`${text} `);
      }}
      onAdd={() =>
        setAdding({
          scope,
          prefill: quickPromptPrefill(composer.current?.draft() ?? null, term && readClaudeInput(term.buffer.active, term.cols)),
        })
      }
      onClosed={focusInput}
    />
  );
  // An image path tapped in the output, or a file just attached, shown over the terminal. Keyed by
  // scope, as the panels.
  const [imageState, setImage] = useState<{ scope: string; source: string | File } | null>(null);
  const image = imageState?.scope === scope ? imageState.source : null;
  // The link last clicked or tapped in the output, and whether its menu is open. Kept once closed,
  // so Keep and Open do not change under the menu while it animates out. Keyed by scope too.
  const [pickedState, setPicked] = useState<{ scope: string; link: PickedLink; open: boolean } | null>(null);
  const picked = pickedState?.scope === scope ? pickedState : null;
  // What the relay can be asked: a peer's notes, Resume and Remove only while it is online (offline, it
  // answers 502).
  const reachable = host.kind === "self" || (host.kind === "peer" && host.peer.online);
  // The notes, for the header's count and Keep's "Kept".
  const notes = useNotes(hostName, id, reachable);
  const removingNotes = useRemovingNotes();
  const noteCount = visibleNotes(notes.data?.notes, removingNotes).length;
  // The notes panel, keyed by scope as the others: a Show from a toast raised on another terminal
  // opens it for that one, so it stays shut here.
  const [notesScope, setNotesScope] = useState<string | null>(null);
  const notesOpen = notesScope === scope;
  const openNotes = () => setNotesScope(scope);
  const keep = useKeepNote(hostName, id, openNotes);

  // The toasts are fixed outside this page's root, which follows the visible band: their top follows
  // it through this (App.tsx), or the keyboard's scroll would leave them above the screen.
  useLayoutEffect(() => {
    document.documentElement.style.setProperty("--band-top", `${band.top}px`);
    return () => void document.documentElement.style.removeProperty("--band-top");
  }, [band.top]);

  // The previews on screen go with the terminal they belong to.
  const previews = useRef(new Set<ReturnType<typeof previewHandle>>());
  useEffect(() => {
    const open = previews.current;
    return () => {
      for (const preview of open) preview.close();
      open.clear();
    };
  }, [scope]);

  // Files pasted or dropped on the terminal, or picked from the accessory bar: uploaded, then
  // their paths pasted into claude (attachments.ts). A toast shows what they are meanwhile, and for
  // a moment after: claude's `[Image #1]` does not say which image it took.
  const attach = (files: File[]) => {
    if (!term || files.length === 0) return;
    const toastId = `attachment-${++attachmentCount}`;
    const gone = () => {
      preview.closed();
      previews.current.delete(preview);
    };
    const preview = previewHandle({
      show: (status) =>
        toast.custom(
          () => (
            <AttachmentPreview
              files={files}
              status={status}
              // Toasts are drawn above every sheet, and a press on one closes the sheet under it: no
              // preview stays open with the viewer.
              onOpen={(file) => {
                for (const shown of previews.current) shown.close();
                setImage({ scope, source: file });
              }}
              onClose={preview.close}
            />
          ),
          {
            id: toastId,
            position: "top-center",
            duration: status === "uploading" ? Infinity : 6000,
            onDismiss: gone,
            onAutoClose: gone,
          },
        ),
      dismiss: () => toast.dismiss(toastId),
    });
    previews.current.add(preview);
    void attachFiles(files, {
      upload: (fs) => uploadAttachments(hostName, id, fs),
      paste: (text) => term.paste(text),
      onStatus: preview.status,
    }).then((r) => {
      if (r.ok) return;
      // A toast of its own: under the preview's id, sonner would keep drawing the preview.
      preview.close();
      previews.current.delete(preview);
      toast.error(r.error);
    });
  };

  // This instance's list, or — for a peer — its snapshot's row (kept once seen).
  const session = pageSession(host, sessions.data, id, lastKnown) ?? undefined;
  // Resume, on the session's own node. Clearing `gone` mounts a fresh terminal, which attaches to
  // the session claude is starting again in.
  const resume = useResume(hostName, id, () => setGoneScope(null));
  const resumable = reachable && session !== undefined && canResume(session);
  // Remove, as on Home's ended row. It goes to Home, where the row is already gone and the toast's
  // Undo still brings it back; the replace keeps Back off a forgotten session.
  const remove = useRemoveSession();
  const removable = reachable && session?.state === "ended";
  // A markdown path claude printed opens in its project's docs; General sessions have none.
  const openDoc = session?.project
    ? (path: string) => {
        const href = sessionDocsHref(session, hostName, path);
        if (href) void navigate(href);
      }
    : undefined;
  // A link's menu (LinkMenu). Open does what a tap did before the menu: a URL in a new tab, a
  // markdown path in the docs, an image path in the viewer over the terminal.
  const openLink = (link: PickedLink) => {
    if (link.kind === "url") window.open(link.text, "_blank", "noopener,noreferrer");
    else if (link.kind === "doc") openDoc?.(link.text);
    else setImage({ scope, source: link.text });
  };
  // The session's project views, carrying the host and the ticket, or its worktree's branch; General has none.
  const gitTo = session ? sessionGitHref(session, hostName) : null;
  const docsTo = session ? sessionDocsHref(session, hostName) : null;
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

  // The line under the title. A machine is named only where there is more than one.
  const machine =
    host.kind === "peer" ? `${host.peer.name}${host.peer.online ? "" : ", offline"}` : peersAnswer && peers.length > 0 ? peersAnswer.self : null;
  // Working and Your turn are not said here: the terminal below shows what claude is doing, and the word
  // could contradict it (a fresh session at its prompt, a turn over with a shell still at work).
  const stated = session && !dotSaysState(session) ? session : undefined;
  const where = [session && (session.project ?? "General"), machine].filter(Boolean).join(", ");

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
    // keyboard up, whose top edge is then the band's bottom. It starts after the rail and the
    // list (`--dock-width`), or over them with the keyboard up (`data-keyboard-up`): TerminalView's
    // ResizeObserver re-fits once as the list is hidden or shown.
    <>
      <div
        className={cn(
          "fixed top-0 right-0 left-[var(--dock-width)] flex h-dvh flex-row overscroll-none bg-background pt-[var(--sat)] pr-[var(--sar)] pl-[var(--sal)]",
          band.open && "z-30",
          !band.open && (gone ? "pb-[var(--sab)]" : "pb-[var(--sab)] pointer-coarse:pb-0"),
        )}
        data-keyboard-up={band.open ? "" : undefined}
        style={band.rootStyle}
      >
        <main className="flex min-w-0 flex-1 flex-col">
          {!band.open && (
            // Tighter on a phone: the 40px touch targets would clip the title.
            <header ref={publishTerminalHeader} className="flex h-12 shrink-0 items-center gap-1 border-b pr-2 pl-2 max-lg:h-14 lg:pl-5">
              {listHidden && (
                <Button variant="ghost" size="icon-sm" className="-ml-2 shrink-0 text-muted-foreground max-lg:hidden" aria-label="Show the list" onClick={showList}>
                  <PanelLeft />
                </Button>
              )}
              <Button asChild variant="ghost" size="icon-sm" className="relative shrink-0 lg:hidden" aria-label="Home">
                <Link to={boardHref()} viewTransition onClick={() => slide("out")}>
                  <ArrowLeft />
                  {elsewhere > 0 && (
                    <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-attention">
                      <span className="sr-only">, another session needs you</span>
                    </span>
                  )}
                </Link>
              </Button>
              <div className="flex min-w-0 flex-1 flex-col">
                {session ? (
                  <Identity session={session} ticket={ticket} />
                ) : (
                  // Cold load, before the list or the snapshot has the row: the url's id is all there is.
                  host.kind === "peer" && <h1 className="min-w-0 truncate font-mono text-sm">{id}</h1>
                )}
                {(where || session) && (
                  <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
                    <span className="min-w-0 truncate">{where}</span>
                    {stated && <StateBadge session={stated} className="shrink-0 lg:hidden" />}
                    {/* Beside the title a whole question left it no room. Narrower than `xl` it would be a word or
                      two: the terminal below says it whole. */}
                    {session?.state === "needs-input" && session.alert && (
                      <span title={session.alert} className="min-w-0 flex-1 truncate text-warning max-xl:hidden">
                        {session.alert}
                      </span>
                    )}
                  </div>
                )}
              </div>
              {stated && <StateBadge session={stated} className="shrink-0 max-lg:hidden" />}
              {/* Claude only: they are prompts. Not on the ended terminal, which takes no input. */}
              {!gone && session?.kind !== "shell" && quickPrompts("header")}
              {/* On the ended terminal too, which has no accessory bar: the notes outlive the session. */}
              {host.kind !== "loading" && (
                <Button
                  variant="ghost"
                  size="sm"
                  className={cn("shrink-0 max-xl:px-2", !noteCount && "max-xl:w-8 pointer-coarse:max-xl:w-10")}
                  aria-label={noteCount ? `Notes (${noteCount})` : "Notes"}
                  title={noteCount ? `Notes (${noteCount})` : "Notes"}
                  onClick={openNotes}
                >
                  <NotebookPen size={16} />
                  <span className="max-xl:hidden">Notes</span>
                  {noteCount > 0 && <span className="text-xs text-muted-foreground tabular-nums">{noteCount}</span>}
                </Button>
              )}
              {gitTo && (
                <Button asChild variant="ghost" size="sm" className="shrink-0 max-xl:w-8 max-xl:px-0! max-lg:hidden">
                  <Link to={gitTo} title="Git graph" aria-label="Git graph">
                    <GitGraph size={16} /> <span className="max-xl:hidden">Git</span>
                  </Link>
                </Button>
              )}
              {docsTo && (
                <Button asChild variant="ghost" size="sm" className="shrink-0 max-xl:w-8 max-xl:px-0! max-lg:hidden">
                  <Link to={docsTo} title="Docs" aria-label="Docs">
                    <FileText size={16} /> <span className="max-xl:hidden">Docs</span>
                  </Link>
                </Button>
              )}
              {/* Below `lg`, without the rail, the rest is one menu: a phone header with all of it ran
                  past its right edge (RIC-642). Notes stays a button there, its count worth a glance.
                  A ticket is created on this instance; a session starts on this one's host and
                  project, both still changeable in its sheet. */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon-sm" className="shrink-0 lg:hidden" aria-label="More">
                    <EllipsisVertical size={16} />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {gitTo && docsTo && (
                    <>
                      <DropdownMenuItem asChild>
                        <Link to={gitTo}>
                          <GitGraph size={16} /> Git graph
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem asChild>
                        <Link to={docsTo}>
                          <FileText size={16} /> Docs
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                    </>
                  )}
                  <DropdownMenuItem onSelect={() => newTicket(session?.project)}>
                    <Plus size={16} /> New ticket
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => newSession(session?.project, hostName)}>
                    <SquareTerminal size={16} /> New session
                  </DropdownMenuItem>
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
                    <ArrowLeft size={16} /> Back to Home
                  </Link>
                </Button>
                {removable && session && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      remove({ ...session, host: hostName ?? undefined });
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
                  onKeepText={reachable ? keep.mutate : undefined}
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
              {term && composing && <Composer ref={composer} term={term} onClose={() => setComposeScope(null)} onAttach={attach} />}
              {term && (
                <CopySheet
                  host={hostName}
                  sessionId={id}
                  shell={session?.kind === "shell"}
                  offline={!reachable}
                  term={term}
                  open={copyScope === scope}
                  onOpenChange={(open) => setCopyScope(open ? scope : null)}
                />
              )}
              <AccessoryBar
                term={term}
                keyboardOpen={band.open}
                onCompose={() => setComposeScope(composing ? null : scope)}
                quickPrompts={session?.kind === "shell" ? null : quickPrompts("bar")}
                onAttach={attach}
                onCopy={() => setCopyScope(scope)}
              />
            </>
          )}
          {/* All outside the header, which unmounts while the keyboard is up, and outside the live
              branch: an image note opens over the "Session ended" panel too, and a session that ends
              must not take a half-written quick prompt with it. */}
          {adding?.scope === scope && (
            <QuickPromptSheet
              prompt={null}
              prefill={adding.prefill}
              project={session?.project}
              onClose={() => setAdding(null)}
              onClosed={focusInput}
            />
          )}
          {host.kind !== "loading" && (
            <NotesSheet
              host={hostName}
              sessionId={id}
              open={notesOpen}
              onOpenChange={(open) => setNotesScope(open ? scope : null)}
              offline={!reachable}
              openDoc={openDoc}
              openImage={(path) => setImage({ scope, source: path })}
            />
          )}
          {image && (
            <ImageViewer
              key={typeof image === "string" ? image : image.name}
              host={hostName}
              sessionId={id}
              source={image}
              onClose={() => setImage(null)}
            />
          )}
        </main>
      </div>
    </>
  );
}
