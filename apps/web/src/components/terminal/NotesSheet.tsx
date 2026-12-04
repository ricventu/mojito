import { useRef, useState } from "react";
import { Copy, ExternalLink, FileText, ImageIcon, Loader2, StickyNote, Trash2, X } from "lucide-react";
import { NOTE_MAX_CHARS, type SessionNote } from "@mojito/shared";
import { copyWithToast } from "@/components/terminal/copyWithToast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { useKeepNote, useNotes, useRemoveNote, useRemovingNotes } from "@/hooks/useNotes";
import { noteHref, notesError, visibleNotes } from "@/lib/notes";

interface Props {
  /** The peer the session lives on; null is this instance. */
  host: string | null;
  sessionId: string;
  open: boolean;
  onOpenChange(open: boolean): void;
  /** The peer is offline: nothing is asked (the relay would answer 502), nothing can be added. */
  offline: boolean;
  /** A doc note opens the docs viewer; absent (a General session), it is plain text. */
  openDoc?: (path: string) => void;
  /** An image note opens the image viewer over the terminal. */
  openImage(path: string): void;
}

const KIND_ICON = { url: ExternalLink, doc: FileText, image: ImageIcon, text: StickyNote } as const;

/** A note's body: what it opens, or its text. Nothing but an http(s) url becomes an `href`. */
function NoteContent({ note, openDoc, openImage }: { note: SessionNote; openDoc?: (path: string) => void; openImage(path: string): void }) {
  const link = "min-w-0 text-left text-sm break-all underline-offset-2 hover:underline";
  const href = noteHref(note);
  if (href)
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={link}>
        {note.text}
      </a>
    );
  if (note.kind === "doc" && openDoc)
    return (
      <button type="button" className={`${link} font-mono`} onClick={() => openDoc(note.text)}>
        {note.text}
      </button>
    );
  if (note.kind === "image")
    return (
      <button type="button" className={`${link} font-mono`} onClick={() => openImage(note.text)}>
        {note.text}
      </button>
    );
  return (
    <p className={note.kind === "text" ? "min-w-0 text-sm whitespace-pre-wrap break-words select-text" : "min-w-0 font-mono text-sm break-all select-text"}>
      {note.text}
    </p>
  );
}

/**
 * The session's notes, in a sheet over the terminal: it overlays it, so the pty keeps its size. A
 * one-line field keeps a text note; each note opens what it names, and has Copy and Remove (a 3 s
 * Undo). Read again each time it opens: a peer's session hears of no change otherwise.
 */
export function NotesSheet({ host, sessionId, open, onOpenChange, offline, openDoc, openImage }: Props) {
  // Enabled only while open: turning it on fetches again (the notes are always stale), the panel's re-read.
  const notes = useNotes(host, sessionId, open && !offline);
  const removing = useRemovingNotes();
  const keep = useKeepNote(host, sessionId, () => onOpenChange(true), { quietKept: true });
  const remove = useRemoveNote(host, sessionId);
  const [draft, setDraft] = useState("");
  // An image note hands the focus to the image viewer: closing must not take it back to the header.
  const handedOff = useRef(false);
  const shown = visibleNotes(notes.data?.notes, removing);
  const text = draft.trim();

  const add = () => {
    if (!text || keep.isPending || offline) return;
    keep.mutate({ kind: "text", text }, { onSuccess: () => setDraft("") });
  };
  const viewImage = (path: string) => {
    handedOff.current = true;
    onOpenChange(false);
    openImage(path);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        showCloseButton={false}
        className="w-full gap-0 pt-[var(--sat)] pr-[var(--sar)] pb-[var(--sab)] sm:max-w-sm"
        onCloseAutoFocus={(e) => {
          if (!handedOff.current) return;
          handedOff.current = false;
          e.preventDefault();
        }}
        // A tap on a toast (a Remove's Undo) is no tap outside: the panel stays open under it.
        onInteractOutside={(e) => {
          const target = e.target instanceof Element ? e.target : null;
          if (target?.closest("[data-sonner-toaster]")) e.preventDefault();
        }}
      >
        <div className="flex shrink-0 items-center gap-2 py-2 pr-2 pl-4">
          <SheetTitle className="min-w-0 flex-1">Notes</SheetTitle>
          <SheetDescription className="sr-only">Links, documents, images and text kept from this session.</SheetDescription>
          <SheetClose asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Close">
              <X size={16} />
            </Button>
          </SheetClose>
        </div>
        <form
          className="flex shrink-0 gap-2 border-b px-4 pb-3"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={NOTE_MAX_CHARS}
            disabled={offline}
            placeholder="Write a note"
            aria-label="New note"
          />
          <Button type="submit" disabled={!text || keep.isPending || offline}>
            Add
          </Button>
        </form>
        {offline ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">{host} is offline</p>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto">
            {notes.isError && (
              <p className="px-4 pt-3 text-sm wrap-anywhere text-muted-foreground">
                {notesError(notes.error, host)}
                {" · "}
                <button
                  type="button"
                  className="underline underline-offset-2 disabled:opacity-50"
                  disabled={notes.isFetching}
                  onClick={() => void notes.refetch()}
                >
                  Retry
                </button>
              </p>
            )}
            {notes.isPending && notes.isFetching ? (
              <Loader2 size={20} className="mx-auto my-8 animate-spin text-muted-foreground" aria-label="Loading" />
            ) : (
              notes.isSuccess &&
              shown.length === 0 && (
                <p className="px-4 py-6 text-sm text-muted-foreground">
                  Tap a link in the terminal and choose Keep, or write a note above.
                </p>
              )
            )}
            <ul className="flex flex-col">
              {shown.map((note) => {
                const Icon = KIND_ICON[note.kind];
                return (
                  <li key={note.id} className="flex items-start gap-2 border-b py-2 pr-2 pl-4">
                    <Icon size={16} className="mt-2 shrink-0 text-muted-foreground" aria-hidden />
                    {/* Padded to the 32px buttons beside it, so a one-line note sits on their middle. */}
                    <div className="flex min-w-0 flex-1 py-1.5">
                      <NoteContent note={note} openDoc={openDoc} openImage={viewImage} />
                    </div>
                    <Button variant="ghost" size="icon-sm" aria-label="Copy note" onClick={() => copyWithToast(note.text)}>
                      <Copy size={16} />
                    </Button>
                    <Button variant="ghost" size="icon-sm" aria-label="Remove note" onClick={() => remove(note)}>
                      <Trash2 size={16} />
                    </Button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
