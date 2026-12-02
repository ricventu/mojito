# Command Schedules Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A schedule runs a node's command in a project every day (or on chosen weekdays) at a set time on that node; every node lists and edits every node's schedules and can move one to another node.

**Architecture:** Schedules live in SQLite on the node that runs them (`schedules` table); a scheduler ticks every 15 s and fires due ones through `launchCommand`, deduplicated by an atomic `last_fired` minute key. Four routes, all on the peer relay. The web has a `/schedules` page with a band per host (like Services), a New/Edit sheet and a Move sheet; a move is create-on-target then remove-on-source. **Depends on `2026-12-02-command-sync.md`** (`useHostCommands`, `syncedFieldsEqual`, `editedLabel`).

**Tech Stack:** TypeScript, zod 4, Hono 4, better-sqlite3, React 19, TanStack Query, shadcn/ui, vitest.

**Spec:** `docs/superpowers/specs/2026-12-02-command-schedules-design.md` (Part 2 — Schedules)

## Global Constraints

- A schedule stores `commandId`, never a copy; it runs its node's current command with that command's model, effort and worktree.
- `time` is `"HH:MM"` 24 h in the node's local time; `days` are `0` (Sunday) … `6`, unique, sorted, all seven stored as `[]` (= every day).
- Schedule ids are `sch-<hex8>` (`/^sch-[0-9a-f]{8}$/`); at most 100 schedules per node.
- No catch-up; a schedule fires at most once per local minute key `YYYY-MM-DDTHH:MM`, and `last_fired` is written **before** launching.
- A live session of the command is a skip (`alreadyOpen`); Mojito never closes a session.
- The relay carries GET and POST only: remove is `POST …/remove`, idempotent.
- zod schemas apart from what the board imports (a new `packages/shared/src/scheduleSchemas.ts`).
- Query keys outside `qk` (`scheduleKeys`, as `dockerKeys`); copy in English; colours through tokens only; lucide icons with `size`; 320px must fit.
- Logic in `src/lib` (web) tested in node; server tests use `test/http/setup.ts`; the scheduler takes an injected clock and timer.

## Review Focus

- **A server restart within the due minute** must not fire twice — Task 3 test with a second scheduler over the same db in the same minute.
- **A schedule whose command or project is gone** must show `error` ("command not found" / "project not mapped"), not vanish or crash the tick — Task 3 tests.
- **One failing launch** (tmux throws) must not stop the other schedules due the same minute — Task 3 test.
- **A move to an older peer** (catch-all 404) must leave the source untouched and say "runs an older Mojito" — Task 6 (`moveSchedule` test with a failing create).
- **The node's zone differs from the phone's** (box on UTC): the band shows the node's zone and the sheet's time is the node's — Task 4 (`timeZone` in the answer), Task 7 (band label).

---

### Task 1: Shared types, body and event

**Files:**
- Create: `packages/shared/src/schedules.ts` (types, `isScheduleId`, `canonicalDays`, `SCHEDULES_MAX = 100`)
- Create: `packages/shared/src/scheduleSchemas.ts` (`ScheduleBody`)
- Modify: `packages/shared/src/events.ts` (`| { type: "schedules.changed" }`)
- Modify: `packages/shared/src/index.ts`
- Test: `packages/shared/test/schedules.test.ts`

**Interfaces:**
- Produces:

```ts
export type ScheduleOutcome = "started" | "alreadyOpen" | "error";
export interface ScheduleRun { at: string; outcome: ScheduleOutcome; sessionId?: string; error?: string }
export interface Schedule { id: string; project: string; commandId: string; time: string; days: number[]; enabled: boolean; createdAt: string; lastRun: ScheduleRun | null }
export interface ScheduleView extends Schedule { command: { name: string; icon: CommandIcon } | null }
export interface SchedulesAnswer { timeZone: string; schedules: ScheduleView[] }
export const isScheduleId = (id: string): boolean;          // /^sch-[0-9a-f]{8}$/
export function canonicalDays(days: number[]): number[];    // unique, sorted; all seven → []
// scheduleSchemas.ts
export const ScheduleBody: z.ZodType<{ project: string; commandId: string; time: string; days: number[]; enabled: boolean }>;
```

`ScheduleBody`: `project` trimmed 1+; `commandId` refined by `isRunnableCommandId`; `time` `/^([01]\d|2[0-3]):[0-5]\d$/`; `days` `z.array(z.int().min(0).max(6)).max(7)` transformed by `canonicalDays`; `enabled` boolean.

- [ ] **Step 1: Write the failing tests**

```ts
it("canonicalDays", () => {
  expect(canonicalDays([5, 1, 1, 3])).toEqual([1, 3, 5]);
  expect(canonicalDays([0, 1, 2, 3, 4, 5, 6])).toEqual([]);
});
it("isScheduleId", () => {
  expect(isScheduleId("sch-0a1b2c3d")).toBe(true);
  expect(isScheduleId("sch-0A1B2C3D")).toBe(false);
  expect(isScheduleId("cmd-a1b2c3")).toBe(false);
});
it("ScheduleBody", () => {
  const ok = { project: "Web", commandId: "cmd-a1b2c3", time: "03:00", days: [6, 1], enabled: true };
  expect(ScheduleBody.parse(ok).days).toEqual([1, 6]);
  expect(ScheduleBody.safeParse({ ...ok, time: "24:00" }).success).toBe(false);
  expect(ScheduleBody.safeParse({ ...ok, time: "3:00" }).success).toBe(false);
  expect(ScheduleBody.safeParse({ ...ok, days: [7] }).success).toBe(false);
  expect(ScheduleBody.safeParse({ ...ok, commandId: "rm -rf" }).success).toBe(false);
});
```

- [ ] **Step 2: Run to verify they fail** — `pnpm --filter @mojito/shared exec vitest run test/schedules.test.ts` → FAIL (module missing).
- [ ] **Step 3: Implement** the two modules, the event variant, the exports. In `apps/web/src/hooks/useEvents.ts` add `case "schedules.changed":` invalidating `scheduleKeys.list(null)` (define `scheduleKeys = { all: ["schedules"] as const, list: (host: string | null) => ["schedules", host ?? ""] as const }` in `lib/queryKeys.ts` now) so the switch stays exhaustive.
- [ ] **Step 4: Run** — `pnpm --filter @mojito/shared exec vitest run && pnpm typecheck` → PASS.
- [ ] **Step 5: Commit** — `git add packages/shared apps/web/src && git commit -m "feat(shared): schedule types, body and event"`

### Task 2: Storage — migration 008 and `SchedulesRepo`

**Files:**
- Create: `apps/server/src/db/migrations/008_schedules.ts`
- Modify: `apps/server/src/db/migrations/index.ts` (`{ version: 8, sql: schedules }`)
- Create: `apps/server/src/db/schedules.ts`
- Test: `apps/server/test/db/schedules.test.ts`

**Interfaces:**
- Consumes: `Schedule`, `ScheduleRun` (Task 1).
- Produces:

```ts
export class SchedulesRepo {
  constructor(db: Db);
  list(): Schedule[];                               // ORDER BY time, id
  get(id: string): Schedule | null;
  count(): number;
  insert(s: Schedule): void;
  update(id: string, fields: Pick<Schedule, "project" | "commandId" | "time" | "days" | "enabled">): Schedule | null;
  remove(id: string): boolean;
  /** Atomic: true only for the first caller with this minute key. */
  claimMinute(id: string, minuteKey: string): boolean;
  setLastRun(id: string, run: ScheduleRun): void;
  renameProject(from: string, to: string): number;  // rows changed
}
```

Table: `schedules (id TEXT PRIMARY KEY, project TEXT NOT NULL, command_id TEXT NOT NULL, time TEXT NOT NULL, days TEXT NOT NULL, enabled INTEGER NOT NULL, created_at TEXT NOT NULL, last_run TEXT, last_fired TEXT)`. `claimMinute` = `UPDATE schedules SET last_fired = ? WHERE id = ? AND (last_fired IS NULL OR last_fired <> ?)` → `changes === 1`. JSON columns read with a fallback (as `TasksRepo.parseJson`): a bad `days` reads `[]`, a bad `last_run` reads `null`.

- [ ] **Step 1: Write the failing tests** — `insert`/`get` round-trip (days and lastRun preserved); `update` keeps `createdAt`/`lastRun`, returns null for an unknown id; `remove` true then false; `claimMinute("sch-…", "2026-12-03T03:00")` true, again false, `"2026-12-04T03:00"` true; `renameProject("Web", "Site")` returns 1 and the row reads `Site`; a row with `days = 'x'` lists with `days: []`.
- [ ] **Step 2: Run to verify they fail** — `pnpm --filter @mojito/server exec vitest run test/db/schedules.test.ts` → FAIL.
- [ ] **Step 3: Implement** migration and repo.
- [ ] **Step 4: Run** — same command, plus `test/db/db.test.ts` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(server): schedules table"`

### Task 3: The scheduler

**Files:**
- Create: `apps/server/src/schedules/scheduler.ts`
- Test: `apps/server/test/schedules/scheduler.test.ts`

**Interfaces:**
- Consumes: `SchedulesRepo` (Task 2); `launchCommand`, `LaunchDeps` (`sessions/launch.ts`); `effectiveCommands`, `commandsFor`; `SettingsRepo`; `EventBus`.
- Produces:

```ts
export interface SchedulerDeps {
  schedules: SchedulesRepo;
  settings: Pick<SettingsRepo, "get">;
  launch: LaunchDeps;
  bus: EventBus;
  now(): Date;
  /** Default: (fn, ms) => { const t = setInterval(fn, ms); return () => clearInterval(t); } */
  every?(fn: () => void, ms: number): () => void;
  /** Default: launchCommand. */
  run?(project: string, command: Command, launch: LaunchDeps): Promise<ProjectSessionResult>;
}
export function localMinute(d: Date): { key: string; hhmm: string; weekday: number }; // local time
export function isDue(s: Schedule, m: { hhmm: string; weekday: number }): boolean;   // enabled, time, days ([] = any)
export async function fireDue(deps: SchedulerDeps): Promise<void>;
export function startScheduler(deps: SchedulerDeps): () => void;                     // ticks fireDue every 15_000 ms
```

`fireDue`: for each `isDue` schedule, `claimMinute(id, key)` or skip; look up `commandsFor(effectiveCommands(settings.get().commands), project).find(c => c.id === commandId)` — none → `error` "command not found: <id>"; else `run(...)` → `started`+`sessionId` / `alreadyOpen`+`sessionId` / `error`+message (`ok: false` → its `error`; a throw → its message). Each schedule in its own try/catch. `setLastRun` with `at: now().toISOString()`, emit `schedules.changed`, log `schedule <id> (<command name or id> in <project>): <outcome>`. Runs are awaited one after another (two launches of one project at once gain nothing).

- [ ] **Step 1: Write the failing tests**

```ts
it("localMinute", () => {
  const d = new Date(2026, 11, 3, 3, 7, 42); // local
  expect(localMinute(d)).toEqual({ key: "2026-12-03T03:07", hhmm: "03:07", weekday: 4 });
});
it("isDue honours enabled, time and days", () => { /* [] any day; [1..5] not on 0; enabled false never */ });
it("fires a due schedule once and records started", async () => { /* run resolves {ok:true, session:{id:"mj-web-cmd-a1b2c3"}, alreadyOpen:false}; fireDue twice in the same minute → run called once; lastRun {outcome:"started", sessionId:"mj-web-cmd-a1b2c3", at}; events has schedules.changed */ });
it("a second scheduler over the same db in the same minute does not fire again", async () => {});
it("records alreadyOpen without starting anything", async () => {});
it("records a missing command as an error", async () => { /* lastRun.error "command not found: cmd-ffffff"; run not called */ });
it("an excluded project counts as a missing command", async () => {});
it("one failing launch does not stop the next", async () => { /* first run throws, second schedule still started */ });
it("does not fire a disabled schedule or another minute", async () => {});
```

Fill each body with an in-memory db (`openDb(":memory:")`), a `SettingsRepo` holding the command, a `vi.fn` `run`, a fixed `now`.

- [ ] **Step 2: Run to verify they fail** — `pnpm --filter @mojito/server exec vitest run test/schedules` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — same → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(server): fire due schedules once per minute"`

### Task 4: Routes, relay, rename, wiring

**Files:**
- Create: `apps/server/src/http/routes/schedules.ts`
- Modify: `apps/server/src/http/app.ts` (`AppDeps.schedules: SchedulesRepo`; `app.route("/api", scheduleRoutes(deps))`)
- Modify: `apps/server/src/http/routes/projects.ts` (a rename calls `deps.schedules.renameProject` and emits `schedules.changed` when it changed rows)
- Modify: `apps/server/src/peers/relay.ts` (`GET schedules`, `POST schedules`, `POST schedules/:id`, `POST schedules/:id/remove`; doc comment)
- Modify: `apps/server/src/main.ts` (create the repo, `startScheduler`, stop it on shutdown)
- Modify: `apps/server/test/http/setup.ts` (a `SchedulesRepo` in the deps)
- Test: `apps/server/test/http/schedules.test.ts`, `apps/server/test/peers/relay.test.ts`, `apps/server/test/http/projects.test.ts`

**Interfaces:**
- Consumes: Tasks 1-3.
- Produces (spec, "HTTP"):
  - `GET /api/schedules` → `SchedulesAnswer`; `timeZone` from `Intl.DateTimeFormat().resolvedOptions().timeZone`; each schedule's `command` = `{name, icon}` of `commandsFor(effective, project)`'s match, else null; sorted by `time`, then command name (`localeCompare(…, "en")`).
  - `POST /api/schedules` (`ScheduleBody`) → 201 `{ schedule: ScheduleView }`; 404 `project not found: X` / `command not found: <id>`; 409 `at most 100 schedules`; new id `sch-` + 8 hex from `crypto.randomBytes(4)`.
  - `POST /api/schedules/:id` (`ScheduleBody`) → `{ schedule }`; 400 a malformed id; 404 unknown / project / command.
  - `POST /api/schedules/:id/remove` → `{ ok: true }` (unknown too; 400 malformed id).
  - Every success emits `schedules.changed`.

- [ ] **Step 1: Write the failing tests** — create → 201 with `command: {name: "Clean", icon: "brush-cleaning"}` for `clean` on a mapped project; 404 for an unmapped project and for a command excluded from it; list sorted `03:00` before `22:00`, `timeZone` a non-empty string; update keeps `lastRun`; remove twice → both `{ok: true}`; `sch-XYZ` → 400; 101st create → 409; events include `schedules.changed`. Relay: `matchRelay("POST", ["schedules", "sch-0a1b2c3d", "remove"])` → `/api/schedules/sch-0a1b2c3d/remove`, `matchRelay("GET", ["schedules"])` → `/api/schedules`. Projects: renaming `Web` → `Site` moves its schedules.
- [ ] **Step 2: Run to verify they fail** — `pnpm --filter @mojito/server exec vitest run test/http/schedules.test.ts test/peers/relay.test.ts test/http/projects.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — `pnpm --filter @mojito/server exec vitest run && pnpm typecheck` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(server): schedule routes, relayed to peers, run by a scheduler"`

### Task 5: Web logic — labels and move targets

**Files:**
- Create: `apps/web/src/lib/schedules.ts`
- Test: `apps/web/test/lib/schedules.test.ts`

**Interfaces:**
- Consumes: `HostCommands` (`lib/commandSync.ts`, sync plan Task 4), `syncedFieldsEqual`, `editedLabel`; `ScheduleView`, `SchedulesAnswer`.
- Produces:

```ts
export function daysLabel(days: number[]): string;
export function outcomeLabel(run: ScheduleRun | null, timeZone: string): { text: string; tone: "muted" | "success" | "danger" };
export interface MoveTarget { host: string | null; name: string; unavailable: string | null; note: string | null }
export function moveTargets(s: ScheduleView, from: string | null, hosts: HostCommands[], zones: Map<string | null, string>, now: Date): MoveTarget[];
export function scheduleError(e: unknown, host: string | null): string;   // a peer's 404 → "runs an older Mojito"
export const schedulesPath = "/api/schedules";
export const schedulePath = (id: string) => `/api/schedules/${encodeURIComponent(id)}`;
```

Values: `daysLabel([])` → `"every day"`; `[1,2,3,4,5]` → `"Mon–Fri"`; `[0,6]` → `"Sat, Sun"`; `[1,3]` → `"Mon, Wed"`; `[1,2,3]` → `"Mon–Wed"` (a run of 3+ consecutive days in Mon…Sun order is a range; Sunday sorts last). `outcomeLabel`: null → `{text: "Not run yet", tone: "muted"}`; started → `"Started <HH:MM>"` success; alreadyOpen → `"Skipped — already open"` muted; error → `"Error: <error>"` danger; the time is the run's `at` formatted in the node's `timeZone` (`en-GB`, `hour: "2-digit", minute: "2-digit"`), with `", 2 Dec"` added when not today in that zone. `moveTargets`: every host but `from`, in `hosts` order; `unavailable` = `"offline"` (offline or commands null), `"no <project> here"`, `"no <command name> here"` (no command with that id offered on the project there) — first that applies; `note` = `"<name> differs here (edited <editedLabel>)"` when that host's command is not `syncedFieldsEqual` with the source host's, then `"03:00 in <zone>"` appended (`" · "`) when the target's zone differs from the source's.

- [ ] **Step 1: Write the failing tests** with the values above, plus `moveTargets` for: an offline peer, a peer lacking the project, a peer lacking the command, a peer whose command differs (note text), a peer on another zone (note text), the source host excluded.
- [ ] **Step 2: Run to verify they fail** — `pnpm --filter @mojito/web exec vitest run test/lib/schedules.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — same → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(web): schedule labels and move targets"`

### Task 6: Web hooks — lists, writes, move

**Files:**
- Create: `apps/web/src/hooks/useSchedules.ts`
- Modify: `apps/web/src/lib/schedules.ts` (`moveSchedule`)
- Test: `apps/web/test/lib/schedules.test.ts`

**Interfaces:**
- Consumes: Task 5; `scheduleKeys` (Task 1); `apiFetch`, `apiJson`, `hostApi`.
- Produces:
  - `useScheduleList(host: string | null, enabled: boolean)` — `GET hostApi(host, schedulesPath)` → `SchedulesAnswer`; `refetchInterval: 30_000`, `refetchIntervalInBackground: false`, `retry: false`.
  - `useSaveSchedule(host)` — create (`id` absent) or update; `useToggleSchedule(host)` (update with `enabled` flipped); `useRemoveSchedule(host)`; each invalidates `scheduleKeys.list(host)` on settle, error toast `scheduleError`.
  - `moveSchedule(s: ScheduleView, from: string | null, to: string | null, post: (path: string, body?: unknown) => Promise<unknown>): Promise<"moved" | "copied">` — creates on `to` first (throws its error: nothing changed), then removes on `from`; a failing remove resolves `"copied"` (the hook's toast: "Now on <to>, but still on <from>: delete it there"). `useMoveSchedule()` wraps it and invalidates both hosts.

- [ ] **Step 1: Write the failing tests** for `moveSchedule` with a fake `post`: success calls create on `hostApi(to, schedulesPath)` with `{project, commandId, time, days, enabled}` then remove on `hostApi(from, schedulePath(id) + "/remove")` → `"moved"`; a failing create rejects and never calls remove; a failing remove → `"copied"`.
- [ ] **Step 2: Run to verify they fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — `pnpm --filter @mojito/web exec vitest run && pnpm typecheck` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(web): read, write and move schedules on every node"`

### Task 7: Schedules page, sheets, entry points, docs

**Files:**
- Create: `apps/web/src/components/schedules/SchedulesPage.tsx`, `ScheduleHost.tsx`, `ScheduleRow.tsx`, `ScheduleSheet.tsx`, `MoveScheduleSheet.tsx`
- Modify: `apps/web/src/routes.tsx` (lazy `/schedules`, like `/docker`)
- Modify: `apps/web/src/components/sidebar/SessionSidebar.tsx` and `apps/web/src/components/board/Toolbar.tsx` (a `CalendarClock` link to `/schedules`, `aria-label`/`title` "Schedules", beside Services; the toolbar's from `sm` only)
- Modify: `CLAUDE.md` (Server: a **Schedules** paragraph — table, scheduler rules, routes, relay entries; Web: the page; Layout: the shared types)

Behaviour (spec, "Web"):
- Page: the Services page's frame (header with Back, title "Schedules", Reload, a "New schedule" button); with peers a band per host (this one first, offline peer dimmed alone, never asked), each band's label followed by its `timeZone`; without peers no band, the zone under the header.
- `ScheduleRow`: command icon + name (or "Command not found" in `text-danger`), project, `time · daysLabel`, a `Switch` (toggle), `outcomeLabel` (tone → token class), an in-app link to `sessionHref(host, sessionId)` when that session is listed (`qk.sessions` for this node, the peer snapshot's sessions for a peer), and a menu: Edit, Move to…, Delete (two taps: the item becomes "Tap again to delete" for 3 s).
- `ScheduleSheet` (`SHEET_CONTENT_CLASS`): Node (`freeLaunchHosts(project, self, selfProjects, peers)`; fixed in Edit), Project (that node's projects), Command (`commandsFor` of that node's commands from `useHostCommands`), a read-only line `Runs with <model> · <effort>` (+ ` · worktree`), Time (`<Input type="time">`), Days (seven toggle buttons Mon…Sun, none = every day), Enabled switch; Save → `useSaveSchedule(node)`.
- `MoveScheduleSheet`: `moveTargets(...)` as buttons, disabled ones with their reason, notes under each; a target disabled for `no <command> here` carries a "Sync in Settings" link to `/settings`; picking one runs `useMoveSchedule`.

- [ ] **Step 1: Implement** the components, route, entry points.
- [ ] **Step 2: Verify** — `pnpm test && pnpm typecheck && pnpm build` → PASS (the `safeArea` test covers the new page's frame).
- [ ] **Step 3: Check in the browser** — `pnpm dev`: create a schedule two minutes ahead, watch it start (row → "Started HH:MM", session on the board); leave the session open and set the next minute → "Skipped — already open"; delete its command in Settings → "Command not found" and an error after the next run; with a peer: list both bands, create on the peer, move it back and forth, move to a host lacking the command (disabled). At 375px and 320px the header and rows fit.
- [ ] **Step 4: Commit** — `git add -A && git commit -m "feat(web): Schedules page for every node"`
