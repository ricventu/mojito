# Command sync and schedules

## Intent

A quick command (RIC-581) runs when someone taps it. Some commands are routine — the first one is a
daily security audit of a project's packages on ai-tonic — and are worth running unattended, at
night, so their result is waiting in the morning: the session is on the board and in the sidebar,
idle, the audit in its terminal.

A **schedule** runs a command in a project, on one node, every day (or on chosen weekdays) at a
set time. It names the command; it never holds a copy that could go stale. Since commands are each
node's own settings, the human also needs to **see every node's commands, whether they are in
sync, and sync them** — in Settings, on any node. From any node the human sees every node's
schedules and can **move** one to another node without configuring it again.

Two parts, built in this order: **1. Command sync**, **2. Schedules**.

## Goals

- Settings → Commands shows the commands of every node in one list, each with its state on each
  node (in sync, differs, missing) and its last edit date there; a command can be synced.
- Create, edit, enable/disable and delete a schedule; each one shows its last outcome.
- One page, on every node, listing the schedules of this node and of every online peer.
- Move a schedule to another node that has its command, keeping everything else.

## Non-goals

- Automatic sync: an edit changes this node's command only; the list then shows it differing and
  the human syncs it.
- Catch-up: a time missed because the node was down (or asleep: the Mac) is skipped, not run late.
- More than one session per command and project: the existing rule holds (`mj-<slug>-<command
  id>`); a schedule that finds that session live skips (outcome "already open"). Mojito has no
  Kill and a finished run stays live (idle), so the next run happens only once the human has quit
  the previous one in its terminal — reading the result and quitting it is the morning routine
  (**the human's choice**, over replacing an idle session or a session per run). The row's
  "Skipped — already open" makes it visible.
- Permissions for unattended runs: a scheduled session starts like any other, with no permission
  mode or allowed-tools field. What it needs without a prompt (e.g. `Bash(pnpm audit:*)`) is
  allowed in the project's own `.claude/settings.json` (**the human's choice**: no new surface on
  the schedule, none writable through the relay).
- Per-schedule model, effort or worktree: a schedule runs the command as its node has it.
- Intervals other than daily/weekdays (hourly, cron expressions, one-off dates).
- Notifications (push, email) about a run.

## Anti-goals

- A schedule that runs something other than its node's current command.
- A sync that overwrites a version the human did not choose.
- A schedule that fires twice for one time (two ticks in the same minute, a restart within the
  minute, a DST fall-back).
- A schedule that fires from one node onto another: a node only ever starts its own sessions.
- A move that loses the schedule when its second step fails.

## Approaches

Where schedules live:

- **A. On the node whose Settings made it**, firing onto the target through the run relay. No new
  peer writes — but seeing and moving schedules across nodes needs them anyway, and each schedule
  would carry two nodes (holder and target).
- **B. On the node that runs it.** It fires locally; an offline node runs nothing (accepted: "fine
  if it runs only while the Mac is on"). Every node lists the others' through the relay; a move is
  create-there + delete-here. **Picked by the human.**
- **C. cron / systemd timers calling the API.** No UI, no status. Dropped.

What a schedule holds:

- **A copy of the command** (runs anywhere, but goes stale). **Rejected by the human.**
- **The command's id**, resolved on its node at each run. **Picked by the human** — which is what
  makes command sync necessary.

How a sync resolves nodes that disagree:

- **a. This node wins.** Simple; overwrites an edit made elsewhere unnoticed.
- **b. The human picks, per command, which node's version to keep**, seeing each version's last
  edit date. **Picked by the human.**
- **c. The newest edit wins.** Silent; unedited defaults have no date.

The list's layout: **one list, each command with its state on every node** (picked by the
human), over a band per node.

Project names in a command (each node maps its own projects):

- **a. "Skip on" (`excluded`) stays each node's own; the bound `project` syncs.** A command bound to
  a project a node does not map is "not here" there, never "missing". **Picked by the human.**
- **b. Everything compared and synced as is.** A skip of a project another node lacks differs
  forever; a bound command lands dead on a node without its project.
- **c. Both per node.** The same command could be bound to different projects on two nodes.

## Part 1 — Command sync

### Last edit date

- `Command.editedAt?: string` (ISO). Absent = never edited here (an unedited default, a command
  stored before this change, one read from an older peer) — shown as "default" for a default id,
  "unknown" otherwise.
- **Stamped by the server**, never trusted from the Settings client: on every `PUT /api/settings`
  carrying `commands`, each item is compared with the stored item of the same id (all fields but
  `editedAt`); new or changed → `editedAt = now`; unchanged → the stored `editedAt` kept. A
  device's wrong clock never decides.
- `sameCommand` / `normalizeCommands` ignore `editedAt` (an item equal to its default is still
  dropped). `CommandSchema` accepts it as optional; `CommandRunBody` does not carry it.
- The server's own rewrites stamp it too: a project rename (`renameCommandsProject`) sets
  `editedAt` on each command whose bound `project` it changes (an `excluded`-only change is not
  compared, so not stamped).
- A synced command keeps the `editedAt` of the version chosen: the date belongs to the version, so
  after a sync every node shows the same date.

### Comparing (web, `lib/commandSync.ts`, pure)

- Input: each host's `GET /api/commands` (this node + every online peer; already on the relay).
  Matched **by id** — import keeps a custom id whenever it can, so one command has one id across
  nodes.
- Per command and host: `same` (equal on every field but `editedAt` and `excluded`, which is each
  node's own), `differs`, `missing`, `notHere` (bound to a project that host does not map — this
  node's projects from `qk.projects`, a peer's from its snapshot), or the host is `offline` (not
  compared). The command's row is "in sync" when every online host has it `same` or `notHere`.
- A peer's list goes through `peerCommands` (unknown icon → `zap`, invalid dropped), as Import's.
- Two different ids with the same name on two nodes are two commands; syncing one to a node where
  the name is taken by the other is refused (below) and the row says so.

### The list (Settings → Commands)

```
Audit packages      ai-tonic ✓ 2 Dec   mac ✓ 2 Dec
Clean               ai-tonic ✓ default mac ≠ 28 Nov     [Sync]
Release notes       ai-tonic ✓ 30 Nov  mac —            [Sync]
```

- Every command of every online node, in this node's order first, then the others' commands this
  node lacks. Without peers the card is as today (no states).
- Each row: icon, name, project/"All projects", and per host a chip — ✓ same, ≠ differs, — missing,
  dimmed "offline" — with that host's `editedAt` for its version.
- `notHere` is a dimmed "not here" chip, never a sync target.
- Edit, Duplicate, Delete act on **this node's** command, as today; a command only on a peer shows
  no Edit until synced here.
- **Sync** on a row that is not in sync opens a small sheet: each version (by host, with its date,
  name, model/effort, and the prompt's first lines; versions that are `same` grouped as one), plus
  "Not there" when some host lacks it. Picking a version writes it to every online host that
  differs or lacks it; picking "Not there" deletes it from every online host that has it. When
  there is no conflict — only `missing` hosts, one version — Sync is one tap ("Add to mac").
- **Sync all** (card header, shown when something is out of sync): does the one-tap cases only,
  and lists the conflicts left to resolve one by one. It first lists what it will add where and
  writes only on confirm (a `missing` cell can be a deliberate delete). A default this node
  deleted (its `removed`) is a conflict, not a one-tap add — left to the row's Sync sheet.
- **Import** (`ImportCommandsDialog`) is removed: syncing a command to this node does what it did.

### Writing a node (`POST /api/commands/sync`)

- Body `CommandSyncBody`: `{ upsert: Command[], remove: string[], expected: Record<id, Command |
  null> }` (`upsert` items carry their `editedAt`). `expected` is, for every id touched, the
  target's command as the client read it (null = it had none). The server compares each with its
  current effective command (by `sameCommand`, ignoring `editedAt` and `excluded`); any mismatch →
  409 `{error: "<name> changed on <node>, check again"}`, nothing written, and the web refetches
  every host. A sync never overwrites a version the human did not see.
- `excluded` stays the target's own: an upsert of an id it already has keeps its `excluded`; a new
  one takes the sent `excluded` filtered to the projects the target maps.
- Applied to the stored setting **by id**: an upsert replaces the item of that id
  or adds it (a default id: stored as its edited copy, normalised away if equal to the shipped one;
  removed from `removed`), a remove drops a custom item or adds a default id to `removed`. Then
  `CommandsSettingBody`'s rules: a name taken by another id → 409 `{error}` naming it, nothing
  written.
- Emits `settings.updated`, like a Settings write.
- Relay table gains `POST commands/sync` — a peer's settings stay off the relay; only its commands,
  only through this endpoint. An older peer's catch-all 404 reads "runs an older Mojito".
- The web writes each host with one call per host, in parallel; a host's failure is reported per
  host (toast naming it), the others' writes stand, and the list refetches every host.

## Part 2 — Schedules

### The schedule

```ts
type Schedule = {
  id: string;           // "sch-<hex8>", made by the node that stores it
  project: string;      // a project name mapped on that node
  commandId: string;    // a command of that node, offered on that project
  time: string;         // "HH:MM", 24 h, the node's local time
  days: number[];       // 0 (Sunday) … 6; [] = every day; unique, sorted
  enabled: boolean;
  createdAt: string;
  lastRun: { at: string; outcome: "started" | "alreadyOpen" | "error"; sessionId?: string; error?: string } | null;
};
```

- The list answer also carries, per schedule, the command's current name and icon on that node
  (or null when the command no longer exists or is not offered on the project), so a row needs no
  second lookup and a broken one shows "Command not found".
- Storage: table `schedules` (migration `008_schedules.ts`), `days` and `last_run` as JSON, plus
  `last_fired` (below). Not a settings key: the scheduler writes `lastRun` on every run and must not
  race the human's edits.
- Validation (`ScheduleBody`, in a schemas module apart from what the board imports, like
  `commandSchemas.ts`): `project` 1+ chars; `commandId` `isRunnableCommandId`; `time`
  `^([01]\d|2[0-3]):[0-5]\d$`; `days` integers 0-6, canonicalised (unique, sorted; all seven =
  `[]`); `enabled` boolean. At most 100 schedules per node.
- Create, edit and move-in require the project mapped (404) and the command offered on it
  (`commandsFor(effectiveCommands(…), project)`; 404 "command not found").
- A project rename moves its schedules (as for bound commands, `http/routes/projects.ts`); a
  removal leaves them, and their next run ends in `error`. A command deleted or excluded from the
  project later: same, `error` "command not found" — visible, never silent.

### The scheduler (`schedules/scheduler.ts`)

- One timer ticking on each wall-clock minute boundary. On each tick: the local `HH:MM` and
  weekday; every enabled schedule matching them whose `last_fired` is not this same local minute
  (`YYYY-MM-DDTHH:MM`) fires. `last_fired` is written **before** launching, so a restart within the
  minute does not fire again; a DST fall-back repeats the same local minute string, so it fires
  once; a spring-forward's skipped time is skipped. No catch-up at boot.
- Firing = look the command up as the bodyless run route does, then `launchCommand(project,
  command, deps.launch)` after the same checks (project mapped, path exists). Outcome → `lastRun`:
  started → `started` + `sessionId`; the command's live session → `alreadyOpen` + `sessionId`;
  anything else (project or command gone, path missing, 409 another session holds the id, tmux
  error) → `error` + the message. Each run logs `schedule <id> (<command> in <project>):
  <outcome>`.
- Every change (create, edit, delete, a run) emits `schedules.changed` on the local bus.
- Time zone: the node's local time. The list answer carries the node's IANA zone
  (`Intl.DateTimeFormat().resolvedOptions().timeZone`), shown in each band.
- Tests drive it with an injected clock and timer (as `startupStall.ts` / `ends.ts`).

### HTTP (`http/routes/schedules.ts`)

The relay carries GET and POST only (Docker's Remove is a POST for the same reason):

- `GET /api/schedules` → `{ timeZone, schedules: (Schedule & { command: {name, icon} | null })[] }`,
  sorted by time then command name.
- `POST /api/schedules` (`ScheduleBody`) → 201 `{ schedule }`.
- `POST /api/schedules/:id` (`ScheduleBody`) → `{ schedule }`: replaces the editable fields;
  `id`, `createdAt`, `lastRun` kept. 404 unknown.
- `POST /api/schedules/:id/remove` → `{ ok: true }`, also for an unknown id (a move's retry must
  not fail on a delete that already happened).
- An id is `sch-<hex8>`, else 400 before any lookup. Errors are `{ error }`.
- The relay table gains these four.

### Move

Client-side, through `hostApi`:
1. `POST` the schedule's body (project, commandId, time, days, enabled) to the target's
   `/api/schedules` — a new id there, `lastRun` empty.
2. On success, `POST …/schedules/<id>/remove` on the source.

Step 1 failing changes nothing (toast). Step 2 failing leaves it on both: the toast says so and
the source row stays — never a lost schedule. Targets: every host listed, one that cannot take it
disabled with why — `· offline`, `· no <project> here`, `· no <command> here` (with a link to the
command's Sync in Settings). A target whose version of the command **differs** is allowed, with
"<command> differs on mac (edited 28 Nov)" under it: it will run mac's version. The time moves as
written (03:00 stays 03:00, the target's local time); when the zones differ the target says so
("03:00 in UTC").

### Web

- **Schedules page** `/schedules` (`components/schedules`, `lib/schedules.ts`,
  `hooks/useSchedules.ts`), built like the Docker page: entered from the sidebar header (lucide
  `CalendarClock`, beside Docker) and the board toolbar from `sm`. With peers a band per host (this
  one first; an offline peer is its band alone, dimmed, never asked), each showing its time zone.
  One query per host (`scheduleKeys.list(host)`, outside `qk` like `dockerKeys`), refetched on
  `schedules.changed` for this node, on entry, and every 30 s while visible.
- A row: the command's icon and name (or "Command not found" in the danger token), the project,
  `03:00 · every day` / `03:00 · Mon–Fri`, an on/off switch, the last outcome with its time
  (`Started 03:00` with an in-app link to the session while it is listed, `Skipped — already
  open`, `Error: …`), and a menu: Edit, Move to…, Delete (two taps).
- **New schedule** / **Edit**: a sheet (`SHEET_CONTENT_CLASS`): Node (`freeLaunchHosts` for the
  project; fixed in Edit — moving is its own action), Project (the node's mapped projects), Command
  (that node's commands offered on the project — this node's from `GET /api/commands`, a peer's
  through the relay), Time (`<input type="time">`), Days (seven toggles, none = every day), Enabled.
  The command's model, effort and worktree are shown read-only ("runs with sonnet · high").
- **Move to…**: a small sheet listing the targets as above.

## Left to the builder

- Component split, query keys' shape, the scheduler's tick mechanics within the rules above.
- Empty states, copy, and how a row's elements stack at 320px.
- Whether the toolbar entry is an icon or in an overflow, as long as 320px still fits.
- How the Sync sheet shows two prompts that differ (first lines, or a diff).

## Calls made in this design (not discussed with the human)

- `editedAt` is stamped by the server on write; a synced version keeps its own date.
- Sync matches commands by id; a name clash with another id is refused, not merged.
- A sync carries the versions it was shown; a node whose command changed since answers 409.
- "Sync all" does only the cases with no choice to make; conflicts stay one by one.
- Import is removed, replaced by sync.
- Editing a command never syncs it by itself.
- A schedule runs its node's command with that command's model, effort and worktree — no
  per-schedule overrides.
- A move creates before it deletes; it gives a new id and an empty last outcome; a target with a
  differing command is allowed, with a warning.
- A removed project or command leaves its schedules, which then show an error.
- The Schedules page refreshes every 30 s while visible.
