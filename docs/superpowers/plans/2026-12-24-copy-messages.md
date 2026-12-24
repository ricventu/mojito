# Copy claude's Messages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On a phone, the Copy key lists claude's last messages, each message and each code block copied whole with one tap.

**Architecture:** The server reads claude's conversation file backwards and answers its last messages
(`GET /api/sessions/:id/messages`, relayed to peers). The web shows them in a sheet over the terminal, with today's
screen snapshot as a second view and the fallback. Clipboard and HTML logic are pure functions in `src/lib/terminal`.

**Tech Stack:** Node 22, Hono 4, React 19, TanStack Query, react-markdown, Radix sheet, vitest (node only, no jsdom).

**Spec:** `docs/superpowers/specs/2026-12-24-copy-messages-design.md`

## Global Constraints

- No new dependency. Everything in English. Colours only through the `index.css` tokens.
- 50 messages, 64 MB read at most, 1 MB chunks; file reads are async.
- Errors are `{ error }`: exactly `unknown session: <id>` and `no conversation to read`, both 404.
- The pty is never resized by the sheet. A peer is reached only through `hostApi`.
- Nothing read from the conversation is stored or logged.

## Review Focus

1. The file's last line half written while claude works: skipped, the messages before it still answered (Task 1).
2. A message with `<T>`, `&` or quotes: pasted as formatted text it reads the same, never as markup (Task 3).
3. Inline code inside a link: a tap opens the link and copies nothing (Task 3).
4. A code block with blank lines, indentation, or inside a list: copied with its own spacing, only the last newline
   dropped (Task 3).
5. Closing the sheet on a phone must not focus the terminal: that raises the keyboard and re-fits the pty (Task 4,
   checked in the browser).

---

### Task 1: Read the conversation's last messages

**Files:**
- Create: `packages/shared/src/messages.ts` (exported from `index.ts`), `apps/server/src/sessions/conversation.ts`
- Test: `apps/server/test/sessions/conversation.test.ts` (real files in a `mkdtemp` folder)

**Interfaces, produced:**
- shared: `interface SessionMessage { id: string; at: string; text: string }`,
  `interface MessagesAnswer { messages: SessionMessage[]; more: boolean }`, `const NO_CONVERSATION = "no conversation to read"`
- `claudeConfigDir(home: string, env?: NodeJS.ProcessEnv): string` — `CLAUDE_CONFIG_DIR` when set, else `<home>/.claude`
- `findConversation(configDir: string, claudeSessionId: string): Promise<string | null>`
- `readMessages(path: string, limits?: { messages?: number; bytes?: number; chunk?: number }): Promise<MessagesAnswer>`

- [ ] **Step 1: Failing tests.** A helper `said(id, ...texts)` builds an assistant line. Cases:
  - `findConversation`: found in any folder under `projects/`; the newest `mtime` of two; null for none, for a missing
    `projects/`, and for an id that is not a plain name (`../x`).
  - `readMessages`: oldest first with `id`, `at`, `text`, `more: false`; two text blocks joined by `"\n\n"`.
  - skipped: `isSidechain: true`, `isApiErrorMessage: true`, thinking only, `tool_use` only, blank text, a `user` line,
    `not json`, `{"type":"assistant"}`, and a last line cut in half.
  - `{ messages: 2 }` on 3 messages: the last two, `more: true`; exactly 2 messages in the file: `more: false`.
  - `{ chunk: 7 }` on messages holding `è` and `🙂`: the same answer as with the default chunk.
  - `{ bytes: 200, chunk: 100 }` on a longer file: `more: true`, no throw.
- [ ] **Step 2: Run, expect FAIL** (module missing): `pnpm --filter @mojito/server exec vitest run test/sessions/conversation.test.ts`
- [ ] **Step 3: Implement.** Read chunks from the end, keep the bytes before a chunk's first newline (byte 10) as the
  start of a line still to be completed, and decode only whole lines. Test a line for `"type":"assistant"` and
  `"type":"text"` before `JSON.parse`. `more` is true when a further message exists or the byte limit stopped the read.
- [ ] **Step 4: Run, expect PASS**, then `pnpm typecheck`.
- [ ] **Step 5: Commit** `feat(server): read the last messages of a claude conversation (RIC-670)`

### Task 2: The route and the relay

**Files:**
- Modify: `apps/server/src/http/routes/sessions.ts`, `apps/server/src/peers/relay.ts`
- Test: `apps/server/test/http/messages.test.ts`, `apps/server/test/peers/relay.test.ts`

**Interfaces:** consumes Task 1; produces `GET /api/sessions/:id/messages` → `MessagesAnswer`.

- [ ] **Step 1: Failing tests**, with `cfg.home` a temp folder: 200 with the messages; 404 `unknown session: mj-X`; 404
  `no conversation to read` for `kind: "shell"`, for `claudeSessionId: null` and for no file; an **ended** session still
  answers. `matchRelay("GET", ["sessions", "mj-a", "messages"])` is `/api/sessions/mj-a/messages`; the POST is null.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** the route (`cache-control: no-store`) and the relay entry, with its line in `ALLOWED`'s comment.
- [ ] **Step 4: Run the server's tests, expect PASS.**
- [ ] **Step 5: Commit** `feat(server): a session's messages, for this client and its peers (RIC-670)`

### Task 3: What goes on the clipboard

**Files:**
- Create: `apps/web/src/lib/terminal/messageCopy.ts`, `apps/web/src/lib/terminal/messages.ts`
- Modify: `apps/web/src/lib/terminal/copySelection.ts`, `apps/web/src/components/terminal/copyWithToast.ts`
- Test: `apps/web/test/lib/terminal/messageCopy.test.ts`, `messages.test.ts`, `copySelection.test.ts`

**Interfaces, produced:**
- `copyText(text: string, env: ClipboardEnv, html?: string): Promise<boolean>`; `ClipboardEnv.clipboard` gains
  `writeRich?(text: string, html: string): Promise<void>` (a `ClipboardItem` of `text/plain` and `text/html`),
  `execCopy(text: string, html?: string): boolean`
- `copyWithToast(text: string, opts?: { keep?: () => void; html?: string })`: its callers move to the object
- `messageHtml(root: HtmlNode): string`, `HtmlNode` being the structural half of a DOM node it reads
- `codeText(raw: string): string`; `codeTap(at: { inLink: boolean; inBlock: boolean; selecting: boolean }): boolean`
- `messagesPath(id: string): string`; `messagesProblem(e: unknown, host: string | null): string`

- [ ] **Step 1: Failing tests.**
  - `copyText` with html: `writeRich` gets both; when it rejects or is absent, `execCopy(text, html)`; without html
    nothing changes.
  - `messageHtml`: `<p>a <strong>b</strong></p>` without `class`/`style`; `href` kept on `a` only; an element with
    `data-copy-skip` left out with its content; `div`/`span` wrappers replaced by their children; text `<T> & "x"`
    escaped in text and in `href`; `br`/`hr` without an end tag.
  - `codeText("  a\n\n  b\n")` is `"  a\n\n  b"`; only one last newline goes.
  - `codeTap`: true only with all three false.
  - `messagesProblem`: the 404 `no conversation to read` → `No messages yet`; a peer's 404 `not found` → `mac runs an
    older Mojito`; anything else → `Could not read the messages`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.** Tags kept by `messageHtml`: `p h1-h6 ul ol li strong em del code pre blockquote table thead
  tbody tr th td a br hr`.
- [ ] **Step 4: Run the web's tests and `pnpm typecheck`, expect PASS.**
- [ ] **Step 5: Commit** `feat(web): copy formatted text, with its Markdown beside it (RIC-670)`

### Task 4: The sheet

**Files:**
- Create: `apps/web/src/components/terminal/CopySheet.tsx`, `MessageList.tsx`, `apps/web/src/hooks/useMessages.ts`
- Delete: `apps/web/src/components/terminal/CopyBuffer.tsx` (its comment on why a `<pre>` and a snapshot moves along)
- Modify: `TerminalPage.tsx`, `lib/queryKeys.ts` (`messageKeys.list(host, id)`), `components/docs/MarkdownView.tsx` only
  if its `prose` classes are shared from there, `CLAUDE.md`

**Interfaces:** `CopySheet { host: string | null; sessionId: string; shell: boolean; offline: boolean; term: Terminal;
open: boolean; onOpenChange(open: boolean): void }`; `useMessages(host, sessionId, enabled)`: `gcTime: 0`,
`staleTime: Infinity`, no retry, no refetch on focus or reconnect.

- [ ] **Step 1: `useMessages` and `MessageList`.** Per message: its time (`HH:MM`, with the day when it is not today)
  and Copy; Markdown with http(s) links only; `pre` in a frame with its own Copy (`data-copy-skip`, outside the
  sideways scroll); a tap on inline code through `codeTap`. `more` → `Older messages are not shown` at the top.
- [ ] **Step 2: `CopySheet`.** Bottom sheet, `h-[92dvh]`, paying `--sab`; title `Copy`, a Messages / Screen switch, ✕.
  Each view opens at its bottom. A problem or an empty list shows Screen under its one line; picking Messages reads
  again. Offline: Screen under `<peer> is offline`, nothing asked. A shell: Screen alone. The snapshot is taken once per
  opening. A press on a toast does not close it (as `NotesSheet`). On a coarse pointer closing focuses nothing.
- [ ] **Step 3: `TerminalPage`.** The sheet's open state is keyed by scope like `notesScope`; `panel` is the composer's
  alone.
- [ ] **Step 4: `CLAUDE.md`**: the endpoint beside "Files for a session", the sheet in the Terminal entry in place of
  "buffer copy in a `<pre>`", the relay's list.
- [ ] **Step 5: Verify.** `pnpm test && pnpm typecheck && pnpm build`. Then `pnpm dev` on its own state folder, a browser
  at 375x812 with touch: open Copy on a real session, copy a message, a code block and inline code and read the
  clipboard back; Screen; a shell; the read failing; the pty's size the same before, during and after; the keyboard's
  focus after closing; both themes; the composer's draft kept.
- [ ] **Step 6: Commit** `feat(web): copy claude's messages from a phone (RIC-670)`
