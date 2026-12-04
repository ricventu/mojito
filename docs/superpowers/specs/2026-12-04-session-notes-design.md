# Session notes — design

Date: 2026-12-04. No ticket yet.

## Intent

While a session runs, claude prints things the human needs again **later in the same
session**: a PR or preview URL, a spec path, a screenshot, a command, a decision. Today getting
one back means scrolling the terminal, which is clumsy on a phone and only replays 200 lines on
reattach, or asking claude again. Session notes are a small list kept with the session. One tap on
something claude printed keeps it, and a free-text line keeps anything else.

## Goals

- Keep a URL, markdown path or image path the terminal already recognises with **one tap and no
  text selection**: the tap that today opens it offers *Open / Keep / Copy*.
- Keep a free-text line (typed or pasted) in the same list.
- Find them again from the terminal header on any device, a peer's session included, and act on
  them: open a URL, open a doc in the viewer, view an image, copy.
- Notes outlive the session's end, so a Resume finds them, and are deleted with the row.

## Non-goals

- Notes across sessions, per ticket or per project. The human's need is the same session.
- Writing notes to Linear.
- claude writing notes itself (approach 3, rejected below).
- Editing a note. Delete it and keep it again.
- Search, tags, ordering by hand.

## Anti-goals

- A tap on a link that used to open it now opening nothing. *Open* is always the first item.
- Resizing the pty to show the notes. The panel overlays the terminal, as the image viewer does.
- A note pad that competes with the Composer. The Composer sends text to claude, notes keep text
  for the human.

## Approaches

1. **Free-text pad only.** You type or paste each note. It is the simplest, but it leaves the real
   pain in place: getting text out of the terminal on a phone.
2. **Pad plus one tap on what the terminal recognises (picked).** The link provider that already
   finds URLs, `.md` paths and image paths (`lib/terminal/links.ts`) offers *Keep* on them. The cost
   is one extra tap to open a link.
3. **claude records notes** through a tool Mojito gives it. The human chooses nothing, and it needs
   a standing instruction in every prompt. Rejected.

## Design

### Server

- **Table** `session_notes` (migration 009): `id TEXT PRIMARY KEY` (`note-<hex8>`), `session_id
  TEXT NOT NULL`, `kind TEXT NOT NULL` (`url | doc | image | text`), `text TEXT NOT NULL`,
  `created_at TEXT NOT NULL`, with an index on `session_id`. It is a table rather than a settings
  key or a JSON column, so two devices adding at once never overwrite each other.
- **Routes** (`http/routes/notes.ts`). GET and POST only, because the relay carries no DELETE:
  - `GET /api/sessions/:id/notes` returns `{notes: SessionNote[]}`, newest first. An unknown
    session is a 404.
  - `POST /api/sessions/:id/notes` takes `NoteBody {kind, text}`. A new note answers 201
    `{note}`. The same `kind` and `text` already kept in the session answers 200
    `{note, existing: true}`, with no duplicate. The text is trimmed: 1 to 2048 characters, the
    same as the terminal link's `MAX_CHARS`, and no NUL. A session holds at most 200 notes (409
    beyond). A session in any state takes notes, ended included.
  - `POST /api/sessions/:id/notes/:noteId/remove` answers `{ok: true}`, an unknown note too, as
    the schedules' remove does. A malformed note id is a 400.
- **Each session has its own notes, never inherited.** Ids are reused: relaunching a ticket reuses
  `mj-<TICKET>`, and every run of Clean, of a command (the scheduler's and a peer's forwarded runs
  too) and of the git resolve session reuses its fixed id. `insert` is `INSERT OR REPLACE` over the
  ended row. So every **fresh** launch path (`launch.ts`: ticket, free/command/Clean, git resolve)
  deletes the id's notes when it records the session and emits `notes.changed`. **Resume** records
  through the same `record`, but it is the same conversation continued, so it keeps them. Tests pin
  both: a relaunch starts empty, a resume keeps its notes.
- **Session delete** (`DELETE /api/sessions/:id`, ended only) deletes the session's notes with its
  row.
- **Event** `notes.changed {sessionId}` on every add and remove. `PeerLink` ignores it, since a
  peer's snapshot carries no notes.
- **Relay table**: the three routes are added, so a peer's session keeps its notes on the peer
  (the session's host), as its images do.
- **Shared**: `SessionNote {id, sessionId, kind, text, createdAt}`, `NoteKind`, `NOTE_MAX_CHARS`,
  `NOTES_MAX`, `isNoteId`. `NoteBody` lives in `noteSchemas.ts`, apart from what the board
  imports, so the board's eager chunk carries no zod.

### Web

- **Link menu**. A click or tap on a terminal link opens a small menu at the pointer, instead of
  acting at once:
  - **Open**, focused. It is the action of today: a URL opens in a new tab, a doc in the docs
    viewer, an image in the image viewer.
  - **Keep**. It reads "Kept" and is disabled when the note already exists. A toast confirms with
    "Show", which opens the panel.
  - **Copy**, to the clipboard.

  `terminalLinkProvider`'s `activate` passes the found link and the pointer position to a single
  handler, and the menu is a Radix dropdown on a virtual anchor at that point. Escape and a pick
  give focus back to the terminal. The menu applies on every pointer, desktop too, so a link
  behaves the same everywhere (see the calls).
- **Header button** (`NotebookPen`, labelled "Notes") with the count when there are any. It shows on
  the live and on the ended terminal, for local and peer sessions alike, and opens the panel.
- **Notes panel**: a right `Sheet` overlay (`w-full sm:max-w-sm`) with its own ✕ (the safe-area
  rule). Its parts:
  - At the top, a one-line field. Enter or "Add" keeps it as a `text` note.
  - Below it, the notes, newest first. A `url` is a link that opens a new tab. A `doc` opens the
    docs viewer. An `image` opens the image viewer over the terminal. A `text` note is
    `whitespace-pre-wrap`, selectable.
  - Every row has Copy and Remove. Remove hides the row at once and writes after a 3 s Undo
    toast, using the pattern of `lib/deferred.ts` that the session Remove and the quick Done use.
  - With no notes, a short hint: "Tap a link in the terminal and choose Keep, or write a note
    above."
- **Data**: `hooks/useNotes.ts`, one query per host and session (`noteKeys`), addressed through
  `hostApi`. `notes.changed` for a local session invalidates it. A peer's session re-reads on
  opening the panel and after each of its own writes. A peer whose catch-all 404 answers reads
  "runs an older Mojito", in the panel and in Keep's toast.
- Pure logic (dedupe check, the kind from a found link, the empty and older-peer states) goes in
  `src/lib/notes.ts` with node tests.

## Calls made for the human to check

- The menu applies on desktop too, not only on touch. It costs one click to open a link, in
  exchange for one behaviour everywhere. The alternative is a click that opens and a modifier that
  keeps, which nobody would find.
- *Copy* sits in the link menu and on each note: copying out of the terminal on a phone is the same
  pain.
- The notes button sits in the header at every width, because the ended terminal has no accessory
  bar. On a 375px phone the session's name truncates a little more.
- Newest first, no editing, 200 per session, 2048 characters each.
- A note already kept is not added twice.
- On the ended terminal an image note opens the image viewer over the "Session ended" panel (today
  it is mounted only in the live branch of `TerminalPage`).
- The notes routes' 404 for an unknown session says `unknown session: <id>`, never the bare
  catch-all's "not found", so the web tells it apart from an older peer (as `commandRunError` does).
- The header count is read when the terminal opens, for a peer's session too.

## Left to the builder

- The icon, the copy wording and the badge style, within the board's tokens.
- The query key's place (inside `qk` or beside it like `gitKeys`) and the panel's exact layout.
- Tests at the usual seams: the migration, the routes (dedupe, caps, 404, delete with the row),
  the relay table, and `lib/notes.ts`.
- A line in `CLAUDE.md` for the feature (Server and Web), in the house style.

## Addendum (2026-12-04): keep a selection, desktop

After trying the branch, the human asked to keep **any selected text**, not only links. Approved
for the desktop now; the phone's half (a Keep button in the "Copy text" panel) is set aside.

- Both desktop selections already end in `copyWithToast` (`TerminalView`): claude's own (a plain
  drag, sent as an OSC 52) and xterm's Shift/Option one (copied on release). Its "Copied" toast
  gains a **Keep** action, which keeps the selection as a note through `useKeepNote` (so the usual
  "Kept · Show" / "Already kept" toasts, and a pending removal of the same note is restored).
- The note's kind: a selection that is one http(s) URL (`isHttpUrl` after trimming) is a `url` note,
  so it opens from the panel; anything else is a `text` note, line breaks kept.
- Keep is offered only when the trimmed selection is 1..`NOTE_MAX_CHARS` and holds no NUL, and only
  when the session's notes are reachable (not an offline peer). Otherwise the toast stays a plain
  "Copied".
- The toast stays 4 s when it carries Keep (1.5 s today is too short to reach a button).
- Rejected: a Keep item in a right-click menu — the toast already appears at the right moment, and
  a terminal context menu would fight claude's mouse handling.
