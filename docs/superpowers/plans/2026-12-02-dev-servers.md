# Dev Servers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** List every host's listening php/node processes on the Docker page, with Stop and Open.

**Architecture:** The server scans with `lsof` + `ps` (pure parsers, an injected runner), groups
listeners by process group, and stops a group by signalling its listeners and their php/node
ancestors. Routes mirror Docker's and are relayed to peers. The web adds one query per host and a
"Dev servers" group under each band.

**Tech Stack:** Hono, node `child_process.execFile`, React 19, TanStack Query, vitest.

**Spec:** `docs/superpowers/specs/2026-12-02-dev-servers-design.md`

## Global Constraints

- No new dependency. English copy. Colours through `index.css` tokens only.
- Every external command runs through `spawnEnv()` env and `execFile` (no shell).
- Stop stays under the relay's 30 s: 5 s TERM grace, then KILL, 1 s more.
- Tests never signal a real process: the runner and `kill` are injected.

## Review Focus

- A pid reused between list and Stop: Stop re-scans and 404s a pgid no longer listening.
- A server started by a shell or by claude without job control (same pgid as the shell/claude):
  only listeners and their php/node ancestors are signalled, never the whole group.
- Mojito's own group (and its dev Vite) never listed, so never stoppable.
- `lsof` exits 1 with no output when nothing listens: an empty list, not an error.
- IPv4 and IPv6 listeners on the same port: one port entry per address, deduped.

---

### Task 1: Shared types and the pure scan

**Files:** Create `packages/shared/src/devServers.ts` (export from `index.ts`),
`apps/server/src/devservers/scan.ts`; Test `apps/server/test/devservers/scan.test.ts`.

**Produces:**
- shared: `DevRuntime = "node" | "php"`, `DevServerPort {address, port}`,
  `DevServer {pgid, runtime, command, cwd: string | null, ports, pids, startedAt /* ms */}`,
  `DevServersAnswer = {available: true; servers} | {available: false; reason}`,
  `DevServerStopResult {ok: true; forced: boolean}`, `isPgid(s)` (`/^[1-9]\d{0,9}$/`).
- scan: `parseListeners(lsof): Map<pid, DevServerPort[]>`, `parseCwds(lsof): Map<pid, string>`,
  `parseProcesses(ps): Map<pid, Proc>` (`Proc {pid, ppid, pgid, elapsed /* s */, command}`),
  `parseEtime("[[dd-]hh:]mm:ss")`, `runtimeOf(command)`,
  `signalSet(pgid, listenerPids, procs): number[]`,
  `buildServers({listeners, procs, cwds, selfPid, home, now}): DevServer[]` (sorted by first port).

- [ ] Tests first: lsof `-F` parsing (`*:8010`, `127.0.0.1:8700`, `[::1]:5173`), etime forms,
  `runtimeOf` (`/opt/…/bin/php -S` → php, `php8.4` → php, `node-MainThread`-free argv `node x` →
  node, `php-fpm` → null), grouping of the eight workers into one server, self group excluded,
  the ancestor chain stopping at `bash`, command shortened (`php -S … ~/code/…`). Run, see them
  fail, implement, see them pass. Commit.

### Task 2: Service, routes, relay

**Files:** Create `apps/server/src/devservers/service.ts`, `apps/server/src/http/routes/devServers.ts`;
Modify `http/app.ts` (`AppDeps.devServers?`), `peers/relay.ts`; Test
`apps/server/test/devservers/service.test.ts`, `apps/server/test/http/devServers.test.ts`,
`apps/server/test/peers/relay.test.ts`.

**Produces:** `DevServerService {list(): Promise<DevServersAnswer>; stop(pgid): Promise<DevServerStopResult>}`,
`devServerService(sys: DevSys)`, `DevServerError(status, message)`; routes `GET /api/devservers`,
`POST /api/devservers/:pgid/stop` (bad pgid 400, unknown 404).

- [ ] Tests first with a fake `DevSys` (run, kill, alive, sleep, selfPid, home, now): lsof missing
  → `available: false`; lsof exit 1 empty → `[]`; stop of an unknown pgid → 404, nothing signalled;
  TERM then all gone → `forced: false`; a survivor → KILL, `forced: true`; EPERM → 409. Routes and
  relay entries. Implement, green, commit.

### Task 3: Web logic

**Files:** Modify `apps/web/src/lib/docker.ts` (or a new `lib/devServers.ts`), `lib/queryKeys.ts`;
Test `apps/web/test/lib/devServers.test.ts`.

**Produces:** `devServerUrl(port, {host, browserHost, peerUrl}): string | null`,
`devServerLabel(server)`, `devServerStopPath(host, pgid)`, `devServerKeys {all, list(host)}`;
`hostListView` reused or a sibling for the servers answer.

- [ ] Tests first: loopback listener → URL only for self on a loopback browser; `*`/`0.0.0.0`/`::`
  → browser host for self, peer URL hostname for a peer; IPv6 browser host bracketed. Implement,
  green, commit.

### Task 4: Web UI and docs

**Files:** Create `hooks/useDevServers.ts`, `components/docker/DevServers.tsx`,
`components/docker/DevServerRow.tsx`; Modify `DockerHost.tsx`, `DockerPage.tsx` (title
"Services"), `CLAUDE.md`.

- [ ] Rows: runtime dot, cwd (title: command), command line, ports as chips, "since"; Open link
  (new tab) per reachable port; Stop two taps within 4 s. Typecheck, full test suite, check in
  Chrome against the Mac's server list. Commit.
