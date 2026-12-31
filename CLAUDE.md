# Mojito

Mojito manages Linear tickets per project and runs them as Claude Code sessions in tmux,
shown in the browser through xterm. A pnpm workspace under `apps/` and `packages/`. Core
design: `docs/superpowers/specs/2026-10-28-mojito-rewrite-core-design.md`.

**This is v2, a rewrite that replaced the Next.js app** (cut-over: RIC-511,
`docs/superpowers/specs/2026-10-30-cut-over-design.md`). The old app is kept at the `v1`
tag: a reference for *what* a feature did and which problems it ran into (its `CLAUDE.md`,
`git show v1:CLAUDE.md`, records many) — never for *how*. A feature that still exists only
there is redesigned for this stack and made better: simpler, fewer controls, a better
interaction where one exists, desktop first, phone complete. Read v1 for the requirements and the pitfalls,
then design and propose before coding. Dropped on purpose: the `mojito` CLI (RIC-507),
the in-app "Pull & deploy" and the service worker (RIC-508) — `make deploy` updates Mojito.

On the Linux box: `main` checked out in `~/code/mojito`, `mojito.service` on 8700
(127.0.0.1), state in `~/.local/state/mojito` (SQLite `mojito.db`), tmux ids `mj-…`, the
phone at `https://ai-tonic.<tailnet>.ts.net/` (Tailscale Serve → 8700). The server reads
`.env.local` at the repo root: `MOJITO_TOKEN`, `LINEAR_API_KEY`, `MOJITO_PORT`,
`MOJITO_HOST`, and for peers `MOJITO_NAME`, `MOJITO_PEERS`. `~/.mojito-state` is the old
app's state, left in place.

## Layout

- `packages/shared` — types (`SessionMeta`, `TaskRecord`, `TicketSummary`, `TicketBlocker`, `BoardTickets`,
  `Settings`, `ProjectRow`, `Favorite`), zod request bodies (`LaunchBody`, `ProjectBody`, `SettingsBody`,
  `PromptsBody`, `FavoritesBody`, `TouchKeysBody`, `StatusBody`, `PriorityBody`, `CommandsSettingBody`), `PRIORITIES`/`isPriority`, `MojitoEvent`, `MODELS`/`EFFORTS`, `DEFAULT_PROMPTS`,
  the quick prompts' (`QuickPrompt`, `QuickPromptsState`, `quickPromptsFor`, `listedQuickPrompts`, `mergeQuickPrompts` and the edits; `QuickPromptBody`, `QuickPromptMoveBody` in `quickPromptSchemas.ts`),
  the touch keys' (`TOUCH_KEY_IDS`, `TouchKeyId`, `TouchKeys`, `completeOrder`, `readTouchKeys`, `newerTouchKeys`, `sameOrder`),
  `SESSION_GONE_CODE` (4404), the git graph types (`GitGraphPage`, `GraphCommit`, `GraphRef`,
  `GraphHighlight`, `GraphBranch`, `CommitDetails`, `CommitFile`, `CommitDiff`, `BranchChanges`) and `isValidHash`/`isValidTicket`/`isValidBranchName`,
  `CommandResult`/`WorktreeCount`, the commands types (`Command`, `CommandsSetting`, `COMMAND_ICONS`,
  `DEFAULT_COMMANDS`, `CLEAN_PROMPT`, `COMMAND_PROMPT_MAX`, `effectiveCommands`, `commandsFor`,
  `sanitizeCommand`, `readCommandsSetting`, `AssistBody`, the sync's `syncedFieldsEqual`, `stampEdits`,
  `applyCommandSync`, `syncConflict`, `CommandSyncBody`), the docs
  types (`DocEntry`, `DocList`, `DocFile`, `DOC_MAX_BYTES`) and `isDocPath`, the peer types
  (`PeerSnapshot`, `PeersAnswer`), the folder picker's `DirEntry`/`DirList`, the Docker panel's
  (`DockerContainer`, `DockerAnswer`, `DockerTarget`, `DockerActionResult`, `isDockerId`,
  `isStackName`, `isLive`; `RemoveBody` in `api.ts`) and its dev servers' (`DevServer`,
  `DevServersAnswer`, `DevServerStopResult`, `isPid`), the machine's load (`MachineStatus`), the AWS login's (`AwsProfile`, `AwsAnswer`,
  `AwsLogin`, `AwsLoginResult`, `isAwsLoginId`, `isNewAwsProfileName`, `isAwsRegion`; `AwsLoginBody`, `AwsCodeBody` in `awsSchemas.ts`), the DigitalOcean login's (`DoctlAccount`, `DoctlState`, `DoctlAnswer`, `DoctlLogin`, `DoctlLoginResult`, `DoctlLoginStatus`, `isDoctlLoginId`, `isNewDoctlAccountName`; `DoctlLoginBody`, `DoctlCallbackBody` in `doctlSchemas.ts`), the schedules' (`Schedule`, `ScheduleView`,
  `ScheduleRun`, `ScheduleOutcome`, `SchedulesAnswer`, `SCHEDULES_MAX`, `isScheduleId`,
  `canonicalDays`; `ScheduleBody` in `scheduleSchemas.ts`), the session notes' (`SessionNote`, `NoteKind`,
  `NotesAnswer`, `NoteAdded`, `NOTE_MAX_CHARS`, `NOTES_MAX`, `isNoteId`, `isHttpUrl`; `NoteBody` in
  `noteSchemas.ts`), what claude said (`SessionMessage`, `MessagesAnswer`, `NO_CONVERSATION`), and
  `openEventStream` (used by the web and by the server's peer links; its `schedule` timer, typed
  `ScheduleTimer` — `Schedule` is the schedules' type — is required: the package has no timer typings). Consumed as source, no build; zod **4** everywhere (the Agent
  SDK's peer). A module that builds a schema at load keeps zod in every bundle importing it, so
  schemas live apart from what Home imports (`commandSchemas.ts`, `quickPromptSchemas.ts`, `scheduleSchemas.ts`; `PriorityBody`
  in `api.ts`):
  Home's eager chunk carries no zod.
- `apps/server` — Node 22, Hono 4 on `@hono/node-server`, `ws` on the http `upgrade` event,
  `node-pty`, `better-sqlite3`. Built with tsup (`tsup.config.ts` bundles `@mojito/shared`
  — without `noExternal` the built server dies importing `.ts`).
- `apps/web` — React 19, Vite, Tailwind 4, shadcn/ui (Radix) under `src/components/ui`,
  react-router, TanStack Query, `@xterm/xterm` 6 (DOM renderer, no WebGL), lucide icons.

## Server

- **Persistence** (`src/db`): migrations are TS modules exporting SQL (`migrations/*.ts`,
  applied once each, in a transaction) — `.sql` imports break under vitest and `tsx watch`.
  Tables: `projects`, `settings` (key/value JSON), `sessions` (`hidden`, added by 003, was
  dropped by 005 with the sidebar's Hide; `end_reason`, 006; `claude_session_id`, 007; `last_message`,
  010; `branch`, 011), `sdk_tasks`. Tickets are never
  stored: `tickets/cache.ts` polls Linear every 45 s, scoped to the mapped project names,
  coalesces concurrent refreshes, keeps the last list (`stale`) when Linear fails.
  Each ticket carries Linear's `priority` (RIC-610: 0 none, 1 urgent … 4 low; anything else is
  stored as 0; optional in `TicketSummary`, an older peer sends none); `POST
  /api/tickets/:id/priority` (`PriorityBody`, 0-4) writes it, mirroring `/status`. `GET
  /api/tickets/:id/description` → `{description}` reads one issue's markdown live
  (`LinearClient.issueDescription`; "" for none, 404 an issue Linear lacks, 502 Linear failing),
  for the ticket sheet: the poll never carries descriptions. `GET /api/tickets/:id/blockers` →
  `{blockers}` (RIC-666, spec `2026-12-23-blocked-ticket-warning-design.md`) is its twin: the **open**
  issues blocking it, in any project (`issueBlockers`: `inverseRelations` of type `blocks`; a relation
  outlives its blocker's closing, so the state type decides, and In Review still blocks). It only warns:
  `POST /api/sessions` never refuses a blocked ticket.
  Projects are edited in Settings.
- **Launch** (`sessions/launch.ts`): validate (ticket in cache — `TicketCache.find`: a miss
  reads Linear once more, a poll already in flight waited out first, since a ticket just created
  through a peer is on the board before this instance's next poll (RIC-618) — project mapped, path absolute
  and existing — a project path may be `~`/`~/…`, stored as typed and expanded to HOME by
  `homePath.ts` wherever it meets the disk) → in-memory lock per id (double tap = one 201 +
  one 409) → live row check (dead tmux → row ended, proceed; live → 409 with `sessionId`) →
  write hook settings (`<stateDir>/hooks/<id>.json`, mode 0600) → `newSession` → insert row
  `starting` → stall watch → Linear writes (In Progress + assign; failures become a
  `warning`, never fail the launch). Ticket id `mj-<TICKET>`, free sessions `mj-<slug>-<hex6>`.
- **The prompt** is the whole instruction, in English: read ticket X from Linear, decide
  whether to start with brainstorming or a development plan; once the work is complete, move it
  to "In Review" on Linear. Brainstorming is not a launch option — the session decides it, like
  branches. Nothing else, except the ticket sheet's "Work in a
  worktree" switch (on by default in the sheet, RIC-527; `LaunchTicketBody.worktree`, absent in
  the body = off, so an API call or an older peer's forward keeps its meaning): on,
  `buildTicketPrompt` appends the fixed `WORKTREE_INSTRUCTION` (not a setting) as the last line.
  Mojito writes In Progress; the session writes In Review; Done is the human's (the ticket sheet's
  Mark Done, or the Done on an In Review card, both offered while the ticket is In Review; a live
  session keeps its row on Home).
- **Prompts are settings** (RIC-513): the ticket prompt (a template; `{ticket}` required,
  filled by `buildTicketPrompt`) and the create-ticket system prompt. Defaults live in
  `shared/src/prompts.ts` (`DEFAULT_PROMPTS`; the ticket one pinned byte-for-byte by
  `prompt.test.ts`), one line per paragraph so they edit cleanly in a phone textarea. The
  `prompts` settings key stores only the edits — a prompt equal to its default is dropped, so it
  follows later changes to the shipped text. Read via `deps.prompts()` at each launch/task, no
  restart. `PUT /api/settings` is partial: each top-level key sent replaces that part only,
  and every success emits `settings.updated` (the web invalidates `qk.settings`, so a change on
  one device shows on another).
- **Favourites** (RIC-502) are the `favorites` settings key: `{name, search}[]`, validated by
  shape only (≤ 50, name trimmed 1-60 and unique case-insensitively, `search` ≤ 2000) — the
  server never interprets `search`, the client's `parseFilters` does.
- **Quick prompts** (RIC-660; RIC-671, spec `2026-12-24-quick-prompts-projects-sync-design.md`; `shared/src/quickPrompts.ts`,
  `http/routes/quickPrompts.ts`): pieces of prompt and slash commands to insert into an **open** session (a command
  starts a new one). `QuickPrompt` = `{id, text, project, excluded, editedAt}`, scoped as a command: one project, or null =
  all but `excluded`. Text trimmed, 1-4000 characters, no NUL; at most 100, refused on an add only (a sync drops none).
  The same text is refused twice for one project, or when either is general (`quickPromptRefusal`). Settings key
  `quickPromptList` = `{items, gone}`, read leniently, entry by entry (`readQuickPromptsState`), as the commands are and
  for the same reason; while it is absent RIC-660's `quickPrompts` (`string[]`) is read as general prompts, and never
  written. Not in `/api/settings`: `GET /api/quick-prompts`, `POST` (add), `…/:id` (edit), `…/:id/move`, `…/:id/remove`,
  **one prompt per write** (a page's stale list must not delete one that has just come from a peer), each answering the
  whole state and emitting `quickPrompts.changed` only on a change (every shared function answers the same object for none).
  **Synced by themselves**, as the touch keys: each `PeerLink` reads the peer's after its open's reads and on its
  `quickPrompts.changed`, and `mergeQuickPrompts` keeps the later of the two for each id; an equal date takes the delete,
  then the greater content, so nodes converge and fall silent. Deletes stay in `gone` for good, or a node that was offline
  would bring the prompt back. Dates are the server's, always after the one held for that id. The order and `excluded` are
  each node's own: a change of them alone has no date. Ids are random: made from the text, a text added again after the
  first was edited would overwrite it. Only the old strings' ids are, dated `OLDEST_EDIT`, so the same list on two nodes
  joins without repeats. Hence **twins**: the same text and project added on two nodes while apart. Both are kept,
  `listedQuickPrompts` shows the later edited, and an edit or a delete takes the others with it. A project's **rename**
  moves its prompts (dated); its **removal** keeps them, unlike the commands, since the delete would reach the nodes that
  still have it: a project not mapped here is normal in this list.
- **Touch keys** (RIC-659, spec `2026-12-17-touch-keys-design.md`) are the `touchKeys` settings key:
  `{order, editedAt} | null` (null: never edited, the shipped `TOUCH_KEY_IDS` order), the order of the
  touch key row, **synced automatically** between nodes (as the quick prompts are), latest edit winning. A PUT
  (`TouchKeysBody`: every id once; a reset sends the shipped order) is dated by the server, and only when
  the order changes (a save of the order in force must not win over a real edit elsewhere), and always after the
  date the node already holds (one adopted from a peer whose clock runs ahead would outrank the newer edit). Read leniently
  (`readTouchKeys` → `completeOrder`): an unknown id (a newer node's) or a repeat is dropped, a key a later
  version adds goes right after its shipped predecessor. Each `PeerLink` (given `settings`) reads the peer's
  `/api/settings` after its open's reads and on the peer's `settings.updated`, and stores a **strictly**
  newer order (`newerTouchKeys`) with its date as it came, then emits `settings.updated` here — equal
  dates adopt nothing, so two nodes never answer each other forever. Best effort: an older peer has no
  order, and a failing read neither logs nor takes the peer offline. Clock skew decides two edits made
  seconds apart; accepted.
- **Live state** comes only from Claude Code hooks (`hookSettings.ts` → curl to
  `<selfOrigin>/api/hook` — the configured host, loopback only for a wildcard bind — with
  `x-mojito-token` and claude's hook JSON as body; `hookMap.ts`, `hooks.ts`). `ended` is
  sticky for hooks. Read from the body: SessionEnd `reason: "clear"` or `"resume"` is ignored (a
  `/clear` or a `/resume` must not end a live session; verified on 2.1.318) and the SessionStart
  `source: "clear"` after it maps to idle, as does `source: "resume"` (a resumed claude waits at
  its prompt) and `source: "startup"` (one launched with a prompt fires UserPromptSubmit 40 ms later; a
  bare one stayed green until its first Stop); `source: "compact"` keeps an idle session idle, as no Stop
  follows a `/compact` (both verified on 2.1.347); every hook's `session_id` (a
  plain id only — it reaches a shell command) is kept as `claudeSessionId`, a change emitted;
  Notification maps to
  needs-input only for blocking types (`permission_prompt`, `elicitation_dialog`, …) — the
  ~60 s `idle_prompt` after every Stop would otherwise turn every finished session amber. A Stop
  whose `background_tasks` still lists an agent (`subagent`/`workflow`/`teammate`, never a `shell`:
  a dev server is not work) keeps the session `running` — its report starts the next turn
  (UserPromptSubmit) and the Stop after that goes idle; shown idle, a session mid-verification was
  closed as finished (verified on 2.1.316).
  **What a session says** (spec `2026-12-15-sessions-first-home-design.md`): Stop's
  `last_assistant_message` becomes `SessionMeta.lastMessage` (`closingText.ts`: plain text, at most
  300 characters, the **end** of the message — a question sits there, and cut at the start "Which one
  do you want?" was lost). The next prompt clears it (RIC-672: a question already answered stayed on the row
  for the whole turn), and while the session works `LiveMessages` (`liveMessages.ts`), on each round of the
  pane poll, reads claude's last message from its conversation file: no hook carries it before the Stop.
  Only one said after that prompt counts, the file still ending with the previous turn's until then; a file
  that has not grown is not read again. claude records some of its notes between tools as `thinking`, which is
  skipped, so the row may be one note behind (2.1.358). It goes with its conversation: a fresh
  launch, a `/clear` or a `/resume` of another one clears it, Mojito's own Resume keeps it. Optional:
  an older peer sends none. A blocked session's `alert` is the question itself (`AskUserQuestion`'s
  first one, from PreToolUse or PermissionRequest), and a generic alert ("claude is waiting for you")
  never replaces it while the session stays blocked: claude follows the question with a
  PermissionRequest and, six seconds later, a permission Notification that say less (2.1.347).
  **Which worktree it works in** (`worktreeBranch.ts`, `SessionMeta.branch`): a session starts in the
  project's checkout and moves by itself (`EnterWorktree`, or a plain `cd`), so `cwd` of the row never
  says where its work is — its Git link once opened on `main`. Every hook's `cwd` follows both (verified
  on 2.1.347; the transcript's `gitBranch` does not follow a `cd`), a subagent's (`agent_id`) is skipped.
  The branch is read from git's files, no process per tool call, and **kept once the session is back in
  the checkout** (most come back) until that worktree is gone; null = only ever in the checkout. It goes
  with its conversation, as `lastMessage`. Optional: an older peer sends none.
  `startupStall.ts` flips a session still `starting` after 20 s to needs-input (the
  workspace-trust prompt fires no hook).
- **Why a session ended** (`sessions/ends.ts`, `oom.ts`, migration 006 `sessions.end_reason`,
  `EndReason` in shared): `exited`
  (SessionEnd `prompt_input_exit`/`logout`), `other` (any other SessionEnd: a signal), `gone` (tmux
  vanished with no SessionEnd), `oom`. Each end logs `session <id> ended: <reason>` — what to grep
  in the service log. The 5 s pane poll (`paneWatch.ts`) also ends a live row tmux no longer lists
  (`gone`; only rows read *before* asking tmux, so a launch racing the poll is never reaped) — a
  claude killed outright used to show `running` until someone opened it. OOM: on Linux tmux 3.4+
  starts each pane in its own `tmux-spawn-<uuid>.scope`; `EndWatch` remembers each pane's scope
  from `/proc/<pid>/cgroup` while it lives (a failed scope is garbage-collected), and an `other`/
  `gone` end whose scope's user journal says "The kernel OOM killer killed some processes in this
  unit" within 60 s becomes `oom`. systemd's default then stops the whole scope — claude gets a
  SIGTERM, exits cleanly, and it looked like a normal close (ai-tonic, 2026-11-02) — so `make
  install-service` installs `deploy/tmux-spawn-oom.conf` (`OOMPolicy=continue`) as a drop-in for
  every pane scope. The web shows it on the badge (`lib/endReason.ts`: red for `oom`/`gone`/`other`)
  and on the ended terminal.
- **Resume** (`POST /api/sessions/:id/resume`, `launch.ts#resumeSession`): an ended claude
  session started again as `claude --resume <claudeSessionId>` (model/effort as recorded, fresh
  hook settings) under the **same id**, from the row's cwd — claude finds the id there and in the
  repo's worktrees and goes back into the worktree the session had moved to (`EnterWorktree`
  relocates the transcript, so `--resume` from the root lists nothing without Ctrl+W). New
  `createdAt` (it sorts newest, and no pane poll that read the ended row takes it for the same
  session), `endReason` cleared, Linear untouched. 404 unknown, 400 a shell or a missing cwd (an
  adopted row has none), 409 no conversation id or live (with `sessionId`); the launch lock
  answers a double tap. On the peer relay, with `POST /api/sessions/:id/remove`.
- **Resume after a reboot** (`sessions/rebootResume.ts`, `env/bootId.ts`; spec
  `2026-12-16-resume-after-reboot-design.md`): a restart of Mojito leaves its sessions alive, a reboot
  kills tmux and all of them. A reboot is a boot id (`/proc/sys/kernel/random/boot_id`, `sysctl
  kern.bootsessionuuid`) other than the stored one: `lastRun` = `{bootId, stoppedAt}`, an internal
  `settings` key never served by the API, `stoppedAt` written on SIGTERM/SIGINT. Resumed through
  `resumeSession`, which sends nothing (they reopen and wait, the human's choice): the rows the boot
  reconcile ended, and those ended `other`/`gone` from 60 s before `stoppedAt` on, since in a clean
  shutdown claude's SessionEnd may beat Mojito's stop; never `exited` or `oom`. Oldest first (a resume
  sets a new `createdAt`), the next once the previous leaves `starting` or after 30 s; one resumed, relaunched or removed since
  it was picked (its `createdAt` changed) is skipped. The round starts
  when the server **listens**: claude's first hook needs it, and a start that fails to listen must not
  use up the reboot; the new id is stored before the first resume, switch off included, so nothing is
  ever caught up later. Switch: `Settings.resumeAfterReboot` (default true), each machine its own. One
  log line each, `resume after reboot: <id> <outcome>`.
- **Session names** (`sessions/titles.ts`, migration 004 `sessions.title`): `/rename` fires no
  hook, but claude sets the terminal title to `<glyph> <name>` — the `/rename` name, else its
  automatic title (`Claude Code` until it has one; kept across `/clear`). Every 5 s one
  `tmux list-panes -a` (`livePanes`, `paneWatch.ts`) is read; `sessionTitle` takes what follows a leading
  non-letter glyph (a shell's hostname title never matches), and a change patches the row and
  emits `session.updated`. No name keeps the last one. The web shows it for sessions without a
  ticket (`sessionName`: Home's rows, sidebar, terminal header); a ticket session keeps its ticket.
- **tmux** (`tmux/tmux.ts`): always **exact targets** — `=name` for sessions, `=name:` for
  panes. tmux matches `-t` by prefix, and `mj-RIC-49` is a prefix of `mj-RIC-49x`: a bare
  target once sent Ctrl-D to the wrong claude. `hasSession` answers false only when
  tmux says the session/server is not there; any other failure rejects (unreachable is not
  dead — the pty gateway then closes 1011, retryable). **No Kill**: Mojito never closes a
  session (it was removed on purpose, with `closeSession`); claude is quit in its terminal, and
  `POST /api/sessions/:id/remove` only forgets an **ended** row (409 for a live one; the web's, since the
  relay carries no DELETE — `DELETE /api/sessions/:id` is the same, for a page on an older build). New sessions start in a
  systemd scope of their own (`outsideService`) so they survive `mojito` restarts.
- **Reconcile at boot** (`reconcile.ts`): rows with no tmux → ended; `mj-*` tmux with no row
  → adopted; ended rows whose tmux is alive → revived to idle. An adopted session's project is read
  from its id (`projectFromId`: `mj-<slug>-<suffix>`, `slug` of launch.ts, the longest mapped
  slug wins; a ticket id, `general` or no match is none), and so is the project of a row adopted
  before this (no cwd, no project) — once every adopted session landed in General.
- **Child environment** (`env/childEnv.ts`): nothing spawned gets raw `process.env` —
  `spawnEnv()`/`sanitizeEnv()` scrub `.env.local` keys (diffed at load), `MOJITO_*`, bundler
  keys; the Agent SDK additionally drops `ANTHROPIC_API_KEY`/`ANTHROPIC_AUTH_TOKEN` so it
  always runs on the subscription.
- **WebSockets** (`ws/upgrade.ts`): `?token=` required. `/ws/events` = one JSON
  `MojitoEvent` per message (fire-and-forget bus; clients refetch on every connect and
  redial with a 1 s → 15 s backoff).
  `/ws/pty/<id>` attaches only to `mj-` ids with a row; an unknown one gets close **4404**
  (the client must not reconnect); a gone tmux marks the row ended. Protocol at the top of
  `ws/pty.ts`: binary = keys, text `{"resize":{cols,rows}}` sent on **every** (re)connect
  (the pty spawns at 80x24 and only the client corrects it), 200 lines of scrollback replayed
  first. Ping/pong heartbeat reaps half-open phone sockets. `/ws/peers/<name>/pty/<id>` is the
  same terminal on a peer, relayed (`ws/peerPty.ts`; `UpgradeDeps.peers`, absent → destroyed): an
  unknown peer is destroyed, a known peer with an id that is no `mj-` id (empty, nested,
  undecodable too) is answered 4404 — the client's `exitAction` then goes to Home instead of
  redialling forever — an offline peer is answered 1011 (the client's
  backoff re-attaches), otherwise this instance dials the peer's `/ws/pty/<id>` with the shared
  token **before** completing the browser's handshake (a dial failure → 1011); if the browser
  leaves mid-dial the dial is aborted and the socket destroyed — a handshake completed on a dead
  socket crashed the server once; a late upstream is closed under a no-op `error` listener, and so
  is one whose browser handshake `ws` rejects (it answers 400 without calling back). Frames pipe both ways with their type kept. **Close-code rule**:
  1000 and 3000-4999 are mirrored (`SESSION_GONE_CODE` 4404 must reach the browser intact or its
  reconnect loop retries a gone session forever), anything else (1005/1006, 1001) becomes 1011;
  the peer side is pinged every 30 s (a sleeping Mac sends no close).
- **HTTP** (`http/`): all `/api/*` except `/health` need `x-mojito-token`; error bodies are
  always `{ error }`; `POST /api/sessions` → 201 `{session, warning?}` or `{error, sessionId?}`.
  Static web build served with SPA fallback (never for `/api` or `/ws`). Listen errors exit 1.
- **Files for a session** (`POST /api/sessions/:id/images`, `sessions/images.ts`; RIC-541): images
  and PDFs. claude's own image paste reads the server's clipboard, never the browser's, so the
  client uploads and pastes the returned absolute paths; claude turns an image into `[Image #N]`
  and reads a PDF. `validateAttachments` is the session's own check (≤ 10 files, ≤ 10 MB each;
  images by type, a PDF by type or extension, since `File.type` may be empty); `validateImages`
  stays for what reaches Linear, so the New-ticket sheet takes images only. Stored in
  `<stateDir>/images/<id>/` (0700/0600), never the repo; a PDF as `<safe name>-<hex>.pdf` (pasted
  paths are space-separated, and the name helps claude), an image under a random name; the
  extension never comes from the client's name. The body is read before any refusal: answered
  mid-upload, a browser can report a bare network error instead of it. Route and folder keep
  their names so an older peer still takes images; its 400 on a PDF reaches the user. claude attaches a pasted image path
  outside its cwd without a permission prompt and downscales big ones itself (both verified on
  2.1.312), hence the shared 10 MB cap. A PDF's path is text it must Read, which outside the
  project prompts: `buildHookSettings` allows `Read` of that session's folder only, so it applies
  from the next launch or resume (verified on 2.1.318, Mac and box, no `pdftotext` needed). Office
  files were left out on purpose: Read refuses them and claude needs the shell, which prompts
  (`.xlsx`/`.docx`/`.xls`/`.doc` all read fine once approved, on both machines). Deleted with the row
  (its Remove, an ended one only).
  The other way, `GET /api/sessions/:id/image?path` (`sessions/viewImage.ts`) serves an image path
  claude printed, for the terminal's viewer: relative to the session's cwd, `~/` from HOME, an
  absolute one **anywhere** — the token already opens a shell in every session, and a fence would
  miss claude's scratchpad (`/tmp/claude-<uid>/…`). What keeps it a viewer: `isImagePath`, a
  regular file ≤ 10 MB, the type sniffed from the bytes (a `.png` holding `.env` is 415), served
  `nosniff`, `CSP: sandbox`, `no-store`.
- **What claude said** (RIC-670, spec `2026-12-24-copy-messages-design.md`; `GET /api/sessions/:id/messages` →
  `MessagesAnswer`, `sessions/conversation.ts`): the last 50 messages as Markdown, the human's prompts among them (RIC-682,
  `author: "human"`, `readMessages(…, {prompts: true})`; absent is claude's, as an older peer sends), for the terminal's Copy, from claude's
  own `<CLAUDE_CONFIG_DIR or ~/.claude>/projects/*/<claudeSessionId>.jsonl`: the screen has them wrapped at the pane's
  width, a screenful at a time. The file is looked for by name (`EnterWorktree` moves it to another folder) and read from
  its **end** in 1 MB chunks, 64 MB at most: it reaches 90 MB, nearly all tool results. Its format is claude's and
  undocumented (read on 2.1.358): a line of another shape, or half written, is skipped; so are subagents, thinking and API
  errors. claude writes much else as the human's (tool results, skills loaded, summaries, subagents' reports, task
  notifications, a local command and its output): a prompt is told by `origin.kind` `human`, else `promptSource` typed,
  suggestion_accepted or queued, else, with neither (another claude), by not opening with a tag; a slash command sent to
  claude comes back as typed (`/name args`), one claude code runs itself (`/clear`, `/model`, `/compact`) not at all.
  `LiveMessages` reads without prompts: the row wants claude's last words. 404 `NO_CONVERSATION` for a shell or a session
  with nothing said yet. Never stored nor logged.
- **Pull / Push** (`git/`, `POST /api/projects/:name/pull|push` → `GitSyncResult`): git with no
  shell, `LC_ALL=C` (sync.ts reads its messages) and `GIT_TERMINAL_PROMPT=0`. Pull = fetch, then
  fast-forward if only behind, rebase onto `@{u}` if diverged **on a clean tree**; push = push to
  the upstream (`-u origin HEAD` with none), never forced, and a rejection for being behind runs
  the pull and retries once. Mojito never stashes and never leaves a half-done repo — ticket
  sessions share the checkout: a rebase conflict is aborted, and that or uncommitted changes in
  the way is a `conflict`, handed to the project's git session (`launchGitResolve`, opus/xhigh,
  fixed id `mj-<slug>-git`: a live one is answered `alreadyOpen`, never doubled). Failures with
  nothing to resolve (no upstream, detached, network) are 422 `{error}`; one op per project at a
  time (409). `test/git/sync.test.ts` runs real git in a temp dir with the global config off.
- **Commands** (RIC-581, spec `2026-11-13-quick-commands-design.md`; `shared/src/commands.ts`,
  `http/routes/commands.ts`, `launchCommand`): a quick command is a prompt that opens a Claude
  session in a project (`Command`: name, prompt, lucide `icon` from `COMMAND_ICONS`, `project` or
  null = every mapped project but those in `excluded` (RIC-587, spec
  `2026-11-16-commands-duplicate-exclude-design.md`; `CommandSchema` defaults it to `[]` — older rows
  and peers have none — and keeps it unique, plain-`sort()`ed, `[]` for a bound command; `commandsFor`
  honours it, so the run route 404s an excluded project; a project rename/removal renames/drops it
  there too), model, effort, `worktree` (RIC-622; `CommandSchema` defaults it to `false`, Clean
  ships `false`)). Two defaults ship, `clean` and `audit` (`AUDIT_PROMPT`: dependency audit, updates, full
  tests, a merge request; it runs unattended, so it never asks, and what is particular to a project stays
  in that repository's own instructions). The `commands` settings key stores only the **diff
  from `DEFAULT_COMMANDS`**: `items` (custom commands + edited copies of defaults) and `removed`
  (deleted default ids), normalized on every write (`normalizeCommands`: an item equal to its
  default is dropped, so it follows later changes to the shipped text). Two id namespaces: a plain
  word for defaults (`clean`), `cmd-<hex6>` for custom, so a default added later never takes a
  custom command's id. `effectiveCommands` is the list in force; a default is hidden only when it
  is **unedited** (no stored copy) and a stored command uses its shipped name — the human's own
  command wins. An edited default is never hidden by a name (hidden, it could be neither edited,
  reset nor restored); a name clash in force is refused (`CommandsSettingBody`, and the web form
  refuses a name already in force). A prompt is at most `COMMAND_PROMPT_MAX` (8000) characters:
  it is one argv entry of `tmux new-session`, and tmux refuses a command over ~16 KB ("command too
  long", tmux 3.7c), which surfaced as a 500 on Run. The stored value is read leniently
  (`readCommandsSetting`, not the write schema): an item that no longer validates (an icon dropped
  from the list becomes `zap`; a lowered cap, a repeated id or name) is dropped alone with one
  warning, never the whole setting — served empty, the next write would wipe the human's commands.
  `GET /api/commands` lists them; `POST /api/projects/:name/commands/:id` → `CommandResult`
  (`{session, alreadyOpen}`) runs one through `launchProjectSession`: a live session is answered
  `alreadyOpen`, but only if the row is **this command's** (same project, no ticket, kind claude) —
  else 409 with `sessionId` (a hyphenated slug can collide; a case-only project rename or an adopted
  row answers 409 too, the web's toast offers Open). That bodyless route runs the **stored**
  command and stays only for a client on an older build; the web uses `POST
  /api/projects/:name/commands/:id/run` (RIC-622, spec `2026-11-25-command-run-sheet-design.md`),
  whose `CommandRunBody` carries the command itself — `{prompt, model, effort, worktree}`, the run
  sheet's picks — and which never looks the id up: on a peer it is the sender's command, so a peer
  runs exactly what the sheet showed. The id only names the session (`isRunnableCommandId`: a plain
  word or `cmd-<hex6>`, else 400). `worktree` appends the ticket launch's `WORKTREE_INSTRUCTION`
  (`withWorktree`); an `alreadyOpen` answer ignores the picks. Ids are `mj-<slug>-<command id>`, so Clean
  keeps `mj-<slug>-clean` (RIC-528): a session, not git commands — "merged" must include
  squash and rebase merges, which `git branch --merged` does not see; its fixed default prompt
  `CLEAN_PROMPT` waits for the human's yes in the terminal before deleting anything. The worktree
  badge, `GET /api/projects/:name/worktrees` → `{count}` (`git/worktrees.ts`: porcelain entries
  minus the main checkout and `prunable` ones; a `GitError` is a 409), belongs to the `clean` id
  only. `POST /api/commands/assist` (`commands/assist.ts`) is a one-shot Agent SDK call (no tools,
  sonnet, 60 s) that turns a rough idea into name/prompt/icon (an icon outside the list falls back
  to the form's); its `ASSIST_PROMPT` is fixed, not a setting. A project **rename** moves
  its bound commands, its **removal** drops them (an edited default bound to it falls back to the
  shipped one) — `http/routes/projects.ts`.
  **Sync across nodes** (spec `2026-12-02-command-schedules-design.md`, Part 1): `Command.editedAt`
  (ISO, optional; absent = a default or a command older than this) is **stamped by the server**,
  never trusted from a client: `stampEdits` on every `PUT /api/settings` carrying `commands` and on a
  project rename — a command whose synced fields (`syncedFieldsEqual`: all but `editedAt` and
  `excluded`) changed gets now, an unchanged one keeps its date, an `excluded`-only change is no
  edit. Commands match **by id** across nodes. `POST /api/commands/sync` (`CommandSyncBody`: `upsert`,
  `remove`, `expected` = for every id touched, the target's command as the client read it, null =
  none) is the one write a peer may make to this instance's settings: `syncConflict` against the
  commands in force → 409 `<name> changed on <node>, check again`, nothing written (a sync never
  overwrites a version the human did not see; a known cross-build limit: an icon one build lacks
  reaches the client as `zap` and goes back as `expected`, so that command's sync is a 409 every time
  until both run the same build); `applyCommandSync` by id (an upsert keeps the
  sender's `editedAt`; `excluded` stays each node's own — an id already here keeps its, a new one
  takes the sent projects this node maps), then `CommandsSettingBody` (a name taken by another id →
  409), `settings.updated`. `GET /api/commands` (sync reads a peer, never writes it), `…/sync` and
  the `…/run` route are on the peer relay table.
- **Schedules** (spec `2026-12-02-command-schedules-design.md`, Part 2; `schedules/scheduler.ts`,
  `db/schedules.ts`, `http/routes/schedules.ts`): a node runs one of **its own** commands in a
  project at `HH:MM` of its local time, every day (`days: []`) or on weekdays (0 = Sunday;
  `canonicalDays`: unique, sorted, all seven = `[]`), with the command's model, effort and worktree
  (no per-schedule overrides). Table `schedules` (migration 008; `days`/`last_run` JSON — a `days`
  that is no list reads `[]`, since `isDue` runs outside the per-schedule guard and one bad row would
  stop every tick — plus `last_fired`, never exposed), not a settings key: the scheduler writes `lastRun` on every run and
  must not race the human's edits. ≤ 100 per node (409). The scheduler ticks every **15 s** (well
  under a minute, so every minute gets a tick; ticks may overlap — a hung launch must not stop it):
  each enabled schedule due at the local minute is first claimed with `claimMinute` (one atomic
  `UPDATE … WHERE last_fired <> <YYYY-MM-DDTHH:MM>`) — written **before** launching, so a second
  tick or a restart within the minute never fires it again and a DST fall-back's repeated minute
  fires once — then run one at a time through `launchCommand` (the command looked up as the bodyless
  run route does). **No catch-up** at boot. Outcome → `lastRun`: `started` + `sessionId`, the
  command's live session `alreadyOpen` + `sessionId`, anything else (project or command gone or no
  longer offered, missing path, a 409, tmux) `error` + the message — visible on the row, never
  silent. Each run logs `schedule <id> (<command> in <project>): <outcome>`; every change (create,
  edit, delete, a run) emits `schedules.changed`. Routes, GET and POST only (the relay has no
  PUT/DELETE): `GET /api/schedules` → `SchedulesAnswer` (the node's IANA `timeZone`, each schedule
  with its command's `{name, icon}` or null — null too when the project is no longer mapped here,
  since `commandsFor` offers an "All projects" command on any name — sorted by time then name);
  `POST /api/schedules` (`ScheduleBody`) → 201 `{schedule}`, its creation minute seeded as
  `last_fired` (one created, or moved in, at 03:00:30 for 03:00 waits for the next day, never runs
  twice across a move); `POST …/:id` replaces the editable fields (`id`,
  `createdAt`, `lastRun` kept; 404 unknown); `POST …/:id/remove` → `{ok: true}`, an unknown id
  too (a move's retry must not fail on a delete already done). Create and edit need the project
  mapped and the command offered on it (404); an id that is no `sch-<hex8>` is a 400 before any
  lookup. All four are on the relay table: a **move** between nodes is the client's create there,
  then remove here (`moveSchedule`) — a failed remove leaves it on both, never lost. A project
  **rename** moves its schedules; a **removal** leaves them, to end in `error`.
- **Session notes** (spec `2026-12-04-session-notes-design.md`; `db/notes.ts`, `http/routes/notes.ts`,
  migration 009 `session_notes`): what the human keeps from a session — a link, a document, an image
  path or a line of text (`NoteKind`: `url`, `doc`, `image`, `text`) — beside it, for any session, an
  ended one too. `GET /api/sessions/:id/notes` → `{notes}` newest first; `POST` adds (`NoteBody`: text
  trimmed, 1-2048 chars, no NUL, and valid for its kind: `url` http(s) only, `doc` ends `.md`, `image`
  `isImagePath`) → 201 `{note}`; a note of the same kind and text already there answers **200**
  `{note, existing: true}` — the table has no unique key, so a double tap is one note only because the
  `find` and the `insert` have no `await` between them; 409 at `NOTES_MAX` (200); `POST …/:noteId/remove`
  (the relay has no DELETE) → `{ok: true}`, a note already gone too (a retried remove must not fail), 400
  on an id that is no `note-<hex8>`. An unknown session is 404 `unknown session: <id>`, worded on purpose:
  the web tells it from an older peer's catch-all 404 by those words. Every change emits
  `notes.changed {sessionId}`; the peer links ignore it (a peer's notes are read on demand, never in its
  snapshot). Lifetime: session ids are reused across runs (a ticket relaunched, Clean, a command, the git
  session) and `sessions.insert` replaces the ended row, so `record(deps, session, fresh)` in `launch.ts`
  clears the id's notes on every fresh launch and **Resume keeps them** (the same conversation);
  an ended row's Remove drops them. All three routes are on the peer relay table.
- **Folder picker** (RIC-585, `GET /api/fs/dirs?path` → `DirList`, `fs/dirs.ts`,
  `http/routes/fs.ts`): a folder's subfolders, for the Path field in Settings. `path` absent or
  empty = HOME, `~`/`~/…` expanded, else absolute, then `resolve`d (`..` and a trailing slash
  are fine). Hidden folders (leading `.`) are never listed, a symlink to a folder counts, a broken
  or unreadable child is skipped; `git` marks a `.git` entry (a worktree's file too). 400 relative
  or NUL, 404 missing or not a folder, 403 unreadable, 504 after 10 s (a stale network mount hangs a
  `stat` for good). On macOS HOME's Desktop/Documents/Downloads are never probed for `.git`: from the
  LaunchAgent's node that raises a privacy prompt on the Mac's screen, and a "Don't Allow" sticks to
  the process and its sessions. Not fenced to HOME (the token already opens
  a shell) and not on the peer relay's table: Settings edits this instance only.
- **Docker** (RIC-637, spec `2026-12-01-docker-panel-design.md`; `docker/`, `http/routes/docker.ts`):
  the Engine API over its unix socket (`node:http` + `socketPath`, no dependency, unversioned
  paths) — `DOCKER_HOST` if `unix://`, else the first of `/var/run/docker.sock` and
  `~/.docker/run/docker.sock` that exists, asked on every request (Docker Desktop may start later).
  `GET /api/docker` → `DockerAnswer`: a daemon that is off, missing or forbidden is a **200**
  `{available: false, reason}`, never an error. `POST /api/docker/containers/:id/:action` and
  `…/stacks/:stack/:action` (`start|stop|remove`; id 12-64 lowercase hex, stack the Compose name
  rule, both 400 before Docker is asked) → `{ok, keptVolumes?}`. A stack is every container with
  that `com.docker.compose.project` label — the Supabase CLI's stacks carry it but have no compose
  file. Stack Start/Stop act on the containers not yet in that state, in parallel, no dependency
  order (Supabase's `restart: unless-stopped` recovers one that beat its db); 304 is success.
  Remove is a POST (the relay carries no DELETE), never forced: a live container (`isLive`:
  running/restarting/paused) is a 409; a stack's labelled networks go too, best effort. Volumes
  only with `RemoveBody {volumes: true}`: the removed containers' volume mounts (not labels —
  `cerca-partner_mongodata` has none; binds never), each skipped when another container still
  mounts it (`keptVolumes`).
- **Dev servers** (spec `2026-12-02-dev-servers-design.md`; `devservers/`, `http/routes/devServers.ts`):
  every **php** or **node** process listening on a TCP port, for the Docker page — sessions leave
  `artisan serve`/`vite` behind (the Mac once had eight orphaned `php -S` workers for 17 hours).
  The runtime comes from the **executable**, never the command line: `next dev`'s server renames
  itself `next-server (v15…)`, and Herd's php lives under `Application Support`. macOS: `lsof -nP -a
  -iTCP -sTCP:LISTEN -Fpcn` (exit 1 with nothing = empty), whose `c` is the kernel's executable name
  (kept through a rename); cwd from `lsof -d cwd`. Linux: `ss -Hltnp` — lsof there skips a process
  whose name holds a `)` — with the executable and cwd from `/proc/<pid>/exe|cwd` (` (deleted)`
  dropped). Both: one `ps -A -o pid=,ppid=,pgid=,etime=,command=`; a failing listing or ps is
  `available: false`, a failing cwd only blanks the folder (a stale network mount hangs lsof).
  `php`/`node` plus a version count (`php84`), `php-fpm` does not. A server is one
  process group **and** one top command (the highest php/node ancestor in the group): `php -S`'s
  orphaned workers are one, a php and a node one shell started without job control are two; its
  `pid` is its oldest top's. Mojito's own process group is never listed (in `pnpm dev` it holds its
  Vite too; another Mojito instance is listed like any node). `GET /api/devservers` →
  `DevServersAnswer` (no lsof is a 200 `available: false`); `POST /api/devservers/:pid/stop`
  re-scans first (a pid that no longer tops a server is a 404: never signal a reused pid) and
  signals each listener plus its php/node ancestors **in the group only** — the chain stops at any
  other executable, so the shell or claude that shares a group with its server lives — SIGTERM,
  5 s, then SIGKILL (`forced`), 1 s more; EPERM is a 409. No Start (nothing knows how to), no Delete.
- **Machine load** (spec `2026-12-16-machine-status-design.md`; `machine/`, `http/routes/machine.ts`):
  `GET /api/machine` → `MachineStatus`, the whole machine's CPU (with its load averages), memory, disk and network for the
  Services page. Nothing runs between requests: CPU and network are averages since the previous
  reading (the page's poll), or over 500 ms when there is none under 15 s old; a reading under 1 s old is
  answered again. A part that cannot be read is null, always a 200. macOS memory comes from `vm_stat` (anonymous less
  purgeable + wired + compressed), never `os.freemem()`, near zero there whatever the load; network
  counts `en*` there, the default route's interfaces on Linux — loopback, containers and Tailscale
  would count twice. `env/runTool.ts` runs the system's tools for this and the dev servers.
- **AWS login** (RIC-661, spec `2026-12-20-aws-login-design.md`; `aws/`, `http/routes/aws.ts`): `aws login
  --remote` in two requests, for a phone. `GET /api/aws` → `AwsAnswer`: the config file's profiles with a
  `login_session` (SSO, key and role profiles have another way in), each with its state from `sts
  get-caller-identity` (`expired` = the CLI says to run `aws login`; offline is `unknown`, with its words).
  `POST /api/aws/logins {profile}` → `{id, url}`, the link the command prints; the process then waits for its
  code. A login still waiting is **answered again**: a double tap is one login, and a phone that reloaded the
  app while its owner was on AWS's page gets the link its code belongs to; `fresh: true` drops it for a new link. `POST …/logins/:id/code` types it:
  the CLI ends on the first bad code, so `cleanCode` checks it first (base64 of `state=…&code=…`, `state` the
  link's own, whitespace dropped) and a bad paste is a 400 that leaves the login waiting; every other failure
  ends it, and the same code sent again gets the same answer for 10 minutes (a connection dropped meanwhile). Only the code is written, then the input is **closed**: signed in with another account, the CLI
  asks "overwrite?" before saving anything and fails there (a 409 naming both), so a profile never changes
  account. One login per profile, several at once, in memory, killed 10 minutes after it was last asked for;
  the link and the code are never logged. **A new profile** (spec `2026-12-20-aws-add-profile-design.md`) is the same
  login with `region` in the body: the CLI creates it, only once signed in, so a login given up leaves nothing. A
  name in the config or credentials file, of any kind, is a 409 (the CLI would take over a section with no
  credentials); another region replaces the waiting login. The CLI does not save a region given as an option, so
  `finish` then runs `aws configure set region`, its failure a `warning` in a 200: the sign-in worked.
- **DigitalOcean login** (spec `2026-12-20-doctl-login-design.md`; `doctl/`, `http/routes/doctl.ts`): `doctl auth login
  --no-browser` in two requests, the AWS login's twin. An account is a doctl **auth context**. `GET /api/doctl` →
  `DoctlAnswer`: `auth list`, then each context's `account get` (email, team; `expired` = a 401 or a session that could
  not renew, `signed-out` = no token), **one at a time**: a check may renew an OAuth token and rewrite the config file,
  and two at once could lose a refresh token. `POST /api/doctl/logins {account, fresh?, new?}` → `{id, url}`, one waiting
  login per account, answered again as AWS's; `new` refuses a listed name (409), else an unlisted one is a 404 (doctl
  creates the context only once signed in). DigitalOcean shows no code: after the approval the browser goes to the
  link's `redirect_uri`, `http://127.0.0.1:<port>/callback?code&state`, which a phone cannot load, so the human pastes
  that **address** — `POST …/logins/:id/callback {address}`: `callbackUrl` checks the link's own `state` first (a
  wrong one ends doctl's login) and wants a `code` or DigitalOcean's `error`, a bad paste a 400 that leaves it waiting;
  Mojito then GETs the **link's** `redirect_uri` (never a host from the paste) and answers doctl's exit. A browser on
  the machine itself completes the redirect alone: `GET …/logins/:id` → `DoctlLoginStatus`, which the sheet polls
  every 2 s. **Each login runs on a private copy of the config** (`--config`, a 0700 temp folder): on success `auth
  login` writes back the whole file as it read it at its start — verified, one login erased another's account and
  reverted a token renewed meanwhile — and makes its context the current one. So `save` copies only that account's
  token (`default`'s is the top-level `access-token`) and `oauth-tokens` entry into the real file (`mergeContext`:
  read fresh, YAML **1.1** both ways as doctl's Go parser — a context named `y` stays quoted, a section is never an
  `!!omap` — renamed into place, serialised with the checks), then wants `auth list` to show it; the current context
  never moves. The real file is `doctlConfigPath` (`DIGITALOCEAN_CONFIG`, else Go's user config folder; macOS's is
  untested). A failed callback or 20 s without an exit ends the login, so a new link starts over; the list stops
  checking after 20 s.
  doctl keeps whichever account signs in, with no question: the answer carries `Signed in as`'s email, and the sheet
  says when it differs from the one listed before. Verified on doctl 2.0.0 against a fake OAuth server
  (`--oauth-server`, `-u`), which is also how to walk it through without an account.
- **Git graph** (RIC-505, `git/graph.ts`, `ticketBranch.ts`, `defaultBranch.ts`, `commit.ts`,
  `http/routes/gitGraph.ts`): read-only — `GET /api/projects/:name/git/graph?skip&ticket&branch`,
  `…/git/commits/:hash` and `…/commits/:hash/diff?path&from`, and the branch's **Changes**:
  `…/git/compare?base&head` → `BranchChanges` (`open`: the diff from the merge base, its `commits`
  and files with counts; `merged`: the merge commit is the **oldest** commit on the base's first-parent
  line `head..base` that contains the head, counted only when it is a merge whose **first** parent
  does not — which also finds a branch merged through an intermediate branch — else `none` with
  reason `no-own-commits`; `even`) and `…/compare/diff?base&head&path&from`; `CommitFile.added/removed`
  come from `--numstat -z` (absent for binary, and from an older peer) — plus `POST …/git/fetch` → `{ok:
  true}`, the graph page's Reload: a plain `git fetch --quiet` (30 s), which moves only
  remote-tracking refs. Without it the graph showed what the last fetch saw, and a merge made on
  GitLab's web UI left `origin/main` behind under every Reload (Factorybook, 2026-12-10). One fetch
  per checkout at a time (a second joins it: two race for the ref locks); a failure is a 409 with
  git's words. Nothing else writes. Reads run through `readGit` (10 s), Pull/Push keep `runGit`
  (120 s). Hash shape (`isValidHash`) and ticket shape (`isValidTicket`, both in `@mojito/shared`)
  are checked before any git call, the hash is resolved with `rev-parse --verify` and only the full
  one goes on. A page is 200 commits (git asked for 201 — the extra only says `hasMore`), files cap
  300, diff cap 256 KB cut at a line end. A `GitError` is a 409 with git's words (500 chars; a
  timeout reads `git did not answer within N s`, a NUL in `path`/`from` is a 400 before git);
  `GitError.exitCode` is null on a timeout, so a commit is "not found" (404) only on exit 1 — a
  timeout or "not a repo" must not read as a missing commit. `findTicketBranch` (the ticket id as a
  whole token of a branch name; local beats `origin/`, then worktree, then newest) is pure and
  reusable — a merge gate can ask it the same question. `branch` (the strip's menu, spec
  `2026-12-11-pick-branch-design.md`) is a name checked by shape only (`isValidBranchName`; with
  `ticket` a 400) and matched against the listed refs (`findNamedBranch`: exact, never a tag, local
  over `origin/`), never handed to git; the first page also lists every local then `origin/` branch
  (`branches`, `listBranches`: newest first, `worktree`, `checkedOut`). Diff pathspecs are `:(top,literal)<path>`:
  name-status paths are repo-root-relative and a project may be a subdirectory of its repo, and a
  name must not be a glob.
- **Docs** (RIC-506, `docs/`, `http/routes/docs.ts`): read-only — `GET /api/projects/:name/docs?ticket|branch`
  → `DocList`, `…/docs/file?path&ticket|branch` → `DocFile`. The root is the project checkout, unless the
  ticket's branch (`findTicketBranch`) is checked out in another live worktree: then that worktree
  plus the checkout's `--show-prefix` (`docRoot`; any failure → the checkout). `branch` (a session without
  a ticket: `SessionMeta.branch`; with `ticket` a 400) picks its worktree the same way, matched against the
  worktree list only; `DocList.branch` names the worktree read, and a relative document it lacks is read
  from the checkout, where the session may be back. The list is `git
  ls-files -z --cached --others --exclude-standard` of `:(icase)*.md` in the root (`.gitignore`
  respected, nested worktrees never descended into, `-z` so odd names arrive as themselves), each
  `stat`ed, newest first; only that call may fail the list (409 with git's words). A ticket's own
  are the id as a whole token of the path (`ticketToken`, shared with `findTicketBranch`) ∪ `git grep
  --no-full-name -F -w -i --untracked` on bodies ∪ the md its branch touched against its base — best-effort;
  `CLAUDE.md` lands in every ticket's group (it cites them all). v2 sessions work in the checkout,
  so the id is what finds a ticket's spec, not a branch. The path guard (`resolveDocPath`) answers
  400, never 404: `isDocPath`, a relative path stays inside the root, an absolute (or `~/`) one only
  inside one of the repo's live worktrees, re-checked after `realpath` (still inside, still `.md`:
  a `notes.md` symlinked to `.env` is refused). Read from disk, so an
  uncommitted spec is readable; over 512 KB → 413.
- **Create-ticket task** (`tasks/`): Agent SDK `query()` with `settingSources: []`,
  `tools: []`, an in-process MCP (`mojito-linear`: `list_labels`, `create_issue`) bound to the
  task's team/project, at most one issue per task; the starting status (`INITIAL_STATUSES`: Todo,
  the default, or Backlog — the sheet's toggle, `input.initialStatus`, a task stored before it reads
  Todo) is bound the same way and is no tool parameter; a task that created its issue is `done`
  even if the stream throws afterwards (retry must not duplicate). Images are validated
  (png/jpeg/gif/webp, ≤10, ≤10 MB) and uploaded to Linear **before** the task row exists.
  A project only a peer maps is filed **here** too (RIC-643, spec
  `2026-12-06-new-ticket-peer-projects-design.md`): `POST /api/tasks` takes its Linear team key
  from the first online peer mapping it (`PeerRegistry.teamKey`; `PeerLink` keeps each project's key
  from the `/api/projects` it reads, never in the snapshot) — never from the client — and stores it
  as `input.teamKey`, so a Retry needs no peer; the runner prefers this instance's mapping. The task
  card and Retry stay on this board; the ticket shows on the peer's board after its poll.
- **Peers** (`peers/`, `http/routes/peers.ts`; spec `2026-10-31-mojito-peers-design.md`): other
  Mojito instances (the Mac, this box) whose sessions, live and ended, every client shows. `MOJITO_PEERS` is
  a comma-separated list of their URLs; a peer's name is the first DNS label of its host (the
  whole hostname for an IP or a dotless host), a duplicate or a non-http(s) URL fails boot.
  `MOJITO_NAME` names this one (default: the hostname up to its first dot) — set it to the tailnet
  machine name so every client calls a machine the same. **All instances share one
  `MOJITO_TOKEN`**: each would hold the other's anyway, and it is what lets a client open a peer
  through the `?token=` handoff with the token it already has. `PeerLink` (one per peer, never
  awaited at boot) dials the peer's `/ws/events` with the shared backoff, pings it every 30 s
  (a sleeping Mac sends no close), reads `/api/sessions|projects|tickets` (10 s each) on every
  open, then patches the snapshot from `session.*`, `tickets.changed`, `projects.changed`
  (emitted by `projectRoutes`); each change is `peers.updated` on the local bus. `PeerSnapshot.sessions` are the
  live ones, `ended` the others (spec `2026-12-19-peer-ended-sessions-design.md`), kept apart so that "live"
  needs no check: `GET /api/peers` always carries `ended`, an event **only when it changed** (absent =
  unchanged, `replacePeer` keeps the list held), since a working peer emits often and they are dozens of rows. So a late
  `GET /api/peers` landing over such an event would never be corrected: `applyEvent` drops a read in flight and
  makes it again. A close
  empties the snapshot: offline shows no sessions. A failed read closes the socket after
  `retryDelay(failures in a row)` — the stream's backoff restarts on every open, so a peer that
  opens but cannot be read would otherwise be re-dialled every second. A bad-token ws upgrade is
  answered `401` (not just destroyed), so the dialling side logs "token rejected (401)"; a link
  logs one line per offline stretch.
  No echo: a peer's `/api/sessions` is only its own. Paths never leave a peer in the snapshot
  (names only); the in-place relay below does carry them — image upload answers the peer's
  absolute paths to the browser, and the viewer, docs and git calls send paths back.
  `GET /api/peers` → `{self, peers}`; `POST /api/peers/:name/sessions` forwards a `LaunchBody`
  and answers the peer's status/body verbatim (offline/unreachable/non-json 502, no answer in
  30 s → 504 "may still be starting"). Besides that launch, a peer's session opens **in this
  client** (spec `2026-11-02-peer-sessions-in-place-design.md`), so the browser only ever talks to
  this instance: an **allowlisted** HTTP relay, `/api/peers/:name/<rest>` (`peers/relay.ts`,
  `matchRelay` + `relayRequest`), and the pty relay above. The table is image upload
  and view, what claude said in a session (GET), an ended session's Resume and Remove, the git graph/commit/diff, the branch compare and its diff, and Reload's fetch, the docs list/file, the commands list (GET, for sync), the command sync (`POST commands/sync`: commands only, the one settings write on the table), a command's `…/run` (the body is the command), the schedules (list, create, edit, remove), a session's notes (list, add, remove) and the
  Docker panel's list and actions, its dev servers' list and Stop, the machine's load and the AWS and DigitalOcean logins (its Delete and the ended session's Remove are the table's destructive entries, by design) — nothing else (not settings, hooks, projects; no DELETE either, and there is no Kill): off the table is 404, so a client bug
  cannot write a peer's settings beyond its commands (the touch keys and quick prompts are only ever read from a peer, by its link). Each segment is decoded and must be one plain name (no
  `.`/`..`/`/`); the literal segments are matched verbatim and only the `:param` slots are
  re-encoded into the peer URL; the body is streamed (never parsed, the peer
  validates it), the response comes back verbatim with only `content-type|length`, `nosniff`,
  `CSP` and `cache-control` (the viewer's `CSP: sandbox` survives the hop); offline → 502 without
  trying, no answer in 30 s → 504 (the limit is the peer's headers: it is cleared once they
  arrive, so a slow upload or download is never cut); only `x-mojito-token` and the request's
  `content-type` go to the peer. Ids are unique per
  instance only (`mj-<slug>-git` exists on every instance with that project): the host is always
  part of an address.
  Mac setup: `tailscale serve --bg 8700`, the same `MOJITO_TOKEN`, each instance listing the
  other in `MOJITO_PEERS`.

## Web

- Pure logic lives in `src/lib` and is unit-tested in node (no jsdom); components are glue.
- `lib/eventStream.ts` + `hooks/useEvents.ts`: refetch everything on each ws connect and on
  `visibilitychange`; events patch the query cache.
- **Home** (`/`, `components/home`; spec `2026-12-23-home-by-project-design.md`) is every active session, then
  everything by project. Split by status first and by project second (before 2026-12-23), one project's name
  stood in four places and its sessions in two more: the human found it confusing. The sessions and the
  projects load apart: one that fails says so in its own place, with Retry, and the other stays.
  **Active sessions** (`SessionSidebar`, the terminal's sidebar itself; `lib/homeSessions.ts`): every live one, this instance's and online peers'
  (`liveEverywhere`; a live tmux never disappears from the UI), ticket ones included, by project (alphabetical,
  General last), then machine (this one first), newest `createdAt` first, never reordered by state, never
  touched by a filter. From 1024px a fixed 18rem column on the left, there on the terminal's page
  too, so opening a session leaves the list where it was; on Home it cannot be hidden and stays when empty, so
  the page never shifts. Narrower, the first part of the page. Project and machine are named once
  (`SessionGroups`), never on every row. A row is one link to its
  terminal (`data-card-focus`): name, the message's end (`rowMessage`: the alert when blocked, else
  `lastMessage`, muted while working; `closingTail` keeps the last whole sentences that fit, never
  parting a question from what follows its colon, and fills up with the words before when they are less than
  half of what fits; 200 characters of a finished turn, 80 of one at work, whose row changes every few seconds), the state's word and since when (an idle one the time
  alone: its state is the dot). An offline peer is one line at the foot. `main` must stay without
  `@container`: it can become the containing block of the fixed column.
  **Projects** (`Projects`, `ProjectBlock`; `lib/homeBlocks.ts`): the heading with `FilterBar`, the
  created-tickets strip, the project line, then a block per mapped project, by name; a project only a session
  knows (a peer's, one no longer mapped) has one too, without actions, and General is last, when it has a
  session. A block's heading stays under the top bar while the block scrolls: whose tickets these are is always
  on screen. In it: its active sessions, a compact line each (the same as the column's, on purpose, as a
  ticket's is also on its card; no `data-card-focus`, so `j`/`k` do not stop twice), its ended ones, Todo → In
  Progress → In Review (`statusColumns`: an empty column keeps its place, so they line up down the page;
  "Other" only for a custom status), its backlog, closed at the foot. By the block's own width
  (`@container/block`): from 60rem the sessions are a first column, from 48rem they stand over the columns,
  narrower the statuses are one under the other, In Review first (`columnsAsList`) — both are rendered and CSS
  picks one, nothing measured, no jump. A project with no active ticket is one line that opens its ended
  sessions and backlog. Todo and In Review (`CAPPED_COLUMNS`) show `TODO_CAP` cards and "Show N more" unless
  `capsTodo` says a filter narrows or the project is alone.
  **Folds** (`lib/homeFolds.ts`, `hooks/useFolds.ts`): only the human folds a block; kept in this browser
  (`localStorage` `mojito-home-folded`). A folded heading still counts its tickets and sessions, with an amber
  dot when one waits. A filter on tickets, or a project alone, holds every block open without touching the
  kept choice (a match must not hide in a fold); a fold made meanwhile lasts until the search changes, and
  is not there when that search comes back (`foldsUnder`).
  **Ended sessions** (`endedLoose`: this instance's, without those whose ticket has a card here, and every
  online peer's, all of them, since the ticket sheet cannot resume those) are closed under "N ended" in their
  project's block (`EndedList`): by machine, the `TODO_CAP` latest of each then "Show N more", with Resume,
  Remove (`hooks/useRemoveSession.ts`: off at once, a 3 s Undo toast, then the session's node forgets it) and
  "Remove all" — this project's only, two taps, the second says how many and on how many machines
  (`removeAllLabel`: the peers' too, shown or not). With the tickets failed the blocks still show their
  sessions, and every ended one: nothing tells which have a card; a filter on
  tickets then drops none of them. The project line then lists every project uncounted (`projectLine` with null tickets): "nothing open"
  would be untrue. With this instance's sessions failed, the column keeps the peers' under the error, without a count.
  Tickets are read from Linear page by page (`listOpenIssues` follows `pageInfo`, at most 20 pages of
  100): cut at the first 100 the board once dropped tickets silently. Tasks (`TaskStrip`) wear neutral
  pills (a spinner, a check; red only for Failed: emerald and sky are a session's); the created ones fold
  into one "Created" row whose ids open their ticket's sheet once the ticket is here (`taskTicket`: the
  poll after creation; closed since), else link to Linear, and whose Clear archives them all.
  An In Review card's Done (`hooks/useQuickDone.ts`, `lib/deferred.ts`) takes the ticket away at once with
  a 3 s Undo toast, and only then writes Linear; the pending set is module-level (leaving Home neither runs
  nor drops it), and the ticket stays hidden until the tickets refetch after the write (a refusal brings it
  back with an error toast). Errors: a banner (`Banner`) is neutral with the warning tone on its icon only —
  amber fills are a waiting session's — and a failed refetch says since when the data is unchanged
  (`refreshBanner`) with Retry.
- **A session's state** is one word from the human's side, from one look-up (`lib/sessionState.ts`,
  `stateLook`; rows, cards, sheets, sidebar, palette): Starting, **Working**, **Your turn** (idle: "Idle"
  hid sessions that were waiting for an answer), **Needs you** (blocked), Shell (it has no turns, no hook
  ever moves it), or how it ended. Only Needs you is a filled pill (`StateBadge`): borders on the others
  read as buttons. Working and Your turn are never written out, anywhere (`dotSaysState`, by the human's
  request: a fresh session at its prompt read Working, one with a shell still at work Your turn): the dot
  alone, the word only its name for a screen reader. "Waiting" in counts, the title and the announcer means Needs you alone.
- Colour: a ticket's status is a filled pill (`StatusBadge`): violet In Review, blue In Progress (the
  `review`/`progress` tokens of `index.css`), neutral otherwise — emerald, sky, amber and red mean a
  session's state, always through the `index.css` tokens (`text-success`/`info`/`warning`/`danger`, the
  `attention` fill), which keep 4.5:1 in both themes; never a raw palette class; `test/themeContrast.test.ts` holds the tokens to it. The rest of the palette
  (`index.css`, chosen 2026-12-02) is shadcn's neutral greys and **lime** as the one accent (`primary`,
  `ring`, `selection`): the primary action (New ticket, Launch, Save), focus, a selected row, a picked
  project, an active favourite, a switch — never a state. Mint-tinted greys were tried and read as too
  green. The teal bands that headed a project's group (RIC-649) went with the sessions-first Home: the
  space above a name is enough. A label stays an outline pill with a dot in its Linear colour (RIC-608:
  `TicketSummary.labelColors`, optional for older peers, `#rrggbb` only — checked on the server and again
  by `lib/labels.ts`, it reaches a style). Priority (RIC-610, `lib/priority.ts`, `PRIORITIES` in shared,
  `PriorityIcon`): within each status of a project, and in its backlog, tickets go Urgent → High → Medium → Low → No
  priority, then by number — always, no sort switch. The card shows a neutral mark before the id (none for
  No priority); the ticket sheet's priority pill beside the status sets it on Linear (optimistic, rolled
  back on refusal).
- **The project line** (`ProjectLine`, `lib/projectLine.ts`) is one way to move between projects: All
  projects, each project with active tickets and its count (before filters, so it never changes as one
  picks), then "N with nothing open", a menu of the rest ending in Add project. A name shows only that
  project (`pickProject`), as the name on a block's heading does; again on it or All projects clears; it
  writes the same url filter as the sheet, where several can be picked (all lit); a picked one is always on
  the line, mapped or not — hidden, it could not be cleared. With exactly one picked, New ticket and New
  session start on it.
- **A project's actions** (`HeadingActions`, spec `2026-12-15-project-heading-actions-design.md`) stand on
  its block's heading, wherever it is shown, as icons named by their tooltip, the human's choice for this row:
  New ticket and New session (both starting on the project), Git graph, Pull, Clean, then More — by name: Push,
  Docs, the other commands, Manage commands. A heading under `@lg` of its own width has them all, by name, in
  one "…" menu. General has New session alone. Both forms are on the page, so what runs is read from the mutation cache
  (`gitSyncKey`): a Pull disables every copy; a Push spins on More, its item being gone with the menu.
  Pull / Push (`useGitSync`, `lib/gitSync.ts`) — a toast, or on a conflict the git session's terminal.
  Clean (`hooks/useProjectCommands.ts`, `splitCommands`) says beside its icon how many linked
  worktrees there are (`worktreeLabel`; nothing at 0), `worktreeKey(project)` under `qk.worktrees` (re-read
  on reconnect) with a 30 s `refetchInterval` — worktrees come and go with sessions, which emit nothing
  about them. A command opens its
  **run sheet** (RIC-622, `sheets/RunCommandSheet.tsx`, held by `Projects`: a poll moving a
  project's last ticket must not close it):
  its prompt (read-only, clamped), Run on (`freeLaunchHosts` for the project, with peers: every
  host listed, one that cannot run it disabled with why), Model / Effort, "Work in a worktree" —
  all starting from the command, for this run only, never saved. Run is `hooks/useRunCommand.ts`
  (`commandRunPath` through `hostApi`; the session into `qk.sessions`/`qk.peers`, toast
  "Started"/"is already open" naming a peer, then its terminal; a 409 with `sessionId` offers
  Open; an older peer's catch-all 404 reads "runs an older Mojito", `commandRunError`).
- **The top bar** (`TopBar`) starts every page, the terminal from 1024px only (see there): "Mojito" — with peers this machine's
  name too, a menu of the others, each a plain link to its own client (`peerHref`, `?token=` handoff, the
  **same tab**, so Back returns; in an installed web app another origin is out of scope, so the platform
  may open the browser; not ours to fix) — the pages, icon and name (`lib/pages.ts`), the amber "N waiting" pill
  (`WaitingPill`, off Home: it opens the longest waiting session), New ticket (the bar's one lime button)
  and New session, preselecting the page's project and host. Under 56rem of its own width the names fold
  into `PagesMenu`; below `sm` the two actions go there too, or on Home to a bar along the bottom edge
  (`PhoneActions`, Home keeping `PHONE_ACTIONS_SPACE` free under it). A page's own header row is its child:
  one sticky block, whose height it publishes as `--top-bar`. Git graph and Docs drop the bar below `sm`
  (`phone={false}`): their own header, with Back, takes the pill and the menu.
- **Git graph page** (RIC-505, `/git/:project`, `components/git`, `lib/git`, `hooks/useGitGraph.ts`):
  `ticket`/`branch`/`changes`/`commit`/`file`/`from` are the only view state (`lib/git/url.ts` is the one codec —
  `gitHref` for entry points, `parseGitSearch` drops what makes no sense; a ticket wins over a branch).
  The strip's branch name is a menu (`BranchMenu`) of every branch the first page lists: the checkout
  (clears the pick), Local, On origin; a pick **pushes** `?branch=` and drops the rest, so any branch,
  ticket or not, has its chain and Changes. A pick the answer does not carry (gone, or an older peer
  that ignored `branch=` and answered its checkout) is no highlight at all, "No branch <name>"; an
  older peer sends no `branches`, so it shows no menu. Entry points: a project's actions,
  ticket sheet (ticket highlighted), terminal header (`sessionGitHref`: the ticket's branch, else
  `?branch=` the session's worktree's; absent for General).
  `gitKeys` lives **outside `qk`** on purpose: `useEvents` invalidates every `qk` value on each
  reconnect, and the graph is a snapshot — rows jumping under the reader is worse than one fetch
  behind. `gcTime: 0`: each entry to the page is a fresh read, never a refetch under the reader.
  No focus/reconnect refetch; Reload and a Pull/Push (every outcome, a conflict too —
  `useGitSync` invalidates `gitKeys.graphs(project)`) refresh it. Reload fetches first
  (`fetchRemote`), then re-reads; a failed fetch still re-reads and says why under the header
  (`lib/git/fetch.ts`: an older peer's catch-all 404 reads "runs an older Mojito"). Opening the
  page never fetches. `pageCommits` drops commits a
  later `--skip` page repeats when the repo moved between pages. "Is there an in-app entry
  behind" is react-router's `window.history.state.idx` (`useBackOr`, `lib/git/sheetNav.ts`), never
  `location.key`: a `replace` keeps idx but changes the key. `changes=1` (only without a valid
  commit; `file`/`from` survive it) opens the branch's **Changes** in the commit sheet's place: the
  strip's Changes button (`changesRange`) and the ticket sheet's Changes link (`FileDiff`;
  with Git it follows the ticket's session host, a peer's when it runs there). A merged branch is
  one **replace** to its `commit=`. `ChangesView` shows every file's diff in one scroll — sections
  load lazily near the viewport (`useDiff`/`useBranchDiff` take an `enabled` flag), start folded by
  `initialCollapse` (Deleted, Binary, "Large diff" over 400 lines), `PatchBody` memoised — with the
  file index beside it from the sheet body's `@3xl`, else a sticky "N files" menu below the header
  (so the xl beside panel, ≤ 48rem, shows the menu). The scroll-spy goes through
  `createCurrentStore` + `useSyncExternalStore`, so a change re-renders the index only, no section.
  File picks **replace** the url, so closing is one step (`closeMove(index)`), from a diff too.
  From `xl` the commit sheet is a non-modal panel beside the graph (`beside`,
  `COMMIT_PANEL_ON_WIDE_CLASS`, `--commit-panel` wide; the page pads its right by as much): a tap
  on another row (`data-commit-row`) switches the commit with a **replace**, so closing still lands
  on the graph; anything else outside closes it. First load scrolls to the tip only with a ticket or a pick (the project view opens at the top). Only
  a named branch (a ticket's, a pick) says "merged", never the checkout's strip nor the base's twin
  (local `main` against `origin/main`) — a branch 0 ahead of its base there is only behind; no base → no chain, nothing dimmed.
- **Docs page** (RIC-506, `/docs/:project?ticket|branch&path`, `components/docs`, `lib/docs`,
  `hooks/useDocs.ts`): `lib/docs/url.ts` is the codec (`docsHref` drops a leading `./`); opening a
  document pushes, so Back steps document → list → origin. Entry points: a project's actions,
  ticket sheet (beside Git), terminal header (absent for General), and `.md` paths in the terminal — these two by
  `sessionDocsHref`: the ticket, else the session's worktree's `?branch=`, named under the list's title.
  With a ticket the list shows its group first, then "All documents". `docKeys` lives outside `qk`
  (as `gitKeys`), `gcTime: 0`, no focus refetch: each entry reads afresh, Reload resets. Below
  `@5xl` one pane, the document or the list; from `@5xl` (the column's own width) the list stays
  beside the open document (its row `aria-current`, "Pick a document" when none), so the list is
  read under an open document too; from `lg` the page is one screen tall and each pane scrolls
  (a new document starts at its top), a phone scrolls the page. `MarkdownView`: `react-markdown` + `remark-gfm`, no raw HTML,
  `prose` from `@tailwindcss/typography`; links by `classifyHref` — http(s) a new tab, mailto plain,
  a relative `.md` the viewer (resolved against the document's directory, climbing above a relative
  root is inert), anything else inert text; images show their alt text only (no fetch).
- **Ticket filters** (RIC-502): project (multi), status, priority (multi, `priority=` with
  `urgent|high|medium|low|none`, RIC-610: canonical order Urgent → No priority; `none` also takes a
  ticket with no priority sent), label (multi, `label=`, RIC-609: any of
  them, by exact name; the sheet offers the loaded tickets' labels plus a selected one gone since,
  `sheetLabels`), active sessions (`live=1`, RIC-549: a ticket with a live session), text — the url is
  the only state
  (`lib/filters.ts` codec, `hooks/useBoardFilters.ts`). Writes **replace** the history entry
  (Back leaves Home, not one chip). `q` keeps its spaces in the live url (trimming would
  eat the space typed between two words); `canonicalSearch` trims it, and favourites are saved
  in and compared by that form. Its projects sort with plain `sort()`, never the device's
  locale (favourites compare as strings across devices), and so do its labels; display order (groups,
  project line, sidebar, sheet) is `byProjectName`, `localeCompare(b, "en")`. The search field keeps a
  local draft: react-router 8 applies
  navigations asynchronously in a transition, so a url-controlled input loses caret and
  keystrokes. Search is the least used control, so it never takes a row (`FilterBar`, in the Projects heading's
  row): from `@5xl` of that row's own width (`@container/toolbar`) it is one line — favourite chips, a
  compact search that widens while focused, Filter; below it search is an icon that opens the field in
  place of the chips (focused within the tap, `flushSync`, for iOS's keyboard; kept open while it holds a
  search). `/` focuses it unless something editable, a dialog or a menu has the keyboard; Escape leaves it.
  On the one-line row the active filters show as chips before the search (`filterChips`: one per value, ×
  removes that one; four, then "+N" opening the sheet; none while a favourite is lit, which already names
  them; never the search text). A filter on tickets
  (`narrowsTickets`: any but a project pick) drops the blocks with no match, the session-only ones too; a block
  that stays keeps all its sessions, and the active sessions column never changes. `filterBoard` runs after
  `groupBoard`; a status filter drops statuses outside `FILTER_STATUSES` (workflow order, Backlog →
  In Review, the sheet's and the url's; a favourite saved in another order still matches, being
  re-canonicalised); Backlog opens (`backlogOpen`) when selected or a priority, label, `q` or `live` is set, so a
  filter never hides a match in a closed group. `lib/boardReturn.ts` keeps the last board search in
  `sessionStorage` (per tab) for the terminal's Home link, best effort.
- **Favourites** (`lib/favorites.ts`, `hooks/useFavorites.ts`): chips in the Projects heading
  (tap the active one = clear), saved from the filter sheet (a same-name save replaces in
  place), managed in the Settings `FavoritesCard`. RIC-579: the name field comes filled with
  `favoriteName` (the filters in canonical order, `·`-joined, > 2 projects counted, ≤ 60;
  `uniqueName` numbers a taken one) and follows the filters until typed in — no AI, so every
  device derives the same name. Editing a favourite's filters is the sheet's Update: the sheet
  remembers the favourite lit when it opened (its content mounts on each open), and once the
  filters leave it offers "Update <name>" beside "Save as new favourite"; `updateFavorite`
  renames a favourite still carrying its automatic name, keeps a chosen one. Filters already
  saved show "Saved as <name>" instead of a save. The PUT replaces the whole list, so nothing
  writes before settings have loaded (`ready`). `save(update)` computes from the newest queued
  write (else the cache) at call time, and the PUTs run serially in one mutation scope; the
  queued variables are the optimistic state, so a refetch mid-queue can neither flash an older
  list nor be the next write's base. `settings.updated` does not invalidate while writes are
  queued; the queue re-reads once it drains. Error → toast, no remembered rollback. The queue is
  `hooks/useSettingsList.ts`, over `lib/listEdit.ts`.
- **What every page shares** is `AppShell`, the layout route: the New ticket sheet (`useNewTicket`) and the
  New session sheet (`useNewSession`), one of each, opened from any page with its project (and host)
  preselected; the palette and shortcuts; the tab title; the announcer. It draws nothing around the page.
  New ticket's Project list is this instance's and every online peer's (`freeLaunchProjects`, as New
  session's; RIC-643), with no host to pick: the task runs here either way. A session launched from a
  terminal **replaces** the history entry, as a sidebar pick does.
- **Session sidebar** (`components/sidebar`, `hooks/useSidebar.ts`): Home's active sessions and the column beside
  a terminal are **one component** (`SessionSidebar`, its row `SessionRow`; two that looked alike but told
  different things were unified on the human's request), so what a row says is described under Home. It reads
  its own data and keeps its scroll from one page to the other. Beside a terminal it is there from 1024px only,
  the open session a filled row with a bar on its left edge, and its links **replace** the history entry: Back is
  where one came from. There alone it has Hide (a terminal may want the width; Home's overview stays), and the
  header gains the icon that shows it again; the choice is this browser's (`localStorage`
  `mojito-sidebar-pinned`, the old pin's key: `"0"` hidden, anything else — absent included — shown), read in
  the `useState` initialiser so the first render is the final layout and the pty is not resized twice. No
  overlay, no pin: narrower, Home is the list. Rows are `<Link>`s (Cmd/middle-click, iOS long-press). Not drawn
  while the iOS keyboard is up. It starts under the top bar (`--top-bar`). `data-sidebar-docked` sets
  `--dock-width` (`index.css`, must equal its `lg:w-72`), which the terminal and Home start after and modals
  centre beside, from 1024px only; no other page knows it (`safeArea.test.ts`). No Hide for a single session: it
  leaves when it ends.
- **Resume** (`hooks/useResume.ts`, `canResume`: ended, not a shell, a `claudeSessionId`) is on the
  ended terminal, a project's ended rows on Home and the ticket sheet (beside a fresh Launch; this
  instance's only there). Remove (`useRemoveSession`, the 3 s Undo) is on Home's ended rows and the
  ended terminal (RIC-639: it replaces the page with Home, where the toast's Undo lives).
  Both act on the session's own node through `hostApi`, a peer's while it is online; pending removals are keyed by host
  and id (`looseKey`: `mj-<slug>-git` is on every node), and `forgetSession` takes the row out of the cache itself, as a
  peer's event comes back late enough for it to show again. An older peer's catch-all 404 on Remove
  reads "runs an older Mojito" (`endedActionError`).
- **Peers in the web** (`lib/peers.ts`, `hooks/usePeers.ts` under `qk.peers`, patched by
  `peers.updated`): sessions are listed together, whichever machine runs them: by project first, then by
  machine in it (bands per machine over the projects named every project twice). A machine is named only
  once there are peers, in plain small grey, no icon. Services and Schedules, whose things do belong to a
  machine, keep a band per host. A peer's row is an in-app `<Link>` to `/session/<id>?host=<peer>` like a
  local one (`isCurrent` compares host **and** id); a peer's Home, Pull/Push and Settings are reached
  through the top bar's "Mojito" menu. The tickets stay local. What waits is counted everywhere
  (`waitingEverywhere`, `useWaiting`: this instance's and online peers' needs-input sessions, the longest
  waiting first): the top bar's pill, the tab title (`(N) <self> · Mojito`), the amber dot on the
  terminal's Home button (`othersWaiting`, below 1024px, where that page has no bar), and `AppShell`'s polite
  live region, which announces each session that starts waiting ("RIC-12 on mac needs you"), never
  those already waiting at load. The ticket sheet's "Run on"
  (`launchHosts`: this instance, then online peers mapping the ticket's project) shows only with
  more than one host. A ticket launch, local or on a peer, **closes the sheet onto Home**, with a
  "started" toast (RIC-584 kept it open on the session; reverted on request): the answered session
  is written into `qk.sessions`/`qk.peers` (`withLaunched`, `withPeerSession`: a newer copy an event
  already brought wins), so its card shows the state at once; a 409 with `sessionId` is a toast and
  a refetch, the sheet left open to show that session. The new-session sheet still opens the
  terminal (it has no page of its own to stay on). The new-session sheet has
  the same "Run on" (`freeLaunchHosts`): its Project list is this instance's projects and every
  online peer's (`freeLaunchProjects`), the hosts that can run it are those mapping the pick (General: all
  online), and with peers it always shows (RIC-620), every host listed — one that cannot run the
  pick disabled with why (`· offline`, `· no <project> here`), the pick falling back to the first
  that can. A
  ticket already running on a peer (`peerSessionForTicket`) shows "Session on <peer>" and an
  in-app Open link instead of the Launch form: the board is local, and a Launch would start a
  second agent on the same ticket. An offline peer's snapshot is empty, so an In Progress ticket
  with no session in sight may still run there: the Launch form then says so (`offlineRisk`) and
  Launch becomes "Launch anyway", two taps (`confirmTap`). The same guard stands for a blocked ticket
  (`useBlockers`, `lib/blockers.ts`): its open blockers are listed, read live when the form opens and on
  each return to the page; Launch is disabled meanwhile (unless blockers are already known), 5 s at most. A
  read that fails says so with Retry (`unknown`, never `clear`), a re-read that fails keeps what was read — Linear being down never prevents a launch. Resume has no guard.
  Mod-Enter launches from inside the sheet.
  The card shows that session's state too (RIC-617,
  `cardSession`, the sheet's order: live here → live on a peer → ended here), in a fixed slot at the
  card's top right, without the machine: the session list names it. A waiting one gets the amber border
  and its question; `live=1` counts peers' sessions.
  A card's title is clamped to three lines.
- **A peer's session in this client** (`lib/host.ts`, `hooks/useHost.ts`, `lib/peerSession.ts`):
  `/session/:id`, `/git/:project` and `/docs/:project` take `?host=<peer>`, absent = this instance
  (the git/docs codecs keep `host` as written and every in-page link carries it). **`host` is
  never resolved to this instance unless it equals `self`** — `resolveHost` waits for
  `/api/peers` (loading), then self / peer / unknown; otherwise a renamed peer's old url
  `/session/mj-mojito-git?host=192.168.1.5` would open the local `mj-mojito-git`.
  Unknown: the session page goes to Home, git/docs show "Unknown host". While loading,
  `pageSession` never shows this instance's row for the id. **`hostApi(host, path)` is the one
  way to address a host** (`ptyPath`, `sessionHref` likewise): a peer's call becomes
  `/api/peers/<host>/…`; `apiFetch`/`apiBlob` are unchanged, and `gitKeys`/`docKeys` take the
  host (a project name may exist on both machines). The peer's snapshot is empty while it is offline,
  so it never sends the reader away: **the pty is the authority** — the page keeps the last-known
  row for host+id (`peerRow`: live, else ended, so an ended session's link works on a cold load), the relay's 4404 shows
  "Session ended", and a 4404 with nothing seen (a stale link) goes to Home (`exitAction`); an offline peer keeps the page
  ("<peer>, offline", the terminal reconnects). Image upload/viewer,
  `.md` paths and the header's Git and Docs all go through `hostApi` and carry `host`; no Pull/Push or
  other project action appears for a peer. The top bar and the tab title (`appTitle`, `<self> · Mojito`)
  name this instance (`self` of `/api/peers`, "Mojito" until it answers), so after a move to a peer's
  client it is plain whose Home it is.
- **Desktop first, phone complete.** The human is at a desktop most of the time: a layout is
  designed there first, and the phone has everything it has. What stands beside Home's sessions column is
  `max-w-[120rem]` (the top bar too); each project block picks its layout by its own width (see Home). Nothing appears on hover.
  The modals (ticket, new ticket, new session) and the commit sheet are a bottom sheet below `sm` and a
  centred dialog from `sm` (`sheets/styles.ts`, pure CSS: a resize never remounts an open modal), centred
  beside a docked sessions column (`--dock-width`). The filter sheet stays a right drawer.
  The ticket sheet goes further from `lg`: an **inspector** (`INSPECTOR_ON_DESKTOP_CLASS`), a
  28rem panel down the right edge under the top bar (`--top-bar`), **non-modal**
  (`useMediaQuery`, so Home scrolls and stays clickable beside it): a tap on another card
  (`data-ticket-card`, on ticket and task cards) switches the ticket — its body is keyed per ticket,
  so nothing picked carries over — anything else outside, ✕ or Escape closes it. It opens focused on
  itself, not its first control. Under the title, the ticket's description (`TicketDescription`,
  read live, `MarkdownView` `compact`), cut to a few lines with "Show all" so Launch stays in reach;
  nothing on a 404 (an older server too).
- **Docker page** (RIC-637, `/docker`, `components/docker`, `lib/docker.ts`, `hooks/useDocker.ts`):
  entered by name from the top bar. With peers a
  band per host, this one first, an offline peer its band alone and never asked; without, no band.
  One query per host (`dockerKeys.list(host)`, outside `qk` like `gitKeys`), polled every 5 s while
  visible, no retry. `available: false` shows its reason; a peer's catch-all 404 reads "runs an older
  Mojito" (`dockerError`). Stacks (`groupContainers`: live first, then by name; closed
  `Collapsible`s showing the `workdir`) then "No stack". Actions per `containerActions`/
  `stackActions`; Delete opens `DeleteDockerDialog` (Home's sheet styles) with an unticked
  "Also delete volumes" listing `volumePlan` (a volume another container mounts says "in use, kept").
  Titled "Services" (the route stays `/docker`): under each band the machine's load (`MachineLoad`,
  `lib/machine.ts`, `hooks/useMachine.ts`, `machineKeys`; neutral bars, the warning tone only for a memory or
  a disk from 90%, never for a busy CPU; disk leads with what is free; `heldError` keeps a failing peer's message between polls,
  since a query with no data drops its error on each refetch), then
  "Containers" then "Dev servers" (`DevServers`, `DevServerRow`, `lib/devServers.ts`,
  `hooks/useDevServers.ts`, `devServerKeys` beside `dockerKeys`, same poll and no retry; an older
  peer's 404 reads "runs an older Mojito" in that group only). A row's folder is cut at the start
  (`[direction:rtl]` + `<bdi>`: its end tells worktrees apart); each port chip is a link when this
  client can reach it, Open takes the first (`portUrl`/`openTargets`: a wildcard listener at the
  browser's hostname here, the peer url's hostname for a peer; a loopback one only from a browser on
  this machine, at `localhost` from `localhost`, else at its own address — Vite on macOS binds `::1`
  only). Stop is two taps within 4 s, the second at least 300 ms after the first (`confirmTap`, `lib/confirmTap.ts`: a
  double-click must not stop it — a stopped server cannot be started from here).
- **Schedules page** (`/schedules`, `components/schedules`, `lib/schedules.ts`,
  `hooks/useSchedules.ts`): built like the Services page — entered by name from the top bar; with peers
  a band per host,
  this one first, an offline peer its band alone and never asked, each band followed by its node's
  zone; without, no band and the zone under the header. One query per host
  (`scheduleKeys.list(host)`, outside `qk`), re-read on `schedules.changed` (this node), on entry
  and every 30 s while visible, no retry; a peer's catch-all 404 reads "runs an older Mojito"
  (`scheduleError`). A row (`ScheduleRow`): the command's icon and name ("Command not found" in
  `text-danger`), project, `03:00 · Mon–Fri` (`daysLabel`), a switch (`useToggleSchedule`, held
  while the list re-reads; disabled on a "Command not found" row, whose every edit is a 404), the last outcome (`outcomeLabel`, its tone a token) with an Open link to
  its session while that node lists it (`qk.sessions` here, the peer snapshot's sessions there),
  and a menu: Edit, Move to… (with peers), Delete — two taps (`confirmTap`, as Stop): the first select is
  `preventDefault`ed (the menu stays open) and reads "Tap again to delete" for 3 s; a double-click
  never deletes.
  `ScheduleSheet` (New / Edit): Node (`freeLaunchHosts` with no project — the project follows the
  node, so only an offline peer is disabled; a pick that goes offline is kept and Save refused with
  why, never a fallback to another node; fixed in Edit, moving is its own action), Project (the
  node's), Command (`commandsFor` the node's list from `useHostCommands`), a read-only `Runs with
  <model> · <effort>` (` · worktree`), Time (`<Input type="time">`, the node's zone beside it),
  Days (Mon…Sun toggles kept as tapped, `canonicalDays` on save), Enabled. `MoveScheduleSheet`:
  `moveTargets` (zones from the cached lists; a peer whose list answered the catch-all 404 is
  disabled "runs an older Mojito", `isOlderPeer`) as buttons, a disabled one with its reason and, when
  the node lacks the command, a "Sync in Settings" link (`/settings#commands`); notes (differs,
  another zone) under each.
- Settings → Sessions (`SessionsCard`): the "Resume sessions after a reboot" switch, written at once, no Save.
- Settings → Quick prompts (`QuickPromptsCard`, `hooks/useQuickPrompts.ts`, `lib/quickPrompts.ts`): grouped as the
  commands (`quickPromptGroups`; "not on this machine" for a project only a peer maps), ↑ ↓ within a group. A row opens
  `QuickPromptSheet`, the one form, which the terminal's Add opens too: text, `ProjectScopeFields` (Project and Skip on, shared
  with `CommandDialog`), Delete in two taps (`confirmTap`: it deletes on every node). A refusal leaves it open with its text. It saves only the
  fields changed in it, over the prompt as it is now (`rebaseDraft`): a form left open must not undo a newer edit on every node.
  Above Commands, which grows once the peers' lists arrive and would push the card away from its hash.
- Settings → Touch keys (`TouchKeysCard`, `hooks/useTouchKeys.ts`): the keys drawn as the bar draws them,
  wrapped; tap one (it lifts, lime), then tap where it goes (`moveKey`: it takes that key's place) — two taps
  for any move, no drag, saved at once (writes queued in one scope, the newest queued order shown). Reset
  is two taps (`confirmTap`): it changes the row on every node. On every pointer: the order is the same
  wherever it is edited.
- Settings → AWS login (`AwsLoginCard`, `AwsLoginSheet`, `hooks/useAwsLogin.ts`, `lib/awsLogin.ts`): every
  host's profiles, read on opening and on each return to the page, never polled (each read runs the CLI).
  Log in opens the two steps: AWS's page in a new tab, the code. The link is a query that never re-reads
  itself; "Get a new link" asks for a fresh one, the only way on after a refusal that ended the login
  (`loginIsOver`: any answer but a 400). Add profile, under each online host's list, puts a form before them (name,
  and the region of that host's first profile that has one), kept in this browser for 10 minutes (`readAwsDraft`): a phone
  that reloaded the app during the sign-in gets the same link from the same name and region.
- Settings → DigitalOcean login (`DoctlLoginCard`, `DoctlLoginSheet`, `hooks/useDoctlLogin.ts`, `lib/doctlLogin.ts`): the
  AWS card's twin, under it. Step 2 is the address of the page that does not load, pasted; the login's status is polled
  while the sheet is open, so one finished in a browser on the machine closes it too. Add account asks a name only
  (lower-cased as typed, doctl's own rule), kept in this browser for 10 minutes. A sign-in that changed the account's
  email says so in the sheet (a lasting toast once it is closed). Only the host ends a login there (`loginEnded`: its
  `failed`, or a 404): a status poll that did not get through keeps the paste field and polls on.
- Settings (`max-w-5xl`; `/settings#<section id>` scrolls to a card): from `@4xl` a sticky index of its cards (`SECTIONS`) sits beside them —
  buttons that scroll, not hash links, so jumping around stacks no history. Services and Schedules
  are `max-w-5xl` too (a dev server's path fits whole).
- Settings → Projects: the Path field's Browse swaps the dialog's form for `FolderPicker` (same
  dialog, the other fields kept). It opens at the typed path, else HOME — a typed path that fails
  opens HOME with the error shown — and writes the pick as `~/…` under HOME (`lib/folderPicker.ts`).
- Settings → Commands (`components/settings/CommandsCard`, `CommandDialog`, `IconGrid`;
  `lib/commandForm.ts`, `lib/commandIcons.tsx` maps each `COMMAND_ICONS` name to its lucide
  component): add, edit and delete commands, restore a deleted default; model, effort and "Work in
  a worktree" are the run sheet's starting picks; "Write with AI" first asks
  what the command should do (a field of its own, not the Prompt), then fills the form from the
  assist endpoint; a Prompt already written goes along (`AssistBody.prompt`) and the idea is a
  change to it — sent alone, an edit came back as the change only, the rest of the prompt lost. "Skip on" (an "All projects" command only) is a select that adds
  a project it is not offered on (`skipOptions`; keyed on the list, so it empties after each pick)
  and a removable badge per skipped project — not one checkbox per project, by the human's choice;
  the card shows "Not on …". Duplicate (`duplicateDraft`) turns the edit dialog
  into "New command" with the form as it stands and a free `<name> copy` name (`copyName`); nothing
  is written until Save, and a default's copy is a custom command. With peers the card lists every
  node's commands (`hooks/useCommandSync.ts`: `useHostCommands` reads each online host's `GET
  /api/commands` under `commandKeys`, outside `qk`, each through `peerCommands` — an unknown icon
  becomes `zap`, an invalid command is dropped; `lib/commandSync.ts`: `compareCommands`, pure): this
  node's groups, then "Only on other nodes" (no Edit: tapping opens the Sync sheet). Each row's
  `SyncChips` (`syncChip`), per host: `✓ <date>` same, `≠ <date>` differs (`text-warning`), `—`
  missing, dimmed "not here" (bound to a project the host does not map, never a target) and
  "offline"; the date is `editedLabel` ("default"/"unknown" unstamped). Below `sm` the chips wrap
  under the name, the row one tap target for Edit. A row out of sync has a button: one version and
  only `missing` hosts is one tap ("Add to <names>", `addToLabel`), else Sync opens
  `SyncCommandSheet` — each version (its hosts, date, name, model · effort, the prompt's first 3
  lines), and "Not there (delete everywhere)" only when some node lacks it (versions that merely
  differ are never resolved by a delete); `syncWrites` sends one `…/sync` per host in parallel
  with what it read as `expected` (`useSyncCommands`: a toast per refused host, everything re-read),
  and the sheet closes only when every host took it. A default in this node's stored `removed` that
  a peer still holds is a deliberate delete, not a gap: `withRemovedHere` makes its row a conflict
  (Sync, never "Add to"), so nothing fills it back in without the human choosing. The header's
  "Sync all" (shown when some row is out of sync) first asks (`SyncAllSheet`: one `syncAllLines`
  line per command, "Add Clean to mac, ai-tonic", and the conflicts it leaves, `conflictsLeftNote`:
  "Clean differs — sync it one by one"), then runs `syncAllWrites` — the one-tap rows only, one body
  per host; with conflicts alone it writes nothing and just names them.
  A Settings write re-reads `commandKeys.list(null)` with the settings, and so does
  `settings.updated` under the same queue guard (another device's edit, a peer's sync into this
  node), so this node's chips follow. `CommandIconView` (`commandIconComponent`) draws `Zap` for an
  icon this build lacks: a peer's schedules carry their own build's icons.
  Import is gone: syncing a command here does what it did. Without peers the card is the plain list.
- **Keyboard** (`lib/shortcuts.ts` decides from the event, `hooks/useShortcuts.ts` listens in the
  capture phase — xterm may stop a key on its text area — held by `AppShell`): Cmd-K anywhere (Ctrl-K
  only outside a field: it is readline's kill-line) toggles the palette (`CommandPalette`,
  `lib/palette.ts`: live sessions here then on online peers, newest first, each with its state dot,
  project and host — never reordered by state — then, once something is typed (`queryOnly`), the
  tickets without a live session here, which open their sheet on Home (`AppShell`'s `pendingTicket`,
  taken by `Home`), then New ticket/session and the shortcuts list, the pages, each project's
  Git graph and Docs; every word of the query must match). `?` opens the shortcuts list
  (`ShortcutsDialog`, from `SHORTCUT_LIST`). `n` new ticket, `s` new session, `j`/`k`
  move focus through Home's active sessions column, then the visible cards (`data-card-focus`; Enter opens one),
  only outside fields and while `keyboardTaken()` is false (a modal's overlay, a menu, a
  listbox — the non-modal inspector is no reason to wait); `/` is the search's own (`FilterBar`).
  Closing the ticket sheet puts focus back on its card (`data-ticket-card` holds the identifier). A
  "Skip to content" link is the first Tab stop, focusing the page's `main`.
- The filter's overlay sheet draws its own ✕ (`showCloseButton={false}`): shadcn's
  built-in one is absolutely positioned and ignores the safe-area insets.
- Terminal (`components/terminal`, `lib/terminal`): from 1024px, and never with the iOS keyboard
  up, it starts with the top bar (spec `2026-12-15-terminal-top-bar-design.md`): its Home keeps the last
  filters (`homeHref`), its pill leaves out the session on screen and replaces the entry (`session`), and
  the fixed root pays `--top-bar` as padding, published before xterm is built, so the pty is sized once.
  Below 1024px a second bar would cost a phone's terminal too much: the header has Home and the New
  actions itself. The header is (there only) Home, the title over
  "project, machine" (and from `xl` the question it is blocked on), the state (nothing, not even
  the dot, for Working and Your turn: the terminal shows it), then Notes with its count,
  Git graph and Docs, icons named by their tooltip; below `lg` those two and both New actions are one More menu (RIC-642: all as
  buttons, a phone's header ran past its right edge) and the state sits under the title. `syncGeometry`
  always publishes the size,
  re-fit refused while the iOS keyboard is up; accessory bar (coarse pointers only), composer
  (`term.paste`, no CR — do not turn it into a paste box).
  **Copy** (RIC-670, `CopySheet`, `MessageList`, `hooks/useMessages.ts`): the bar's Copy key opens a sheet over the
  terminal (never beside it: the pty keeps its size), Messages or Screen, both snapshots of when it opened — text that
  moves cannot be selected. Messages: the last ones, claude's rendered, the human's as typed ("You", a muted block, never
  Markdown: a `*` would be lost; its Copy is the text alone); Copy on each of claude's hands over `text/html`
  (`messageHtml`, read back from the page without Mojito's classes, a list's `start` kept; `data-copy-skip` leaves an element out) with the
  Markdown as `text/plain`, Copy on a code block its text alone, and a tap on inline code copies it. Screen: the buffer
  in a `<pre>`, for a tool's output or a dialog (`bufferText` joins back the rows claude word-wrapped at the pane
  width — tmux never sets xterm's wrap flag — and leaves its diff view as drawn); a shell has it alone, and it stands in,
  under the reason, when the messages cannot be read (offline too: `networkMode: "always"`). Closing gives the focus to nothing on a touch screen: the terminal
  would raise the keyboard.
  The bar's order is the human's, from Settings → Touch keys (RIC-659, `useTouchKeys`, `slotsInOrder`);
  the shipped one is `lib/terminal/accessoryKeys.ts` (`ACCESSORY_SLOTS`, each slot with its `TouchKeyId`):
  Compose, Quick prompts, →, Tab, Esc, ^C, ⇧⏎, ⏎, ↑, ↓, then ←, Copy, ⇧Tab, Attach. Never learned from taps
  (RIC-644): an order that moved by itself would move keys under the thumb. For the same reason the row
  shows no key until the settings answer (`orderInForce`; it keeps its height, so the pty is not re-fit).
  Quick prompts (`QuickPromptsMenu`, RIC-660, RIC-671): a lightning button, a dropdown in the header before Notes on a fine
  pointer, a bottom sheet from the bar on a coarse one (rows of 56px or more: the dropdown was hard to hit); never in a shell
  nor on the ended terminal. The session's project's prompts first, then the general ones it does not skip
  (`quickPromptsFor`), then Add and Manage. A pick is **inserted,
  never sent**, by the human's choice: `term.paste` of the text and a space (several lines stay one prompt,
  and a pasted slash command runs like a typed one, verified on 2.1.352), or, with the composer open, into
  its draft at the caret (`insertIntoDraft`). It opens on click, not on Radix's pointerdown: a swipe of the
  bar that starts on it must scroll. Focus then goes to the composer, or to the terminal on a fine pointer
  only. For a peer's session too, with this instance's list.
  **Add** starts from the composer's draft, else from what is typed in claude's input box (`quickPromptPrefill`), and
  changes neither. claude never says what is typed: `readClaudeInput` (`lib/terminal/claudeInput.ts`) reads it off the screen,
  between the box's two rules, after `❯` and a **no-break space** (a menu's `❯ 1.` has a plain one), rows joined back where claude
  wrapped them (at `cols - 4`; `wrapGlue`, shared with Copy), up to the first dim cell (claude's own suggestion is dim). Anything
  drawn otherwise is null, an empty form, never a dialog's text. What is not on screen cannot be read, and the form says so: a paste of
  about four lines or more is only `[Pasted text #1 +3 lines]`, and a prompt taller than the box shows its end. All of it as drawn by 2.1.358.
  Files (`lib/terminal/attachments.ts`): a paste with files and no text (capture phase on
  the holder, ahead of xterm), a drop, the accessory bar's picker (exact image types, so iOS
  hands HEIC over as JPEG), or a paste/drop on the composer's field (a phone's only Paste;
  RIC-644: the draft stays, the path never enters it) — uploaded, then the paths pasted into claude.
  Meanwhile, and for 6 s after, a toast at the top shows their thumbnails (`AttachmentPreview`, from the
  browser's own files; a tap closes it and opens `ImageViewer` on the `File`): claude's `[Image #1]` never
  says which image it took. sonner takes the id of a dismissed toast for a new one and keeps a custom
  toast's content under `toast.error` with its id: hence `previewHandle`, and an error of its own.
  Opening the viewer closes every preview (a press on a toast closes the sheet under it), and the toast
  follows the band the iOS keyboard leaves through `--band-top`, which the page publishes.
  Desktop mouse copy (`copySelection.ts`): a plain drag is **claude's own** selection, which
  it copies with an OSC 52 — reaching the browser only because the pty gateway sets
  `allow-passthrough on` at every attach, and handled by a write-only OSC 52 handler. A
  Shift/Option+drag is xterm's, **copied on release**: claude's any-motion mouse tracking
  makes xterm clear it on the next mouse move, so Cmd+C/right-click never find it. Both end in
  `copyWithToast(text, keep?)`: when notes are reachable (`TerminalView`'s `onKeepText`, a ref like the
  other callbacks) and `noteFromSelection` accepts the selection, the "Copied" toast offers Keep (4 s, not 1.5)
  and keeps it through `useKeepNote`.
  Links (`lib/terminal/links.ts`): a click or tap on an http(s) URL, a markdown path or an image path
  opens `LinkMenu` at the pointer — Open / Keep and open / Keep / Copy — instead of acting at once (Open
  does what the tap used to: a new tab, the docs viewer, `ImageViewer`; Keep adds a session note,
  "Already kept" for one there; Keep and open, offered while it can open and is not kept, is both in one
  pick — the keep queued first, so the open stays inside the gesture; Copy uses `copyWithToast`). The menu hands focus back to the terminal only on a fine
  pointer: on touch it would raise the iOS keyboard. `TerminalView` takes `docLinks` and `onLink`. Links come through our
  own link provider — not `WebLinksAddon`, which joins rows only on xterm's soft-wrap flag,
  and nothing from tmux ever carries it. Rows a program wrapped are joined on their bodies
  when they end at the block's measured wrap width; a marker row (`● `) takes the indent of
  the row below it. The same joined line yields markdown paths (`kind: "doc"`) when the page
  passes `docLinks` (a session with a project): they open the docs viewer, which lets the server
  decide what the path means; a `..` segment or a path inside a URL is no link. Image paths
  (`IMAGE_PATH_EXTENSIONS` in shared: png/jpeg/gif/webp, never SVG — it could script Mojito's
  origin) match by the same rule in **every** session, General too, and open the link menu like the rest,
  whose Open shows the image in `ImageViewer` over the terminal (pty untouched), fetched with the token header into an object URL (`apiBlob`); it is
  mounted over the ended page too.
  **Notes panel** (`NotesSheet`, `hooks/useNotes.ts`, `lib/notes.ts`; `noteKeys` outside `qk`, as
  `gitKeys`: `notes.changed` re-reads a local session's, a peer's are read when the panel opens): the
  header's `NotebookPen` button with the count, on live and ended terminals, opens a right overlay
  (never resizes the pty) with a text field — its own add shows no "Kept" toast, the new row says it —
  and the rows by kind; only an http(s) `url` note (`noteHref`) gets an `href`; a doc note opens the docs viewer (plain
  text in General), an image note the image viewer, a text note is plain text; each with Copy and
  Remove (hidden at once, 3 s Undo, deferred like the session Remove: `useRemoveNote`). A peer's session
  offline: "<peer> is offline", nothing fetched. The toaster is `pointer-events-auto`: a modal Radix
  sheet sets `pointer-events: none` on the body, which made a toast's Undo untappable over the panel
  (which in turn ignores outside interactions inside `[data-sonner-toaster]`). A removal still in
  its Undo window counts as gone for the link menu's "Kept" (`visibleNotes`); Keep or Add of the same
  text then cancels that removal (`pendingNote`) instead of posting, which the Remove would delete.
  A desktop selection is kept from the "Copied" toast (`noteFromSelection`: trimmed, 1..`NOTE_MAX_CHARS`,
  no NUL; one http(s) URL is a `url` note, anything else `text`); the phone's Copy sheet has no Keep.
  xterm's platform detection was verified correct under Vite, so v1's
  `restoreTerminalPlatform` is not ported; `platform.build.test.ts` bundles xterm with the
  app's Vite config and fails if anything starts shimming `process` (a dev warning too).
- **Toasts** (RIC-686, `App.tsx`'s offsets): those at the bottom never cover what is used there. They start above
  `--foot`, the height of the page's bottom actions (`publishFoot`, a ref: Home's `PhoneActions`, the terminal's composer
  and touch keys; absent, the home indicator's inset), plus `--band-bottom` (what the iOS keyboard covers) and, on a touch
  screen, `--claude-input` (claude's input box and status lines, `claudeInputHeight`, at most half of the terminal shown).
  A bar fixed at the bottom of a page needs `publishFoot`.
- Safe areas: `--sat/--sar/--sab/--sal` in `index.css`; every edge surface pays its inset;
  `test/safeArea.test.ts` guards it. The status-bar style is `default`, **never `black-translucent`**:
  on iOS 26 an installed app with it got a web view one status bar short (848 of 896 pt, a black band
  below nothing paints) and a haze over the top (measured 2026-12-03; the tag is read only at Add to
  Home Screen, so a change needs the icon re-added). The page still draws under the status bar
  (`--sat` 48), which iOS blurs unless a fixed opaque full-width box sits at the top: `App.tsx`'s
  `--sat`-tall `bg-background` strip gives the bar the page's colour on every page.
- **Installable app** (RIC-508): `public/manifest.webmanifest` + icons, linked from
  `index.html`. Its `id`/`start_url`/`scope` are `/`, v1's: the Mac's Safari Dock app was
  installed from v1's manifest at `http://localhost:8700/`, and a changed id strands it.
  No service worker (useless offline, and a cache would fight a deploy). A running page keeps its
  build, and iOS resumes an installed app with no reload button: the server sends the page
  `cache-control: no-cache`, and on each ws connect and return to the foreground `useEvents` compares
  its entry script's hashed name with the served page's (`lib/appUpdate.ts`), offering Reload in a
  toast — never reloading by itself, which would lose a half-typed ticket. The PNGs were
  rasterized from `icon.svg` by v1's `gen-icons.sh` (not ported): redraw → regenerate by
  hand. `test/manifest.test.ts` guards the id and that every listed icon exists — a renamed
  one silently un-installs the app in Chromium.
- Copy is English, like everything else (code, comments, server messages, agent
  prompts); the only Italian left is the create-ticket agent's output (tickets on Linear).
  Only Tailwind utilities + shadcn components; icons are lucide with `size` (the priority bars are our own SVG: lucide's Low read as a dot). Four local changes to `components/ui` (a shadcn re-add must keep them): focus is `ring-focus`, not shadcn's `ring-ring/50` (too faint in light; a test refuses it), an icon-size `Button` uses its `aria-label` as its `title` (a tooltip for every icon button; a child `Link` under `asChild` carries its own), and `CardTitle` is a real heading, `h2` unless `level` says otherwise, and `sonner.tsx` sets `pointer-events-auto` on the Toaster (a modal sheet's `pointer-events: none` on the body made a toast's Undo untappable). On a touch screen
  (`pointer-coarse`) Button, Input and Select are 40px tall; phone header rows drop their gaps to fit
  375px. The terminal's ended panel is `dark`-scoped: its black is the terminal's in either theme.

## Commands

```bash
pnpm dev                       # server (tsx watch, :3700 or $MOJITO_DEV_PORT, ~/.local/state/mojito-dev) + Vite (:5173, proxies /api and /ws)
pnpm test && pnpm typecheck
pnpm build                     # apps/web/dist + apps/server/dist/main.js
make deploy                    # from ~/code/mojito: pull (if tracked), frozen install,
                               # build, restart mojito, wait for /api/health
make install-service           # copy deploy/mojito.service, enable, (re)start
journalctl --user -u mojito    # logs
```

On macOS the same two targets drive the `com.mojito.server` LaunchAgent through
`deploy/launchd.sh`, which rewrites the plist on every restart: launchd gives a job no PATH
or locale, so both are baked from the calling shell, and node must be the one `pnpm install`
just built node-pty/better-sqlite3 against. Logs: `~/Library/Logs/Mojito/mojito.log`.

The tmux integration test drives a real tmux with `mj-test-*` sessions and can be flaky
under load — re-run it alone before believing a failure. Never let a test touch other tmux
sessions: the box runs live agents.
