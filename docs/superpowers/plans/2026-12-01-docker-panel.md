# Docker Panel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A `/docker` page listing every instance's Docker containers grouped by stack, with
Start, Stop and Delete (optionally with volumes) on a container and on a stack.

**Architecture:** The server talks to the Docker Engine API over its unix socket (`node:http`,
`socketPath`), behind a small `DockerService`, served at `/api/docker…` and added to the peer
relay's allowlist. The web page polls each host through `hostApi`. Pure logic (grouping, which
actions, which volumes are kept) lives in `lib/docker.ts`.

**Tech Stack:** Node 22, Hono 4, vitest; React 19, TanStack Query, shadcn/ui, lucide; zod 4.

**Spec:** `docs/superpowers/specs/2026-12-01-docker-panel-design.md`

## Global Constraints

- No new dependency. Docker over `node:http` with `socketPath`, unversioned API paths.
- Socket: `DOCKER_HOST` when `unix://…`, else the first existing of `/var/run/docker.sock`,
  `<home>/.docker/run/docker.sock`, else `/var/run/docker.sock`. Resolved on **every** request (Docker
  Desktop may start after Mojito).
- Timeouts: list 5 s, action 30 s.
- Unavailable (ENOENT, ECONNREFUSED → "Docker is not running"; EACCES → "no permission on the
  Docker socket") is a 200 `{ available: false, reason }` on the list, a 502 `{error: reason}` on an action.
- Never `force`; never remove a live container (409). Volumes only with `{ volumes: true }`; a volume any
  other container mounts is kept. Binds are never touched.
- Remove is `POST …/remove`, never DELETE. Error bodies are always `{ error }`.
- `:id` 12–64 lowercase hex; `:stack` `^[a-z0-9][a-z0-9_-]*$`; checked before any Docker call (400).
- Copy is English; Tailwind utilities + shadcn only; lucide icons with `size`.
- zod stays out of the board's bundle: the zod `RemoveBody` goes in `shared/src/api.ts`, the rest in a
  zod-free `shared/src/docker.ts`.

## Review Focus

1. A peer running an older Mojito: the relay's catch-all 404 `{error:"not found"}` must read "runs an older
   Mojito", not "not found" — test in Task 4 (`dockerError`).
2. Docker off on one host while a peer is fine: that band shows the reason, the others still list — the
   list is 200 `available:false` (Task 3 route test) and each host is its own query (Task 5).
3. Deleting a stack whose volume another stack also mounts: kept, named in `keptVolumes` — Task 2 test
   "keeps a volume another container mounts".
4. A container already stopped/started when the tap lands (another device, or the 5 s poll was behind):
   Docker's 304 is success — Task 2 test "treats 304 as done".
5. A short id or one with uppercase/`../`: 400 before Docker is asked — Task 3 route test.

---

### Task 1: Shared Docker types

**Files:**
- Create: `packages/shared/src/docker.ts`
- Modify: `packages/shared/src/index.ts` (export it), `packages/shared/src/api.ts` (`RemoveBody`)
- Test: `packages/shared/test/docker.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface DockerPort { public: number; private: number; type: string }
  export interface DockerContainer {
    id: string; name: string; image: string; state: string; status: string; created: number;
    stack: string | null; workdir: string | null; ports: DockerPort[]; volumes: string[];
  }
  export type DockerAnswer = { available: false; reason: string } | { available: true; containers: DockerContainer[] };
  export const DOCKER_ACTIONS = ["start", "stop", "remove"] as const;
  export type DockerAction = (typeof DOCKER_ACTIONS)[number];
  export interface DockerActionResult { ok: true; keptVolumes?: string[] }
  export function isDockerId(s: string): boolean;     // /^[0-9a-f]{12,64}$/
  export function isStackName(s: string): boolean;    // /^[a-z0-9][a-z0-9_-]*$/
  export function isDockerAction(s: string): s is DockerAction;
  /** Docker refuses to remove these without force, and Stop applies to them. */
  export function isLive(state: string): boolean;     // running | restarting | paused
  // api.ts
  export const RemoveBody = z.object({ volumes: z.boolean().optional() });
  ```

- [ ] **Step 1: Write the failing tests** — `isDockerId`: `"6500db1228e6"` and a 64-hex true; `"6500DB1228E6"`,
  `"6500db1228e"` (11), 65 chars, `"../x"` false. `isStackName`: `"weflo-ric-431-absence-checks"`, `"cerca_partner"`
  true; `""`, `"-x"`, `"Weflo"`, `"a/b"`, `"a b"` false. `isLive`: running/restarting/paused true; exited/created/dead
  false. `isDockerAction("remove")` true, `"kill"` false. `RemoveBody.parse({})` → `{}`; `{volumes:"yes"}` throws.
- [ ] **Step 2:** `pnpm --filter @mojito/shared test -- docker` → FAIL (module missing).
- [ ] **Step 3:** Implement as above.
- [ ] **Step 4:** Same command → PASS; `pnpm --filter @mojito/shared typecheck` clean.
- [ ] **Step 5:** Commit `feat(shared): Docker panel types (RIC-637)`.

### Task 2: Server Docker client and service

**Files:**
- Create: `apps/server/src/docker/client.ts`, `apps/server/src/docker/containers.ts`, `apps/server/src/docker/service.ts`
- Test: `apps/server/test/docker/client.test.ts`, `containers.test.ts`, `service.test.ts`

**Interfaces:**
- Consumes: Task 1 types, `isLive`.
- Produces:
  ```ts
  // client.ts
  export type DockerResponse = { status: number; body: unknown };
  export type DockerApi = (method: string, path: string, opts?: { timeoutMs?: number }) => Promise<DockerResponse>;
  export class DockerUnavailableError extends Error {}           // message = the reason shown
  export function dockerSocketPath(env: Record<string, string | undefined>, home: string, exists: (p: string) => boolean): string;
  export function socketDockerApi(socketPath: () => string): DockerApi; // node:http request; JSON body parsed, empty → undefined; timeout → Error("Docker did not answer within N s")
  // containers.ts
  export function toContainer(raw: unknown, home: string): DockerContainer | null;
  // service.ts
  export class DockerError extends Error { constructor(readonly status: 400 | 404 | 409 | 502, message: string) }
  export type DockerTarget = { kind: "container"; id: string } | { kind: "stack"; name: string };
  export interface DockerService {
    list(): Promise<DockerAnswer>;
    act(target: DockerTarget, action: DockerAction, opts: { volumes: boolean }): Promise<DockerActionResult>;
  }
  export function dockerService(api: DockerApi, home: string): DockerService;
  ```

`toContainer` reads `Id, Names[0]` (leading `/` dropped), `Image, State, Status, Created`,
`Labels["com.docker.compose.project"]`, workdir = `Labels["com.docker.compose.project.working_dir"] ??
Labels["com.supabase.cli.workdir"]` with `home` or `home + "/"` prefix shown as `~`/`~/`; `Ports` with a
`PublicPort` only, deduped on public/private/type, sorted by public; `Mounts` with `Type === "volume"` → `Name`,
unique. Anything malformed (no `Id`/`Names`) → null (dropped by `list`).

`act` semantics (all lists via `GET /containers/json?all=1`, 5 s; actions 30 s):
- container: find by `id.startsWith(target.id)`; none → 404 `container not found: <id>`.
- start/stop: `POST /containers/<fullId>/<action>`; 204 and **304** succeed; Docker 404 → 404; else 502 with Docker's `message`.
- stack: containers whose `stack === name`; none → 404 `stack not found: <name>`. start = the non-live ones,
  stop = the live ones, in parallel (`Promise.allSettled`); failures → 502 `could not <action> <names>: <first message>`.
- remove (both): any live target → 409 `stop <name> before deleting it` (stack: `stop <stack> before deleting it`);
  `DELETE /containers/<fullId>` each (no query); stack only: then `GET /networks?filters=` `{"label":["com.docker.compose.project=<name>"]}`
  and `DELETE /networks/<Id>` each, failures ignored.
- volumes (remove with `volumes: true`): the union of the removed containers' `volumes`; re-list; one still mounted by
  any listed container → kept; else `DELETE /volumes/<encoded name>`: 204/404 done, 409 kept, other → 502
  `could not delete volume <name>: <message>` (containers stay removed). Result `{ ok: true, keptVolumes }`
  (sorted; omitted when volumes were not asked).
- `list`: `DockerUnavailableError` → `{ available: false, reason }`; non-200 → `DockerError(502, message)`.
- `act`: `DockerUnavailableError` → `DockerError(502, reason)`.

- [ ] **Step 1: Write the failing tests.**
  - `client.test.ts`: `dockerSocketPath({DOCKER_HOST:"unix:///x/d.sock"}, …)` → `/x/d.sock`; `tcp://` ignored; first existing
    of the two defaults; none → `/var/run/docker.sock`. `socketDockerApi` against a `node:http` server listening on a socket
    in `mkdtemp` (use `os.tmpdir()`; keep the path short — unix socket paths cap at ~104 bytes on macOS): GET returns
    parsed JSON + status; 204 → `body` undefined; a missing socket rejects with `DockerUnavailableError("Docker is not running")`;
    a server that never answers with `timeoutMs: 50` rejects with `Docker did not answer within 0.05 s` (format the number as is).
  - `containers.test.ts`: the Supabase db fixture from the spec probe (`Names:["/supabase_db_weflo"]`, two ports 54332→5432 IPv4+IPv6,
    labels incl. `com.supabase.cli.workdir: "/home/me/code/weflo"`, Mounts `[{Type:"volume",Name:"supabase_db_weflo"},{Type:"bind",Source:"/x"}]`)
    → `name "supabase_db_weflo"`, `stack "weflo"`, `workdir "~/code/weflo"`, `ports [{public:54332,private:5432,type:"tcp"}]`,
    `volumes ["supabase_db_weflo"]`. Unpublished port dropped; `home` alone → `~`; `/home/meX` not shortened; `{}` → null.
  - `service.test.ts` with a fake `DockerApi` (a `vi.fn` routing on `method path`, recording calls):
    "treats 304 as done"; "404s an unknown container"; "refuses to remove a live container" (409, no DELETE call);
    "starts only the stopped containers of a stack"; "stops only the live ones"; "names the containers that failed" (502);
    "removes a stack's containers and its networks"; "ignores a network that cannot be removed";
    "removes volumes only when asked"; "keeps a volume another container mounts" (`keptVolumes`); "treats a 409 on a
    volume as kept"; "reports a volume that fails otherwise" (502, containers removed); "list maps unavailable to
    available:false"; "act maps unavailable to a 502".
- [ ] **Step 2:** `pnpm --filter @mojito/server test -- docker` → FAIL.
- [ ] **Step 3:** Implement the three modules per the Interfaces and semantics above.
- [ ] **Step 4:** Same command → PASS; `pnpm --filter @mojito/server typecheck` clean.
- [ ] **Step 5:** Commit `feat(server): talk to Docker over its socket (RIC-637)`.

### Task 3: Routes, relay, wiring

**Files:**
- Create: `apps/server/src/http/routes/docker.ts`
- Modify: `apps/server/src/http/app.ts` (`AppDeps.docker?: DockerService`; route it), `apps/server/src/main.ts` (nothing
  needed if the default is built in the route from `deps.cfg.home` + `process.env`), `apps/server/src/peers/relay.ts`
  (`ALLOWED` + doc comment), `CLAUDE.md` (Server: a **Docker** bullet; the relay table sentence)
- Test: `apps/server/test/http/docker.test.ts`, `apps/server/test/peers/relay.test.ts`

**Interfaces:**
- Consumes: `DockerService`, `DockerError`, `dockerService`, `socketDockerApi`, `dockerSocketPath`; `RemoveBody`, `isDockerId`,
  `isStackName`, `isDockerAction`.
- Produces: `GET /api/docker` → `DockerAnswer`; `POST /api/docker/containers/:id/:action`, `POST /api/docker/stacks/:stack/:action`
  → `DockerActionResult` | `{error}`. Default service: `dockerService(socketDockerApi(() => dockerSocketPath(process.env, cfg.home, existsSync)), cfg.home)`.

Route rules: unknown `:action` → 404 `{error:"not found"}`; bad id → 400 `invalid container id`; bad stack → 400
`invalid stack name`; `remove` reads the body only when one is sent (empty body or none = `{volumes:false}`; invalid
JSON or shape → 400 via `parseBody`), `start`/`stop` ignore any body. `DockerError` → its status + `{error}`; anything
else → 500 `{error}`. Relay entries: `GET ["docker"]`, `POST ["docker","containers",":id",":action"]`,
`POST ["docker","stacks",":stack",":action"]`.

- [ ] **Step 1: Write the failing tests** (`setup({ docker: fake })`, fake = `{ list: vi.fn(), act: vi.fn() }`):
  list passes through, incl. `available:false` as 200; `POST …/containers/6500db1228e6/stop` calls
  `act({kind:"container",id:"6500db1228e6"},"stop",{volumes:false})`; `…/stacks/weflo/remove` with `{"volumes":true}` →
  `{volumes:true}`; bodyless remove → `{volumes:false}`; `…/containers/6500DB1228E6/stop`, `…/containers/abc/stop` → 400,
  `act` not called; `…/stacks/Weflo/stop` → 400; `…/containers/6500db1228e6/kill` → 404; `DockerError(409,"stop x before deleting it")`
  → 409 same body; needs the token. Relay: the three patterns match (`matchRelay("POST",["docker","stacks","weflo","remove"])`
  → `/api/docker/stacks/weflo/remove`); `matchRelay("DELETE",["docker","containers","abc"])` → null.
- [ ] **Step 2:** `pnpm --filter @mojito/server test -- docker relay` → FAIL.
- [ ] **Step 3:** Implement the route, wire it in `createApp`, extend `ALLOWED` with a comment saying this is the first
  destructive entry and why (cleaning up a peer's containers from any client).
- [ ] **Step 4:** `pnpm --filter @mojito/server test && pnpm --filter @mojito/server typecheck` → PASS. Then a live probe
  (read-only): `pnpm dev`, `curl -s -H "x-mojito-token: $TOKEN" localhost:3700/api/docker | head -c 400` shows the Mac's containers.
- [ ] **Step 5:** Update `CLAUDE.md` (Server bullet: socket discovery, routes, volumes rule, unavailable = 200; relay table now
  includes Docker). Commit `feat(server): Docker routes, relayed to peers (RIC-637)`.

### Task 4: Web logic

**Files:**
- Create: `apps/web/src/lib/docker.ts`
- Modify: `apps/web/src/lib/queryKeys.ts` (`dockerKeys`)
- Test: `apps/web/test/lib/docker.test.ts`

**Interfaces:**
- Consumes: Task 1 types, `isLive`; `hostApi`, `ApiError`.
- Produces:
  ```ts
  export interface DockerStack { name: string; containers: DockerContainer[]; live: number; stopped: number; workdir: string | null }
  export function groupContainers(cs: DockerContainer[]): { stacks: DockerStack[]; loose: DockerContainer[] };
  export function containerActions(c: DockerContainer): DockerAction[];  // live → ["stop"]; else ["start","remove"]
  export function stackActions(s: DockerStack): DockerAction[];          // order stop, start, remove
  export function shortName(name: string, stack: string | null): string;
  export function portLabel(p: DockerPort): string;                      // "54332→5432", "/udp" appended when not tcp
  export function volumePlan(targets: DockerContainer[], all: DockerContainer[]): { name: string; kept: boolean }[];
  export function countLabel(n: number): string;                         // "1 container" / "5 containers"
  export function dockerActionPath(host: string | null, target: DockerTarget, action: DockerAction): string;
  export function dockerError(err: unknown, host: string | null): string;
  export type DockerTarget = { kind: "container"; id: string } | { kind: "stack"; name: string };
  // queryKeys.ts — outside qk, like gitKeys
  export const dockerKeys = { list: (host: string | null) => ["docker", host ?? ""] as const };
  ```

Ordering: stacks with `live > 0` first, then `localeCompare(b, "en")`; containers live first, then by name; `loose` sorted
the same. `workdir` = the first container's that has one. `shortName` drops the stack as a prefix followed by `-`/`_`, or as a
suffix preceded by `-`/`_`; an empty result keeps the name. `volumePlan`: union of targets' volumes, sorted, unique; `kept`
when a container not in `targets` (by id) mounts it. `dockerError`: a peer's `ApiError` 404 with message `"not found"` →
`"<host> runs an older Mojito, update it to manage Docker there"`; otherwise the error's message.

- [ ] **Step 1: Write the failing tests**, with the spec's sketch as data: `weflo-ric-431-absence-checks` (8 live) and
  `weflo` (10 live, 2 stopped) before `cerca-partner` (5 stopped), `greenmail` in `loose`; `stackActions` of `cerca-partner`
  → `["start","remove"]`, of `weflo` → `["stop","start"]`; `shortName("cerca-partner-app-1","cerca-partner")` → `"app-1"`,
  `shortName("supabase_db_weflo","weflo")` → `"supabase_db"`, `shortName("weflo","weflo")` → `"weflo"`, `shortName("greenmail",null)`
  → `"greenmail"`; `portLabel({public:53,private:53,type:"udp"})` → `"53→53/udp"`; `volumePlan` keeps a volume a non-target
  mounts; `dockerActionPath("mac",{kind:"stack",name:"weflo"},"stop")` → `/api/peers/mac/docker/stacks/weflo/stop`;
  `dockerError` older-peer and plain cases; `countLabel(1)`, `countLabel(5)`.
- [ ] **Step 2:** `pnpm --filter @mojito/web test -- docker` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Same → PASS; `pnpm --filter @mojito/web typecheck` clean.
- [ ] **Step 5:** Commit `feat(web): Docker panel logic (RIC-637)`.

### Task 5: Web page and entry points

**Files:**
- Create: `apps/web/src/hooks/useDocker.ts`, `apps/web/src/components/docker/DockerPage.tsx`, `DockerHostBand.tsx`,
  `StackRow.tsx`, `ContainerRow.tsx`, `DeleteDockerDialog.tsx` (all under `components/docker/`)
- Modify: `apps/web/src/routes.tsx` (lazy `/docker`), `apps/web/src/components/sidebar/SessionSidebar.tsx` (header icon),
  `apps/web/src/components/board/Toolbar.tsx` (icon, `hidden sm:inline-flex`), `CLAUDE.md` (Web: a **Docker page** bullet)

**Interfaces:**
- Consumes: Task 4 everything; `usePeers`, `hostApi`, `apiFetch`, `apiJson`, `SHEET_CONTENT_CLASS`, `Sheet`, `Checkbox`, `toast`.
- Produces:
  ```ts
  export function useDockerList(host: string | null, enabled: boolean): UseQueryResult<DockerAnswer>;
    // dockerKeys.list(host), refetchInterval 5000, refetchIntervalInBackground false, retry false
  export function useDockerAction(host: string | null): UseMutationResult<DockerActionResult, Error,
    { target: DockerTarget; action: DockerAction; volumes?: boolean; label: string }>;
    // apiJson(dockerActionPath(...), "POST", action === "remove" ? { volumes: !!volumes } : undefined)
    // onSuccess: remove → toast.success(`Deleted <label>`), plus `; kept <names> (in use)` when keptVolumes non-empty
    // onError: toast.error(`<label>: ${dockerError(e, host)}`); onSettled: invalidate dockerKeys.list(host)
  ```

Page layout per the spec: header (`SidebarToggle`, `<h1>Docker</h1>`, Reload invalidating `["docker"]`), `main` with
`ml-[var(--dock-width)]` and the safe-area paddings as `DocsPage`'s `HostGate`. With peers: a band per host (this one first,
`answer.self`), styled like the sidebar's `HostSection` band (sticky, uppercase, `· offline` dimmed, no query when offline);
without peers: no band. Band body: loading spinner; error → `dockerError`; `available:false` → muted reason; no containers →
"No containers"; else `StackRow`s then a "No stack" heading with `ContainerRow`s. `StackRow` is a `Collapsible` (closed by default)
whose header shows name, `"<live> running · <stopped> stopped"` (zero parts omitted) and `stackActions`; open, it shows the
`workdir` line (mono, muted) then its `ContainerRow`s (`shortName`, image, status, port chips, `containerActions`). Action
buttons: icon-only below `sm` with `aria-label`s ("Stop weflo"), icon + text from `sm`; disabled with a spinner while that
target's mutation is pending. Delete opens `DeleteDockerDialog` (a `Sheet side="bottom"` with `SHEET_CONTENT_CLASS`):
title `Delete <label>?`, `countLabel(n)`, and when `volumePlan` is non-empty an unticked `Checkbox` "Also delete volumes"
over the volume names in mono, each kept one suffixed "· in use, kept"; Cancel / Delete (destructive). Entry icons: lucide
`Container`, `aria-label="Docker"`, a `<Link to="/docker">`.

- [ ] **Step 1:** Implement the hook, components and entries.
- [ ] **Step 2:** `pnpm test && pnpm typecheck` → all PASS (incl. `safeArea.test.ts`: the page pays `--dock-width` and insets).
- [ ] **Step 3: See it work.** `pnpm dev`; open `http://localhost:5173/docker` in Chrome. Check: the Mac's stacks group as in
  the spec sketch; at 375 px width no horizontal scroll and the sidebar's Docker icon reaches the page. With a throwaway
  container only — `docker volume create mj-test-vol && docker run -d --name mj-test-docker -v mj-test-vol:/data alpine sleep 600`
  — tap Stop, then Delete with "Also delete volumes" ticked; `docker ps -a --filter name=mj-test-docker` and
  `docker volume ls --filter name=mj-test-vol` are empty. Never act on any other container.
- [ ] **Step 4:** Update `CLAUDE.md` (Web bullet: entries, polling, `dockerKeys` outside `qk`, delete dialog and volumes).
  Commit `feat(web): Docker page for every host (RIC-637)`.
