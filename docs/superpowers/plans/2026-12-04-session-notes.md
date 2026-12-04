# Session Notes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A per-session list of notes: one tap on a terminal link keeps it (Open / Keep / Copy menu), a field keeps free text, a header button opens the list.

**Architecture:** A `session_notes` SQLite table behind three GET/POST routes under `/api/sessions/:id/notes`, on the peer relay table. A fresh launch clears the id's notes, Resume keeps them, the session DELETE drops them. The web replaces the link provider's direct open with a menu, and adds a notes `Sheet` over the terminal.

**Tech Stack:** Node 22, Hono 4, better-sqlite3, zod 4; React 19, TanStack Query, shadcn/Radix, xterm 6, sonner, vitest.

**Spec:** `docs/superpowers/specs/2026-12-04-session-notes-design.md`

## Global Constraints

- English everywhere: code, copy, server messages.
- `NOTE_MAX_CHARS = 2048`, `NOTES_MAX = 200` per session; note ids `note-<hex8>`.
- Routes are GET and POST only (the relay carries no DELETE).
- `NoteBody` lives in `noteSchemas.ts`: the board's eager chunk must import no zod.
- A 404 for an unknown session says `unknown session: <id>`, never a bare `not found` (the older-peer test reads that).
- Newest first. No editing. A duplicate (same `kind` and `text` in the session) is never stored twice.
- Fresh launch (ticket, free, command/Clean, git resolve) clears the id's notes; Resume keeps them; `DELETE /api/sessions/:id` deletes them.
- Web: Tailwind utilities + shadcn only, lucide icons with `size`, state colours only through the `index.css` tokens. The notes panel overlays the terminal and never resizes the pty. Overlay sheets draw their own ✕ (`showCloseButton={false}`).
- Run from the worktree root: `pnpm test && pnpm typecheck` green before every commit.

## Review Focus

1. A `url` note whose text is not `http(s)://…` (`javascript:alert(1)`, `data:…`) sent straight to the API → 400; and the panel never renders a stored non-http text as a link (Task 1, Task 5 tests).
2. Keep tapped twice fast → one note: the route's lookup and insert run with no `await` between them, the second answers 200 `existing: true` (Task 3 test).
3. A peer on an older build answers the catch-all 404 → the panel and Keep's toast say "runs an older Mojito", while this build's unknown-session 404 shows its own message (Task 5 test).
4. Relaunching a ticket whose ended session had notes → the new session has none; Resume of the same row → all still there (Task 4 tests).
5. Text that is only whitespace, 2049 characters after trim, or holds a NUL → 400; leading/trailing spaces are trimmed before the duplicate check (Task 1 and Task 3 tests).

---

### Task 1: Shared types and schema

**Files:**
- Create: `packages/shared/src/notes.ts`, `packages/shared/src/noteSchemas.ts`
- Modify: `packages/shared/src/index.ts` (export both), `packages/shared/src/events.ts` (add the event)
- Test: `packages/shared/test/notes.test.ts`

**Interfaces:**
- Produces (`notes.ts`, no zod): `NOTE_KINDS = ["url","doc","image","text"] as const`, `type NoteKind`, `interface SessionNote { id: string; sessionId: string; kind: NoteKind; text: string; createdAt: string }`, `interface NotesAnswer { notes: SessionNote[] }`, `interface NoteAdded { note: SessionNote; existing?: true }`, `NOTE_MAX_CHARS = 2048`, `NOTES_MAX = 200`, `isNoteId(s: string): boolean` (`/^note-[0-9a-f]{8}$/`), `isHttpUrl(s: string): boolean` (`/^https?:\/\/\S+$/i`).
- Produces (`noteSchemas.ts`): `NoteBody` zod object `{kind, text}`, `type NoteBody`.
- Produces (`events.ts`): `| { type: "notes.changed"; sessionId: string }` in `MojitoEvent`.

- [ ] **Step 1: Write the failing tests** — `NoteBody.safeParse`:
  - `{kind:"text", text:"  hi  "}` → ok, `data.text === "hi"`;
  - `{kind:"text", text:"   "}` → not ok; `"a".repeat(2049)` → not ok; `"a".repeat(2048)` → ok; `"a\u0000b"` → not ok;
  - `{kind:"url", text:"https://x.dev/a"}` → ok; `{kind:"url", text:"javascript:alert(1)"}` → not ok; `{kind:"url", text:"data:text/html,x"}` → not ok;
  - `{kind:"doc", text:"docs/a.md"}` → ok; `{kind:"doc", text:"docs/a.txt"}` → not ok (must end `.md`, case-insensitive);
  - `{kind:"image", text:"shot.png"}` → ok; `{kind:"image", text:"x.svg"}` → not ok (`isImagePath` from `images.ts`);
  - `{kind:"other", text:"x"}` → not ok.
  - `isNoteId("note-0a1b2c3d")` true; `"note-0A1B2C3D"`, `"note-abc"`, `"../x"` false.
- [ ] **Step 2:** `pnpm -C packages/shared exec vitest run test/notes.test.ts` → FAIL (module missing).
- [ ] **Step 3:** Implement. `NoteBody`: `text` trimmed, 1..`NOTE_MAX_CHARS`, no `\u0000`, then a `superRefine` per kind (`url` → `isHttpUrl`, `doc` → `/\.md$/i`, `image` → `isImagePath`).
- [ ] **Step 4:** Run again → PASS; `pnpm typecheck` → clean (the new event member must not break the web's `applyEvent` switch; add `case "notes.changed": break;` there for now if the switch is exhaustive).
- [ ] **Step 5:** `git commit -m "feat(shared): session note types and NoteBody"`

### Task 2: Migration and `NotesRepo`

**Files:**
- Create: `apps/server/src/db/migrations/009_session_notes.ts`, `apps/server/src/db/notes.ts`
- Modify: `apps/server/src/db/migrations/index.ts` (`{ version: 9, sql: sessionNotes }`)
- Test: `apps/server/test/db/notes.test.ts`

**Interfaces:**
- Consumes: `SessionNote`, `NoteKind` (Task 1).
- Produces: `class NotesRepo { constructor(db: Db); list(sessionId: string): SessionNote[]; find(sessionId: string, kind: NoteKind, text: string): SessionNote | null; count(sessionId: string): number; insert(note: SessionNote): void; remove(sessionId: string, id: string): boolean; clear(sessionId: string): number }`.

- [ ] **Step 1: Write the failing tests** (over `openDb(":memory:")`):
  - `list` returns newest first by `created_at`, ties by insertion order reversed (insert two with the same `createdAt`: the second comes first);
  - `list("a")` never returns notes of `"b"`;
  - `find` matches kind **and** text exactly (`url` vs `text` with the same text are different);
  - `remove("a", id)` true once, then false; `remove("b", id)` of a note of `"a"` false and the note stays;
  - `clear("a")` returns the count removed and leaves `"b"` intact; `count` follows.
- [ ] **Step 2:** `pnpm -C apps/server exec vitest run test/db/notes.test.ts` → FAIL.
- [ ] **Step 3:** Migration: `CREATE TABLE session_notes (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL); CREATE INDEX session_notes_session ON session_notes(session_id);` with a one-line comment as the other migrations have. Repo: `ORDER BY created_at DESC, rowid DESC`.
- [ ] **Step 4:** Run → PASS; `test/db/db.test.ts` still passes.
- [ ] **Step 5:** `git commit -m "feat(server): session_notes table and NotesRepo"`

### Task 3: Notes routes, session delete, relay

**Files:**
- Create: `apps/server/src/http/routes/notes.ts`
- Modify: `apps/server/src/http/app.ts` (`AppDeps.notes: NotesRepo`, `app.route("/api", noteRoutes(deps))`), `apps/server/src/main.ts` (construct `NotesRepo`, pass it), `apps/server/src/http/routes/sessions.ts` (`remove` calls `deps.notes.clear(id)` after `deps.sessions.remove(id)`), `apps/server/src/peers/relay.ts` (three entries, with a comment), `apps/server/test/http/setup.ts` (a `NotesRepo` in the deps, returned as `notes`)
- Test: `apps/server/test/http/notes.test.ts`, `apps/server/test/http/sessions.test.ts` (delete case), `apps/server/test/peers/relay.test.ts`

**Interfaces:**
- Consumes: `NotesRepo` (Task 2), `NoteBody`, `NOTES_MAX`, `isNoteId` (Task 1), `parseBody` (`http/body.ts`).
- Produces: `GET /api/sessions/:id/notes` → `NotesAnswer`; `POST /api/sessions/:id/notes` (`NoteBody`) → 201 `NoteAdded` / 200 `{note, existing: true}`; `POST /api/sessions/:id/notes/:noteId/remove` → `{ok: true}`. Every add (201 only) and every remove that removed something emits `{type: "notes.changed", sessionId}`.

- [ ] **Step 1: Write the failing tests** (`setup()` with a session row inserted through `sessions.insert(meta())`):
  - GET on an unknown id → 404 `{error: "unknown session: mj-X"}`; on a known one → `{notes: []}`;
  - POST `{kind:"url", text:" https://a.dev "}` → 201, `note.text === "https://a.dev"`, `note.id` passes `isNoteId`, `createdAt` is ISO from `deps.now`; one `notes.changed` event;
  - the same POST again → 200 with `existing: true` and the first note's id; no second event; `notes.count` is 1;
  - POST `{kind:"url", text:"javascript:alert(1)"}` → 400;
  - an ended session takes a note (201);
  - with `NOTES_MAX` notes stored, the next POST → 409 `{error: "at most 200 notes in a session"}`;
  - remove of an existing note → `{ok:true}`, event; again → `{ok:true}`, no event; `/notes/bad/remove` → 400; unknown session → 404;
  - `sessions.test.ts`: DELETE of an ended session with notes → its notes are gone (`notes.list(id)` empty), another session's stay;
  - `relay.test.ts`: `matchRelay` accepts `GET sessions/mj-a/notes`, `POST sessions/mj-a/notes`, `POST sessions/mj-a/notes/note-0a1b2c3d/remove`; refuses `GET sessions/mj-a/notes/note-0a1b2c3d/remove` and `POST sessions/mj-a/notes/x/remove/y`.
- [ ] **Step 2:** Run those files → FAIL.
- [ ] **Step 3:** Implement `noteRoutes(deps: AppDeps): Hono` like `scheduleRoutes`. The POST handler calls `find` then `count` then `insert` with **no `await` after the body is parsed** (keeps a double tap to one note). Id `note-${randomBytes(4).toString("hex")}`.
- [ ] **Step 4:** Run → PASS; whole `pnpm -C apps/server test` green.
- [ ] **Step 5:** `git commit -m "feat(server): session notes routes, deleted with the session, relayed to peers"`

### Task 4: A fresh launch clears notes, Resume keeps them

**Files:**
- Modify: `apps/server/src/sessions/launch.ts` (`LaunchDeps.notes: Pick<NotesRepo, "clear">`; `record(deps, session, fresh: boolean)`), `apps/server/src/main.ts`, `apps/server/test/http/setup.ts`, `apps/server/test/sessions/launch.test.ts` (its deps)
- Test: `apps/server/test/sessions/launch.test.ts`

**Interfaces:**
- Consumes: `NotesRepo.clear` (Task 2).
- Produces: `record(deps, session, fresh)`: when `fresh`, `deps.notes.clear(session.id)` and, if it removed any, emits `notes.changed` for that id after `session.updated`. The four fresh call sites (`launchTicket`, `launchFree` ×2, `launchProjectSession`) pass `true`; `resumeSession` passes `false`.

- [ ] **Step 1: Write the failing tests** with a real `NotesRepo` over the test db:
  - an ended `mj-RIC-1` row with two notes, `launchTicket` for RIC-1 → `ok`, `notes.list("mj-RIC-1")` empty, a `notes.changed` event;
  - `launchCommand` of `clean` over an ended `mj-<slug>-clean` with a note → empty;
  - `launchGitResolve` over an ended `mj-<slug>-git` with a note → empty;
  - `resumeSession("mj-RIC-1")` on an ended row with a `claudeSessionId` and two notes → both still listed, no `notes.changed`;
  - a fresh launch with no notes emits no `notes.changed`.
- [ ] **Step 2:** `pnpm -C apps/server exec vitest run test/sessions/launch.test.ts` → FAIL.
- [ ] **Step 3:** Implement as in Interfaces; a comment at `record` says why (ids are reused across runs; a resume is the same conversation).
- [ ] **Step 4:** Run → PASS; `pnpm -C apps/server test` and `pnpm typecheck` green.
- [ ] **Step 5:** `git commit -m "feat(server): a fresh launch starts with no notes, a resume keeps them"`

### Task 5: Web logic — notes lib, keys, links pick

**Files:**
- Create: `apps/web/src/lib/notes.ts`
- Modify: `apps/web/src/lib/queryKeys.ts` (`noteKeys`), `apps/web/src/lib/terminal/links.ts` (`LinkHandlers`, `activate`)
- Test: `apps/web/test/lib/notes.test.ts`, `apps/web/test/lib/terminal/links.test.ts`

**Interfaces:**
- Consumes: `SessionNote`, `NoteKind`, `isHttpUrl` (Task 1); `OLDER_MOJITO` from `lib/commandSync.ts`. Not `isOlderPeer`/`syncError`: they take **any** peer 404 for an older build, which would hide `unknown session`. Read it as `commandRunError` (`lib/commands.ts`) does: peer host, 404, message exactly `not found`.
- Produces:
  - `notesPath(sessionId: string): string` → `/api/sessions/<enc id>/notes`; `noteRemovePath(sessionId: string, noteId: string): string` → `…/notes/<enc noteId>/remove`.
  - `isKept(notes: readonly SessionNote[] | undefined, kind: NoteKind, text: string): boolean` (compares the trimmed text).
  - `noteHref(note: SessionNote): string | null` — the url for a `url` note that passes `isHttpUrl`, else null.
  - `visibleNotes(notes: readonly SessionNote[] | undefined, removing: ReadonlySet<string>): SessionNote[]` — drops pending removals (keys `"<sessionId>/<noteId>"`, see `noteRemovalKey(sessionId, noteId)`).
  - `notesError(e: unknown, host: string | null): string` — `OLDER_MOJITO` when `host !== null`, an `ApiError` 404 whose message is exactly `not found`; else the message.
  - `noteKeys = { all: ["notes"] as const, list: (host: string | null, sessionId: string) => ["notes", host ?? "", sessionId] as const }` — outside `qk`, with a comment (small, re-read by its own event and on panel open).
  - `links.ts`: `interface PickedLink { kind: "url" | "doc" | "image"; text: string; x: number; y: number }`; `LinkHandlers` becomes `{ docs: boolean; images: boolean; pick(link: PickedLink): void }`; `activate(event)` calls `pick({kind, text, x: event.clientX, y: event.clientY})`. `findLinks` is unchanged.
- [ ] **Step 1: Write the failing tests:**
  - `isKept` true for the same kind and text (also with surrounding spaces), false for another kind or for `undefined` notes;
  - `noteHref` → the url for `https://a.dev`; null for a `url` note holding `javascript:alert(1)`; null for a `text` note holding `https://a.dev`;
  - `visibleNotes` hides exactly the pending key's note;
  - `notesError(new ApiError(404, "not found", {error:"not found"}), "mac")` → the older-Mojito text; `notesError(new ApiError(404, "unknown session: mj-a", …), "mac")` → `"unknown session: mj-a"`; with host `null` the bare 404 keeps its message;
  - `links.test.ts`: a provider over a fake terminal whose row holds `see https://a.dev now`: `provideLinks` gives one link and its `activate({clientX: 10, clientY: 20})` calls `pick` with `{kind:"url", text:"https://a.dev", x:10, y:20}`; with `docs: false` a `.md` path gives no link.
- [ ] **Step 2:** `pnpm -C apps/web exec vitest run test/lib/notes.test.ts test/lib/terminal/links.test.ts` → FAIL.
- [ ] **Step 3:** Implement. Update `TerminalView` only as far as it needs to typecheck (Task 6 finishes it).
- [ ] **Step 4:** Run → PASS; `pnpm typecheck`.
- [ ] **Step 5:** `git commit -m "feat(web): notes logic and a picked terminal link"`

### Task 6: Link menu and notes data hooks

**Files:**
- Create: `apps/web/src/hooks/useNotes.ts`, `apps/web/src/components/terminal/LinkMenu.tsx`
- Modify: `apps/web/src/components/terminal/TerminalView.tsx` (props), `apps/web/src/components/terminal/TerminalPage.tsx` (the menu, its actions), `apps/web/src/hooks/useEvents.ts` (`notes.changed`)

**Interfaces:**
- Consumes: Task 5's lib, `hostApi`, `apiFetch`/`apiJson`, `DeferredActions`, `UNDO_MS`, `copyText`/`browserClipboard` (`lib/terminal/copySelection.ts`).
- Produces:
  - `useNotes(host: string | null, sessionId: string, enabled: boolean)` — the `NotesAnswer` query, `retry: false`.
  - `useKeepNote(host, sessionId, onShow: () => void)` — mutation `(body: NoteBody) => NoteAdded`; toast `Kept` with action `Show` → `onShow`, or `Already kept`; error → `toast.error(notesError(e, host))`; settles by invalidating `noteKeys.list(host, sessionId)`.
  - `useRemoveNote(host, sessionId): (note: SessionNote) => void` and `useRemovingNotes(): ReadonlySet<string>` — the `useRemoveSession` pattern: one module-level `DeferredActions`, toast `Note removed` with `Undo`, the POST after `UNDO_MS`, refusal → error toast.
  - `TerminalView` props: `openDoc`/`openImage` are replaced by `docLinks: boolean` and `onLink(link: PickedLink): void` (images stay always on).
  - `LinkMenu({ link, kept, canOpen, onOpen, onKeep, onCopy, onClose }: { link: PickedLink | null; kept: boolean; canOpen: boolean; onOpen(): void; onKeep(): void; onCopy(): void; onClose(): void })` — a controlled Radix `DropdownMenu` whose trigger is a fixed, 0×0, `aria-hidden` span at `link.x/link.y`. Items: **Open** (label by kind: `Open link`, `Open in Docs`, `View image`), **Keep** (`Kept`, disabled, when `kept`), **Copy**. `onCloseAutoFocus` prevents default and focuses the terminal.
  - `useEvents`: `notes.changed` → `invalidateQueries({ queryKey: noteKeys.list(null, e.sessionId) })`.
- [ ] **Step 1:** Wire it: TerminalPage keeps `picked: PickedLink | null` (scoped like `panelState`), Open does today's action (`window.open(url, "_blank", "noopener,noreferrer")`, `openDoc`, `setImage`), Keep calls `useKeepNote` with `{kind: link.kind, text: link.text}`, Copy uses `copyText` with a `Copied` toast. `kept` comes from `isKept(useNotes(...).data?.notes, …)`.
- [ ] **Step 2:** `pnpm typecheck && pnpm -C apps/web test` → green.
- [ ] **Step 3: Check in the browser** with `pnpm dev` (a free session; `echo https://example.com docs/a.md`): a click on the URL opens the menu at the pointer; Open opens a tab; Keep toasts `Kept`, a second Keep shows `Kept` disabled; Escape closes it and the terminal takes keys again. Repeat at a 390px viewport with touch emulation.
- [ ] **Step 4:** `git commit -m "feat(web): Open / Keep / Copy on terminal links"`

### Task 7: Notes panel and header button

**Files:**
- Create: `apps/web/src/components/terminal/NotesSheet.tsx`
- Modify: `apps/web/src/components/terminal/TerminalPage.tsx` (header button, the sheet, `ImageViewer` also mounted over the ended panel)

**Interfaces:**
- Consumes: Task 6's hooks, Task 5's `noteHref`, `visibleNotes`.
- Produces: `NotesSheet({ host, sessionId, open, onOpenChange, openDoc, openImage }: { host: string | null; sessionId: string; open: boolean; onOpenChange(open: boolean): void; openDoc?: (path: string) => void; openImage(path: string): void })`.
- [ ] **Step 1:** Header button: ghost `icon-sm`, `NotebookPen size={16}`, `aria-label="Notes"`, a small count after the icon when there are notes (`text-xs text-muted-foreground`, never a state colour), shown whenever `host.kind !== "loading"`, on the live and the ended page. `useNotes` enabled from mount (the count), refetched when the sheet opens.
- [ ] **Step 2:** `NotesSheet`: `Sheet side="right"`, `w-full sm:max-w-sm`, `showCloseButton={false}` with its own ✕ paying `--sat`/`--sar`; title `Notes`. A one-line `Input` + `Add` (Enter adds; empty disabled) keeping `{kind:"text"}` and clearing on success. Rows, newest first through `visibleNotes`: `url` with `noteHref` → `<a target="_blank" rel="noopener noreferrer">`, `doc` → a button calling `openDoc` (plain text when `openDoc` is absent), `image` → a button calling `openImage` and closing the sheet, `text` → `whitespace-pre-wrap break-words select-text`. Each row: Copy and Remove icon buttons (`aria-label`s `Copy note`, `Remove note`). Empty: `Tap a link in the terminal and choose Keep, or write a note above.` Error: `notesError` text with Retry.
- [ ] **Step 3:** `pnpm typecheck && pnpm test` → green (`safeArea.test.ts` included).
- [ ] **Step 4: Check in the browser** (desktop and a 375px viewport): the count appears after a Keep; the panel overlays without the terminal re-fitting (no resize message in the pty); add a text note; Remove then Undo brings it back; Remove left alone is gone after a reload; on an ended session the panel still lists the notes and an image note opens the viewer; after Resume the notes are there; relaunching an ended ticket starts with none.
- [ ] **Step 5:** `git commit -m "feat(web): the session's notes panel"`

### Task 8: CLAUDE.md

**Files:**
- Modify: `CLAUDE.md` — Layout (`packages/shared`: the notes types and `NoteBody` in `noteSchemas.ts`), Server (a **Session notes** bullet: table, routes, dedupe, caps, cleared on a fresh launch / kept on Resume / deleted with the row, `notes.changed`, on the relay table — add notes to the table's list), Web (the link menu under Terminal → Links, the notes panel and header button, `noteKeys` outside `qk`).
- [ ] **Step 1:** Write it in the file's style: what and why, the decisions, nothing the code says by itself.
- [ ] **Step 2:** `git commit -m "docs: session notes in CLAUDE.md"`

### Task 9: Keep a selection from the "Copied" toast (desktop)

Spec: the design's **Addendum (2026-12-04)**.

**Files:**
- Modify: `apps/web/src/lib/notes.ts` (`noteFromSelection`), `apps/web/src/components/terminal/copyWithToast.ts`, `apps/web/src/components/terminal/TerminalView.tsx` (prop `onKeepText?(body: NoteBody): void`), `apps/web/src/components/terminal/TerminalPage.tsx`
- Test: `apps/web/test/lib/notes.test.ts`

**Interfaces:**
- `noteFromSelection(text: string): { kind: "url" | "text"; text: string } | null` — trimmed; null when empty, over `NOTE_MAX_CHARS`, or holding `\u0000`; `url` when the trimmed text passes `isHttpUrl`, else `text`.
- `copyWithToast(text: string, keep?: () => void): void` — with `keep`, the "Copied" toast carries action `Keep` → `keep()` and lasts 4000 ms; without, as today (1500 ms).
- `TerminalView` passes `keep` to both selection paths only when `onKeepText` is set and `noteFromSelection(text)` is not null. `TerminalPage` sets `onKeepText` to `keep.mutate` only when `notesReachable`.

- [ ] **Step 1: Failing tests** for `noteFromSelection`: `"  https://a.dev/x  "` → `{kind:"url", text:"https://a.dev/x"}`; `"see https://a.dev"` → `text`; `"a\nb"` → `{kind:"text", text:"a\nb"}`; `"   "` → null; `"a".repeat(2049)` → null; `"a".repeat(2048)` → text; `"a\u0000"` → null; `"javascript:alert(1)"` → text (never url).
- [ ] **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** `pnpm test && pnpm typecheck && pnpm build` → green.
- [ ] **Step 5:** `git commit -m "feat(web): keep a terminal selection from the Copied toast"`; then update CLAUDE.md's terminal copy paragraph and the notes paragraph in one more commit (`docs: keep a selection`).
