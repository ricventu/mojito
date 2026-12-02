# Command Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Settings → Commands shows every node's commands in one list, each with its state and last edit date on each node, and syncs a command by the version the human picks.

**Architecture:** Each command gains a server-stamped `editedAt`. A new `POST /api/commands/sync` applies upserts/removes by id with an optimistic check (`expected`), relayed to peers. The web reads every host's `GET /api/commands`, compares them in a pure `lib/commandSync.ts`, and writes each host that needs it. Part 1 of the spec; Part 2 (schedules) is `2026-12-02-command-schedules.md` and depends on this.

**Tech Stack:** TypeScript, zod 4, Hono 4, better-sqlite3, React 19, TanStack Query, shadcn/ui, vitest.

**Spec:** `docs/superpowers/specs/2026-12-02-command-schedules-design.md` (Part 1 — Command sync)

## Global Constraints

- zod **4**; schemas live in `packages/shared/src/commandSchemas.ts`, never in `commands.ts` (the board's eager chunk carries no zod).
- Commands are matched across nodes **by id** only.
- `excluded` is each node's own: never compared, never overwritten on an existing command by a sync.
- `editedAt` is ISO 8601, stamped by the server (`new Date(deps.now()).toISOString()`), never by the Settings client; a synced version keeps the `editedAt` it carries.
- The relay carries GET and POST only; a peer's settings stay off the relay — only `POST commands/sync` is added.
- Copy is English; colours only through the `index.css` tokens (`text-success`/`info`/`warning`/`danger`), never a raw palette class; lucide icons with `size`.
- Web logic lives in `src/lib`, tested in node (`apps/web/test/lib`); components are glue.
- Peer query keys live outside `qk` (as `dockerKeys`).

## Review Focus

- **An older peer** (no `editedAt`, no `/api/commands/sync`): its commands compare normally, its dates read "unknown"/"default", a sync to it reads "<peer> runs an older Mojito" — Task 5 (`syncError`) and Task 3 (absent `editedAt` parses).
- **A default edited back to the shipped text**: the stored copy is dropped by `normalizeCommands`, so the node shows "default" again, and that is `same` as a node that never edited it — Task 1 test.
- **A command bound to a project only one node maps**: `notHere` on the other, never "missing", never written by Sync all — Task 4 tests.
- **The target changed between read and sync** (another device edited it): 409, nothing written on that host, every host refetched — Task 3 test, Task 6 refetch on settle.
- **A partial failure** (mac answers 409, ai-tonic succeeds): the successful writes stand, one toast per failed host — Task 6 (`useCommandSync` reports per host).

---

### Task 1: `editedAt` and its stamping (shared)

**Files:**
- Modify: `packages/shared/src/commands.ts` (`Command`, new `syncedFieldsEqual`, `stampEdits`)
- Modify: `packages/shared/src/commandSchemas.ts` (`CommandSchema`)
- Test: `packages/shared/test/commands.test.ts`

**Interfaces:**
- Produces:
  - `Command.editedAt?: string`
  - `syncedFieldsEqual(a: Command, b: Command): boolean` — equal id, name, prompt, icon, project, model, effort, worktree (not `excluded`, not `editedAt`).
  - `stampEdits(before: CommandsSetting, after: CommandsSetting, now: string): CommandsSetting` — each item of `after`: the command of the same id in `effectiveCommands(before)` is `prev`; `prev && syncedFieldsEqual(prev, item)` → `editedAt: prev.editedAt` (absent stays absent); else `editedAt: now`. `removed` untouched.

- [ ] **Step 1: Write the failing tests**

```ts
describe("editedAt", () => {
  const lint: Command = { id: "cmd-a1b2c3", name: "Lint", prompt: "run lint", icon: "bug", project: null, excluded: [], model: "sonnet", effort: "low", worktree: false };
  it("CommandSchema keeps an ISO editedAt and accepts none", () => {
    expect(CommandSchema.parse({ ...lint, editedAt: "2026-12-02T03:00:00.000Z" }).editedAt).toBe("2026-12-02T03:00:00.000Z");
    expect(CommandSchema.parse(lint).editedAt).toBeUndefined();
    expect(CommandSchema.safeParse({ ...lint, editedAt: "yesterday" }).success).toBe(false);
  });
  it("syncedFieldsEqual ignores excluded and editedAt", () => {
    expect(syncedFieldsEqual(lint, { ...lint, excluded: ["Web"], editedAt: "2026-12-01T00:00:00.000Z" })).toBe(true);
    expect(syncedFieldsEqual(lint, { ...lint, prompt: "run lint --fix" })).toBe(false);
  });
  it("stampEdits stamps a new or changed command and keeps an unchanged one's date", () => {
    const before = { items: [{ ...lint, editedAt: "2026-11-01T00:00:00.000Z" }], removed: [] };
    const now = "2026-12-02T10:00:00.000Z";
    expect(stampEdits(before, before, now).items[0].editedAt).toBe("2026-11-01T00:00:00.000Z");
    expect(stampEdits(before, { items: [{ ...lint, prompt: "x" }], removed: [] }, now).items[0].editedAt).toBe(now);
    expect(stampEdits(before, { items: [{ ...lint, excluded: ["Web"] }], removed: [] }, now).items[0].editedAt).toBe("2026-11-01T00:00:00.000Z");
    const fresh = { ...lint, id: "cmd-ffffff", name: "New" };
    expect(stampEdits(before, { items: [...before.items, fresh], removed: [] }, now).items[1].editedAt).toBe(now);
  });
  it("an edit of a shipped default is stamped; one equal to the shipped text is normalised away", () => {
    const edited = { ...DEFAULT_COMMANDS[0], model: "opus" as const };
    expect(stampEdits(EMPTY_COMMANDS, { items: [edited], removed: [] }, "2026-12-02T10:00:00.000Z").items[0].editedAt).toBe("2026-12-02T10:00:00.000Z");
    expect(normalizeCommands({ items: [{ ...DEFAULT_COMMANDS[0], editedAt: "2026-12-02T10:00:00.000Z" }], removed: [] }).items).toEqual([]);
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @mojito/shared exec vitest run test/commands.test.ts`
Expected: FAIL (`syncedFieldsEqual`/`stampEdits` not exported; `editedAt` stripped).

- [ ] **Step 3: Implement** — `CommandSchema` gains `editedAt: z.iso.datetime().optional()`; `Command.editedAt` documented as "the last change of what a sync compares, stamped by the server; absent = never edited here". Add `syncedFieldsEqual` and `stampEdits` to `commands.ts`. `sameCommand` (used by `normalizeCommands`) keeps ignoring `editedAt`.

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm --filter @mojito/shared exec vitest run`
Expected: PASS (all shared tests).

- [ ] **Step 5: Commit**

```bash
git add packages/shared && git commit -m "feat(shared): a command's last edit date"
```

### Task 2: Applying a sync (shared)

**Files:**
- Modify: `packages/shared/src/commands.ts` (`applyCommandSync`, `syncConflict`)
- Modify: `packages/shared/src/commandSchemas.ts` (`CommandSyncBody`)
- Modify: `packages/shared/src/index.ts` (exports, if not `export *`)
- Test: `packages/shared/test/commands.test.ts`

**Interfaces:**
- Consumes: `syncedFieldsEqual` (Task 1).
- Produces:
  - `CommandSyncBody = z.object({ upsert: z.array(CommandSchema).max(100), remove: z.array(z.string()).max(100), expected: z.record(z.string(), CommandSchema.nullable()) })` plus a refine: every id in `upsert` and `remove` is a key of `expected`, and an id is in at most one of the two lists; `type CommandSyncBody`.
  - `syncConflict(effective: Command[], expected: Record<string, Command | null>): Command | string | null` — the first id whose current command differs from what the client saw (null↔present, or `!syncedFieldsEqual`); returns the current command, or the id when the current is null; null when all match.
  - `applyCommandSync(local: CommandsSetting, body: Pick<CommandSyncBody, "upsert" | "remove">, mappedProjects: string[]): CommandsSetting` — by id: an upsert of an id present in `effectiveCommands(local)` keeps that command's `excluded`; a new one takes `excluded.filter(p => mappedProjects.includes(p))`; an upserted default id leaves `removed`; a remove drops a custom item, and for a default id drops its stored copy and adds the id to `removed`. Returns `normalizeCommands(...)`. `editedAt` comes from the body as is.

- [ ] **Step 1: Write the failing tests**

```ts
describe("applyCommandSync", () => {
  const lint: Command = { id: "cmd-a1b2c3", name: "Lint", prompt: "run lint", icon: "bug", project: null, excluded: [], model: "sonnet", effort: "low", worktree: false, editedAt: "2026-11-28T00:00:00.000Z" };
  it("adds a command, keeping only the excluded projects this node maps", () => {
    const out = applyCommandSync(EMPTY_COMMANDS, { upsert: [{ ...lint, excluded: ["Api", "Web"] }], remove: [] }, ["Web"]);
    expect(out.items).toEqual([{ ...lint, excluded: ["Web"] }]);
  });
  it("replaces a command but keeps this node's excluded", () => {
    const local = { items: [{ ...lint, excluded: ["Web"] }], removed: [] };
    const out = applyCommandSync(local, { upsert: [{ ...lint, prompt: "run lint --fix", excluded: [] }], remove: [] }, ["Web"]);
    expect(out.items).toEqual([{ ...lint, prompt: "run lint --fix", excluded: ["Web"] }]);
  });
  it("removes a custom command and a default", () => {
    const out = applyCommandSync({ items: [lint], removed: [] }, { upsert: [], remove: ["cmd-a1b2c3", "clean"] }, []);
    expect(out).toEqual({ items: [], removed: ["clean"] });
  });
  it("upserting a removed default restores it", () => {
    const out = applyCommandSync({ items: [], removed: ["clean"] }, { upsert: [{ ...DEFAULT_COMMANDS[0], model: "opus" }], remove: [] }, []);
    expect(out.removed).toEqual([]);
    expect(out.items[0]).toMatchObject({ id: "clean", model: "opus" });
  });
});
describe("syncConflict", () => {
  it("names what changed since the client read it", () => {
    const lint = { id: "cmd-a1b2c3", name: "Lint", prompt: "a", icon: "bug", project: null, excluded: [], model: "sonnet", effort: "low", worktree: false } as Command;
    expect(syncConflict([lint], { "cmd-a1b2c3": { ...lint, excluded: ["Web"] } })).toBeNull();
    expect(syncConflict([lint], { "cmd-a1b2c3": { ...lint, prompt: "b" } })).toEqual(lint);
    expect(syncConflict([lint], { "cmd-a1b2c3": null })).toEqual(lint);
    expect(syncConflict([], { "cmd-a1b2c3": lint })).toBe("cmd-a1b2c3");
  });
});
it("CommandSyncBody wants an expected entry for every id touched", () => {
  expect(CommandSyncBody.safeParse({ upsert: [], remove: ["clean"], expected: {} }).success).toBe(false);
  expect(CommandSyncBody.safeParse({ upsert: [], remove: ["clean"], expected: { clean: null } }).success).toBe(true);
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @mojito/shared exec vitest run test/commands.test.ts`
Expected: FAIL (not exported).

- [ ] **Step 3: Implement** the three in the files above.

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm --filter @mojito/shared exec vitest run && pnpm typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/shared && git commit -m "feat(shared): apply a command sync by id"
```

### Task 3: Server — stamping on write, the sync route, the relay entry

**Files:**
- Modify: `apps/server/src/http/routes/settings.ts` (stamp `commands` on PUT)
- Modify: `apps/server/src/http/routes/projects.ts` (`updateCommands` stamps a rename)
- Modify: `apps/server/src/http/routes/commands.ts` (`POST /commands/sync`)
- Modify: `apps/server/src/peers/relay.ts` (`ALLOWED` gains `{ method: "POST", pattern: ["commands", "sync"] }`, doc comment updated)
- Test: `apps/server/test/http/settings.test.ts`, `apps/server/test/http/commands.test.ts`, `apps/server/test/http/projects.test.ts`, `apps/server/test/peers/relay.test.ts`

**Interfaces:**
- Consumes: `stampEdits` (Task 1), `CommandSyncBody`, `applyCommandSync`, `syncConflict` (Task 2).
- Produces: `POST /api/commands/sync` → 200 `{ commands: Command[] }` (the effective list after), 400 invalid body, 409 `{ error }` for a conflict (`"<name> changed on <cfg.name>, check again"`, or `"<id> changed on <cfg.name>, check again"` when it no longer exists) or a name clash (`CommandsSettingBody`'s message); emits `settings.updated` on success only.

- [ ] **Step 1: Write the failing tests**

```ts
// settings.test.ts
it("stamps a changed command and keeps an unchanged one's date", async () => {
  const ctx = setup({ now: () => Date.parse("2026-12-02T10:00:00.000Z") });
  const lint = { id: "cmd-a1b2c3", name: "Lint", prompt: "run lint", icon: "bug", project: null, excluded: [], model: "sonnet", effort: "low", worktree: false };
  await ctx.req("/api/settings", { method: "PUT", body: JSON.stringify({ commands: { items: [lint], removed: [] } }) });
  expect((await (await ctx.req("/api/commands")).json()).commands.at(-1).editedAt).toBe("2026-12-02T10:00:00.000Z");
  // A client sending a date of its own is ignored.
  await ctx.req("/api/settings", { method: "PUT", body: JSON.stringify({ commands: { items: [{ ...lint, editedAt: "2030-01-01T00:00:00.000Z" }], removed: [] } }) });
  expect((await (await ctx.req("/api/commands")).json()).commands.at(-1).editedAt).toBe("2026-12-02T10:00:00.000Z");
});

// commands.test.ts
describe("POST /api/commands/sync", () => {
  it("writes the version sent and answers the list", async () => { /* upsert custom with editedAt "2026-11-28T00:00:00.000Z", expected { id: null } → 200, list contains it with that editedAt, events include settings.updated */ });
  it("refuses a command changed since it was read", async () => { /* stored lint prompt "a"; expected prompt "b" → 409 { error: "Lint changed on box, check again" }, settings unchanged, no settings.updated */ });
  it("refuses a name another command holds", async () => { /* stored cmd-a1b2c3 "Lint"; upsert cmd-ffffff "lint" → 409, error contains "duplicate command name" */ });
  it("400s an id touched without an expected entry", async () => { /* → 400 */ });
});

// projects.test.ts
it("a rename stamps the commands bound to the project", async () => { /* command project "Web" → rename to "Site" with now 2026-12-02T10:00Z → its editedAt is that */ });

// relay.test.ts
it("relays a command sync", () => {
  expect(matchRelay("POST", ["commands", "sync"])).toBe("/api/commands/sync");
  expect(matchRelay("PUT", ["settings"])).toBeNull();
});
```

Fill each `/* … */` with the setup/request/assertions it names, in the style of the surrounding tests.

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @mojito/server exec vitest run test/http test/peers/relay.test.ts`
Expected: FAIL on the new tests.

- [ ] **Step 3: Implement**
  - settings PUT: when `body.data.commands` is present, replace it with `stampEdits(deps.settings.get().commands, body.data.commands, iso(now))` before `set` (`now = deps.now ?? Date.now`).
  - projects `updateCommands`: stamp `after` against `before` the same way (only `syncedFieldsEqual` changes get a date, so a removal's `excluded` edits do not).
  - sync route: `parseBody(c, CommandSyncBody)` → 400; `syncConflict(effectiveCommands(stored), expected)` → 409; `next = applyCommandSync(stored, body, deps.projects.list().map(p => p.name))`; validate `CommandsSettingBody.safeParse(next)` → 409 with its first issue's message; `deps.settings.setCommands(next)`; emit; answer.

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm --filter @mojito/server exec vitest run && pnpm typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/server && git commit -m "feat(server): stamp command edits and sync a command by id, relayed to peers"
```

### Task 4: Comparing hosts (web lib)

**Files:**
- Create: `apps/web/src/lib/commandSync.ts`
- Test: `apps/web/test/lib/commandSync.test.ts`

**Interfaces:**
- Consumes: `syncedFieldsEqual` (Task 1), `CommandSyncBody` type (Task 2).
- Produces:

```ts
export type CellState = "same" | "differs" | "missing" | "notHere" | "offline";
export interface HostCommands {
  host: string | null;        // null = this node
  name: string;               // display name (self's from /api/peers, "This node" without peers)
  online: boolean;
  projects: string[];         // the host's mapped projects
  commands: Command[] | null; // null = not loaded or failed (shown as offline)
}
export interface SyncCell { host: string | null; name: string; state: CellState; command: Command | null }
export interface SyncVersion { command: Command; hosts: string[] }   // hosts holding it (syncedFieldsEqual)
export interface SyncRow { id: string; command: Command; cells: SyncCell[]; inSync: boolean; versions: SyncVersion[]; oneTap: boolean }
export interface HostWrite { host: string | null; name: string; body: CommandSyncBody }

export function compareCommands(hosts: HostCommands[]): SyncRow[];
export function syncWrites(row: SyncRow, hosts: HostCommands[], choice: Command | null): HostWrite[];
export function syncAllWrites(rows: SyncRow[], hosts: HostCommands[]): HostWrite[];
export function editedLabel(c: Command | null, now: Date): string; // "default" | "unknown" | "2 Dec" | "2 Dec 2025"
```

Rules: rows in this node's order, then ids only peers hold (first host order). `row.command` = this node's, else the first host's that has it. A cell: host offline or `commands === null` → `offline`; holds the id → `same` if `syncedFieldsEqual` with `row.command`, else `differs`; lacks it → `notHere` when `row.command.project !== null && !projects.includes(row.command.project)`, else `missing`. `inSync` = every cell `same`/`notHere`/`offline`. `oneTap` = `!inSync && versions.length === 1` (only `missing` cells to fill). `syncWrites(row, hosts, choice)`: for every non-offline host — `choice === null`: a host holding it gets `{ upsert: [], remove: [id], expected: { [id]: current } }`; else skip a host already `syncedFieldsEqual` with `choice` and a `notHere` host; the rest get `{ upsert: [choice], remove: [], expected: { [id]: current ?? null } }`. `syncAllWrites`: the `oneTap` rows' writes merged into one body per host. `editedLabel`: absent → `"default"` for a shipped default id, else `"unknown"`; same year as `now` → `"2 Dec"`, else `"2 Dec 2025"` (`en-GB`, `day: "numeric", month: "short"`).

- [ ] **Step 1: Write the failing tests** — named, with these assertions:

```ts
it("marks each host same, differs, missing, notHere or offline", () => {
  // self: lint(prompt a), clean; mac: lint(prompt b); box2 offline; mac maps no "Api"; api-bound command "deploy" on self only.
  // → lint cells: self same, mac differs, box2 offline; clean: mac missing; deploy: mac notHere.
});
it("a command only a peer holds is listed after this node's, the peer's as reference", () => {});
it("a row with notHere and offline cells only is in sync", () => {});
it("syncWrites writes the chosen version where it differs or is missing, with what each host held", () => {
  // expect(writes).toEqual([{ host: "mac", name: "mac", body: { upsert: [choice], remove: [], expected: { "cmd-a1b2c3": macLint } } }]);
});
it("syncWrites with Not there removes it from every host holding it", () => {});
it("syncWrites never writes a notHere host", () => {});
it("syncAllWrites does only the one-tap rows, one body per host", () => {});
it("editedLabel", () => {
  const now = new Date("2026-12-02T12:00:00Z");
  expect(editedLabel({ ...DEFAULT_COMMANDS[0] }, now)).toBe("default");
  expect(editedLabel({ ...lint, editedAt: undefined }, now)).toBe("unknown");
  expect(editedLabel({ ...lint, editedAt: "2026-11-28T09:00:00.000Z" }, now)).toBe("28 Nov");
  expect(editedLabel({ ...lint, editedAt: "2025-11-28T09:00:00.000Z" }, now)).toBe("28 Nov 2025");
});
```

Fill each body with fixtures and `expect`s that pin the behaviour its name states.

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter @mojito/web exec vitest run test/lib/commandSync.test.ts`
Expected: FAIL (module missing).

- [ ] **Step 3: Implement** `apps/web/src/lib/commandSync.ts` to the rules above.

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm --filter @mojito/web exec vitest run test/lib/commandSync.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/lib/commandSync.ts apps/web/test/lib/commandSync.test.ts && git commit -m "feat(web): compare commands across nodes"
```

### Task 5: Reading and writing hosts (web hook + errors)

**Files:**
- Create: `apps/web/src/hooks/useCommandSync.ts`
- Modify: `apps/web/src/lib/queryKeys.ts` (`commandKeys`)
- Modify: `apps/web/src/lib/commandSync.ts` (`syncError`)
- Test: `apps/web/test/lib/commandSync.test.ts`

**Interfaces:**
- Consumes: `compareCommands`, `HostCommands`, `HostWrite` (Task 4); `peerCommands` (`lib/commandForm.ts`); `hostApi`; `usePeers`, `useProjects`.
- Produces:
  - `commandKeys = { all: ["host-commands"] as const, list: (host: string | null) => ["host-commands", host ?? ""] as const }` — outside `qk`.
  - `useHostCommands(): { hosts: HostCommands[]; rows: SyncRow[]; loading: boolean }` — one query per host (`GET hostApi(host, "/api/commands")` through `peerCommands`; disabled for an offline peer; `retry: false`); this node's list also refetched when `qk.settings` changes (invalidate `commandKeys.list(null)` from the commands write's `onSettled`). Self projects from `useProjects`, a peer's from its snapshot.
  - `useSyncCommands(): (writes: HostWrite[]) => Promise<void>` — `POST hostApi(w.host, "/api/commands/sync")` per write in parallel (`Promise.allSettled`); a toast per failure `${w.name}: ${syncError(e, w.host)}`; one success toast when all succeeded ("Synced <n> node(s)"); always invalidates `commandKeys.all` and `qk.settings`.
  - `syncError(e: unknown, host: string | null): string` — an `ApiError` 404 from a peer → `"runs an older Mojito"`; else the error's message.

- [ ] **Step 1: Write the failing test**

```ts
it("syncError names an older peer", () => {
  expect(syncError(new ApiError(404, "not found", { error: "not found" }), "mac")).toBe("runs an older Mojito");
  expect(syncError(new ApiError(409, "Lint changed on mac, check again", null), "mac")).toBe("Lint changed on mac, check again");
});
```


- [ ] **Step 2: Run to verify it fails**

Run: `pnpm --filter @mojito/web exec vitest run test/lib/commandSync.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement** `syncError`, `commandKeys`, and the two hooks.

- [ ] **Step 4: Run to verify**

Run: `pnpm --filter @mojito/web exec vitest run && pnpm typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web && git commit -m "feat(web): read and sync every node's commands"
```

### Task 6: Settings → Commands across nodes, the Sync sheet, Import removed

**Files:**
- Modify: `apps/web/src/components/settings/CommandsCard.tsx`
- Create: `apps/web/src/components/settings/SyncCommandSheet.tsx`
- Create: `apps/web/src/components/settings/SyncChips.tsx`
- Delete: `apps/web/src/components/settings/ImportCommandsDialog.tsx`; remove `importableRows`/`importErrorMessage` from `lib/commandForm.ts` and their tests if nothing else uses them (keep `peerCommands`); remove `importCommands` from shared only if unused after this (grep).
- Modify: `CLAUDE.md` (Commands paragraph: sync replaces Import, `editedAt`, `/api/commands/sync` on the relay table; Web → Settings → Commands)

**Interfaces:**
- Consumes: `useHostCommands`, `useSyncCommands` (Task 5), `syncWrites`, `syncAllWrites`, `editedLabel` (Task 4).

Behaviour (spec, "The list"):
- Without peers the card renders as today (groups, tags, Removed defaults) — no chips.
- With peers: each command row (this node's grouping kept; then a "Only on other nodes" group for ids this node lacks) shows `SyncChips`: per host `name ✓ 28 Nov` (same), `name ≠ 28 Nov` (differs, `text-warning`), `name —` (missing), dimmed `name · not here` (notHere), dimmed `name · offline`; and, when `!row.inSync`, a `Sync` button (one-tap rows: "Add to <names>" runs `syncWrites(row, hosts, row.command)` directly).
- `SyncCommandSheet` (`SHEET_CONTENT_CLASS`): one radio option per `row.versions` entry — hosts, `editedLabel`, name, `model · effort`, the prompt's first 3 lines (`line-clamp-3`, `whitespace-pre-wrap`) — plus "Not there (delete everywhere)"; Sync runs `syncWrites(row, hosts, choice)` and closes on success.
- Card header: "Sync all" (shown when some row is `oneTap`) runs `syncAllWrites`; when conflicts remain after it, a toast "<n> command(s) differ — sync them one by one".
- A peer-only row has no Edit (tapping it opens its Sync sheet).
- Touch: chips wrap under the name below `sm`; the row stays one tap target for Edit.

- [ ] **Step 1: Implement the components and remove Import** as above.

- [ ] **Step 2: Verify**

Run: `pnpm test && pnpm typecheck && pnpm build`
Expected: all PASS, build succeeds.

- [ ] **Step 3: Check in the browser** — `pnpm dev` with a second instance as a peer (`MOJITO_PEERS`), or against the box: edit a command on one node, see `≠` with dates on the other, Sync choosing each side, Not there, Sync all with a missing command, a 409 after editing on the other node with the sheet open. At 375px the rows stay readable.

- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "feat(web): Settings → Commands shows every node's commands and syncs them"
```
