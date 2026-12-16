# Resume Sessions After a Reboot Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After a reboot of the machine, Mojito resumes by itself the Claude sessions that were live, unless a Settings switch turns that off.

**Architecture:** The server stores `{bootId, stoppedAt}` in an internal `settings` key. When it starts listening and the machine's boot id differs from the stored one, a pure function picks the sessions from the rows and a sequential round hands each to the existing `resumeSession`. The web adds one card with one switch.

**Tech Stack:** TypeScript, Node 22, better-sqlite3, zod 4, vitest; React 19, TanStack Query, shadcn/ui.

**Spec:** `docs/superpowers/specs/2026-12-16-resume-after-reboot-design.md`

## Global Constraints

- Everything in English: code, comments, logs, UI copy. No new dependency, no migration.
- Nothing is sent to a resumed session: `resumeSession` is used as it is, unchanged.
- Boot id: `/proc/sys/kernel/random/boot_id` on Linux, `sysctl -n kern.bootsessionuuid` on macOS.
- Window before the stop: 60 s. Longest wait on one session: 30 s.
- `resumeAfterReboot` defaults to `true`. `lastRun` is never served by `/api/settings`.
- Log line per session: `resume after reboot: <id> <outcome>`.
- Copy: card "Sessions", switch "Resume sessions after a reboot", line "When this machine restarts, its Claude sessions reopen and wait for you."
- Tests never touch real tmux sessions: the box and the Mac run live agents.
- Work on a branch, `resume-after-reboot`, not on `main`.

## Review Focus

1. A SessionEnd handled just after SIGTERM, so `lastEventAt` is later than `stoppedAt`: still resumed (Task 2).
2. A session that ended `other` days before the reboot: stays ended (Task 2).
3. A row removed, or resumed by a tap, while the round runs: skipped, and the round goes on (Task 2).
4. A `lastRun` row that is corrupt: read as a first start, nothing resumed, no boot failure (Task 1).
5. A reboot with the switch off, then the switch turned on and Mojito restarted: nothing resumed (Task 2).

---

### Task 1: The setting and the stored run

**Files:**
- Modify: `packages/shared/src/types.ts` (`Settings`), `packages/shared/src/api.ts` (`SettingsBody`), `apps/server/src/db/settings.ts`
- Test: `apps/server/test/http/settings.test.ts`

**Interfaces:**
- Produces: `Settings.resumeAfterReboot: boolean`; `SettingsBody.resumeAfterReboot?: boolean`; from `db/settings.ts`, `interface LastRun { bootId: string; stoppedAt: number | null }`, `SettingsRepo.lastRun(): LastRun | null`, `SettingsRepo.setLastRun(run: LastRun): void`.

- [ ] **Step 1: Write the failing tests** in the existing `describe`

```ts
it("resumes after a reboot unless it is switched off, and keeps the rest", async () => {
  const { req, settings } = setup();
  expect(settings.get().resumeAfterReboot).toBe(true);
  const res = await req("/api/settings", { method: "PUT", json: { resumeAfterReboot: false } });
  expect(res.status).toBe(200);
  expect(settings.get()).toEqual({ ...defaultSettings(), resumeAfterReboot: false });
  await req("/api/settings", { method: "PUT", json: { favorites: [] } });
  expect(settings.get().resumeAfterReboot).toBe(false);
});

it("refuses a resumeAfterReboot that is no boolean", async () => {
  const { req } = setup();
  expect((await req("/api/settings", { method: "PUT", json: { resumeAfterReboot: "no" } })).status).toBe(400);
});

it("keeps the last run to itself", async () => {
  const { req, settings } = setup();
  expect(settings.lastRun()).toBeNull();
  settings.setLastRun({ bootId: "a", stoppedAt: 5 });
  expect(settings.lastRun()).toEqual({ bootId: "a", stoppedAt: 5 });
  expect(await (await req("/api/settings")).json()).toEqual(defaultSettings());
});

it("reads a corrupt last run as none", () => {
  const { db, settings } = setup();
  const put = db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('lastRun', ?)");
  for (const value of ["{", "null", "[]", '{"bootId":3,"stoppedAt":1}', '{"bootId":"a","stoppedAt":"x"}']) {
    put.run(value);
    expect(settings.lastRun()).toBeNull();
  }
});
```

- [ ] **Step 2: Run** `pnpm --filter @mojito/server exec vitest run test/http/settings.test.ts`. Expected: the four new tests FAIL.

- [ ] **Step 3: Implement.** Add the field to `Settings` (doc comment: this machine's own, see the spec), `z.boolean().optional()` to `SettingsBody`, `true` to `defaultSettings()`. `get()` takes the stored value only when it is a boolean. `set()` writes it when `!== undefined` (`false` must be stored). `lastRun()` validates both fields by type.

- [ ] **Step 4: Run** the same command, then `pnpm typecheck`. Expected: PASS. If typecheck names a web fixture that builds a whole `Settings`, add `resumeAfterReboot: true` to it.

- [ ] **Step 5: Commit** `feat(server): a setting to resume sessions after a reboot`

### Task 2: The resume round

**Files:**
- Create: `apps/server/src/env/bootId.ts`, `apps/server/src/sessions/rebootResume.ts`
- Modify: `apps/server/src/main.ts`
- Test: `apps/server/test/env/bootId.test.ts`, `apps/server/test/sessions/rebootResume.test.ts`

**Interfaces:**
- Consumes: Task 1's `LastRun`, `lastRun`, `setLastRun`, `resumeAfterReboot`; `resumeSession(id, deps): Promise<LaunchResult>`; `RunTool`/`systemRunTool` from `env/runTool.ts`; `reconcileSessions(...)`'s `ended: string[]`.
- Produces:

```ts
// env/bootId.ts: null (and one console.warn) when it cannot be read or is empty; never rejects
export interface BootIdSystem { platform: NodeJS.Platform; readFile(path: string): Promise<string>; run: RunTool }
export function readBootId(sys?: BootIdSystem): Promise<string | null>;

// sessions/rebootResume.ts
export const STOP_WINDOW_MS = 60_000;
export const START_WAIT_MS = 30_000;
export const START_POLL_MS = 500;
/** Ids to resume, oldest `createdAt` first. `cutOff`: the ids the boot reconcile ended. */
export function sessionsToResume(rows: SessionMeta[], cutOff: ReadonlySet<string>, stoppedAt: number | null): string[];
/** Opens this run; answers the previous one only when the machine rebooted since. */
export function openRun(settings: Pick<SettingsRepo, "lastRun" | "setLastRun">, bootId: string | null): LastRun | null;
/** Notes when Mojito stopped; does nothing with no run stored. */
export function closeRun(settings: Pick<SettingsRepo, "lastRun" | "setLastRun">, now: number): void;
export interface RebootResumeDeps {
  settings: Pick<SettingsRepo, "get" | "lastRun" | "setLastRun">;
  sessions: Pick<SessionsRepo, "list" | "get">;
  resume(id: string): Promise<LaunchResult>;
  stopped(): boolean;
  sleep(ms: number): Promise<void>;
  log(line: string): void;
}
export function resumeAfterReboot(deps: RebootResumeDeps, bootId: string | null, cutOff: ReadonlySet<string>): Promise<void>;
```

- [ ] **Step 1: Write the failing boot id tests**: on `linux` the file's content trimmed; on `darwin` `run` called with `("sysctl", ["-n", "kern.bootsessionuuid"])`, its stdout trimmed; `null` for a rejected read, a non-zero exit, empty output, and platform `win32`.

- [ ] **Step 2: Write the failing selection tests.** `row(id, over)` is an ended claude row: `cwd: "/repo/web"`, `claudeSessionId: "c1"`, `endReason: "other"`, `createdAt: 1`, `lastEventAt: 1`. With `stoppedAt = 1_000_000`:

| Row | Resumed |
|---|---|
| in `cutOff`, `gone`, any `lastEventAt`, also with `stoppedAt` null | yes |
| `other` or `gone`, `lastEventAt` 940_000 | yes |
| `other`, `lastEventAt` 1_000_400 (after the stop) | yes |
| `other`, `lastEventAt` 939_999 | no |
| `other`, `lastEventAt` 999_999, `stoppedAt` null | no |
| `exited` or `oom`, `lastEventAt` 999_999 | no |
| in `cutOff` but a `shell`, or `claudeSessionId` null, or `cwd` `""`, or no longer `ended` | no |

Plus: three picked rows with `createdAt` 30, 10, 20 come back in the order 10, 20, 30.

- [ ] **Step 3: Write the failing run tests**, on a real `SettingsRepo(openDb(":memory:"))`:

```ts
it("is a reboot only when the stored boot id differs", () => {
  expect(openRun(settings, "a")).toBeNull(); // first start
  closeRun(settings, 500);
  expect(openRun(settings, "a")).toBeNull(); // a plain restart
  expect(settings.lastRun()).toEqual({ bootId: "a", stoppedAt: null });
  closeRun(settings, 900);
  expect(openRun(settings, "b")).toEqual({ bootId: "a", stoppedAt: 900 });
  expect(settings.lastRun()).toEqual({ bootId: "b", stoppedAt: null });
});

it("keeps the stored id when this one cannot be read", () => {
  openRun(settings, "a");
  closeRun(settings, 500);
  expect(openRun(settings, null)).toBeNull();
  expect(settings.lastRun()).toEqual({ bootId: "a", stoppedAt: null });
});
```

- [ ] **Step 4: Write the failing round tests**, `resume` and `sleep` faked, the stored run `{bootId: "a", stoppedAt: 1_000_000}`, the current id `"b"`, rows `mj-RIC-1` and `mj-RIC-2` in `cutOff`:
  - `resumes one at a time`: `resume` sets its row to `starting`; `mj-RIC-2` is asked for only after a `sleep` has moved `mj-RIC-1` to `idle`. Logs are `resume after reboot: mj-RIC-1 resumed`, then the same for `mj-RIC-2`.
  - `gives up waiting after 30 s`: the first stays `starting`; the fake sleeps before the second `resume` add up to `START_WAIT_MS`.
  - `goes on after a failure`: the first `resume` answers `{ok: false, status: 400, error: "session directory not found: /x"}`, then in a second case rejects with `new Error("tmux died")`. The second is still resumed; the first's log line ends with `failed: <that message>`.
  - `skips one already live`: a 409 carrying `sessionId` logs `already live`.
  - `goes on when a row is removed midway`: `resume` deletes the first row after answering ok; no wait, the second is resumed.
  - `stops with Mojito`: `stopped()` turns true during the first `sleep`; the second `resume` is never called and `sessions` is not read again (the database may be closed).
  - `does nothing when switched off, and never catches up`: with `resumeAfterReboot: false` no `resume`, `lastRun().bootId` is `"b"`; switched on and run again with `"b"`, still none.
  - `stores the new boot id before the first resume`: asserted inside the fake `resume`.

- [ ] **Step 5: Run** `pnpm --filter @mojito/server exec vitest run test/env/bootId.test.ts test/sessions/rebootResume.test.ts`. Expected: FAIL, modules not found.

- [ ] **Step 6: Implement both files.** `resumeAfterReboot` calls `openRun` first, then reads the switch, then picks from `sessions.list()`. Check `stopped()` before each `resume` and right after each `sleep`.

- [ ] **Step 7: Run** the same command. Expected: PASS.

- [ ] **Step 8: Wire `main.ts`.** Move `let stopping = false` above `serve(...)`. Read the boot id before `reconcileSessions`. In the `serve` listening callback, after its log line, start `resumeAfterReboot` without awaiting it, its rejection logged with `console.error`, with `stopped: () => stopping` and `cutOff` the reconcile's `ended`. It starts there, not earlier: claude's first hook needs the server, and a start that fails to listen must not use up the reboot. In `shutdown`, call `closeRun(settings, Date.now())` right after `stopping = true`.

- [ ] **Step 9: Run** `pnpm test && pnpm typecheck && pnpm build`. Expected: all pass. A failing tmux integration test is re-run alone before it is believed.

- [ ] **Step 10: Commit** `feat(server): resume the live sessions after a reboot`

### Task 3: The switch, and the docs

**Files:**
- Create: `apps/web/src/components/settings/SessionsCard.tsx`
- Modify: `apps/web/src/components/settings/SettingsPage.tsx`, `CLAUDE.md`

**Interfaces:**
- Consumes: `Settings.resumeAfterReboot`, `PUT /api/settings` with `{resumeAfterReboot}`, which answers the whole `Settings`.
- Produces: `export function SessionsCard()`.

- [ ] **Step 1: Implement `SessionsCard`**: the card, switch and line from Global Constraints (the line is the `CardDescription`), `Label` + `Switch` with id `resume-after-reboot`, laid out as the Enabled row of `ScheduleSheet.tsx`. Loading and error as in `DefaultsCard`. The switch writes at once, with no Save button: while the PUT is pending it shows the value being written and is disabled; success puts the answer in `qk.settings`; an error is a toast, and the switch returns to the stored value.

- [ ] **Step 2: Add it to `SECTIONS`** before Theme: `{ id: "sessions", label: "Sessions", card: <SessionsCard /> }`. Update the page's doc comment.

- [ ] **Step 3: Update `CLAUDE.md`**: a "Resume after a reboot" entry after "Resume" under Server (boot id, `lastRun`, the two rules and the 60 s window, why it starts on listen, one at a time, nothing sent, the setting per machine), and the Sessions card in the Settings line under Web.

- [ ] **Step 4: Verify.** `pnpm test && pnpm typecheck && pnpm build` pass. In `pnpm dev`, at desktop width and at 375 px: the switch is on, turning it off survives a reload, and with the server stopped a toggle toasts and goes back.

- [ ] **Step 5: Commit** `feat(web): the switch to resume sessions after a reboot`

---

## After the merge, with the human

Deploying is the human's call, and so is the reboot. The first start of this version only stores the boot id, so deploy **before** the reboot that should be covered. Then, on ai-tonic, reboot with one session at its prompt, one mid-turn and one blocked on a question, and check that all three are back, with one log line each (`journalctl --user -u mojito | grep "resume after reboot"`). Note in the spec whether claude shows the question again.
