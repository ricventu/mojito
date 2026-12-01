# Docker panel (RIC-637)

## Intent

Claude sessions start Docker containers and leave them running. On the Mac on 2026-12-01 there
were two Supabase stacks of 11–12 containers each: `weflo`, and `weflo-ric-431-absence-checks`,
started from a ticket's worktree. There were also stacks stopped for weeks (`cerca-partner`,
`viessman-partner`, `vitoadvisor`) and a lone `greenmail`. They hold memory and ports. Today the
only way to see or clean them up is a shell on that machine.

The goal is a page, on every instance and for every peer, that lists each machine's containers
grouped by stack, shows what matters about each (state, published ports), and offers Start,
Stop and Delete on a container and on a whole stack. (The why is the designer's reading of the
situation; the human confirmed "every peer" and "both" container and stack actions.)

## Goals

- See every instance's containers on one page, this instance first, then each peer, as in the
  sidebar.
- Group containers by stack (the Compose project label). A stack collapses to one row with its
  counts and its actions.
- Each container shows its name, image, state and status ("Up 22 minutes (healthy)",
  "Exited (255) 10 days ago"), and its **published** ports (`54332→5432`).
- Start, Stop and Delete on a container and on a stack, phone-first.

## Non-goals

- Logs, exec/shell, inspect, restart, pause, creating or running a container.
- Images, pruning, and a volumes page. Volumes appear only in a Delete's confirmation (below).
- Links that open a published port (on the Mac most bind to localhost, which the phone cannot
  reach).
- Mapping a stack to a Mojito project or ticket.
- Live push updates (Docker's event stream). The page polls instead.
- Settings: the Docker socket is found, not configured.

## Anti-goals

- Losing data by accident. A Supabase stack's database lives in a volume, so volumes go only
  when the human ticks it in the Delete confirmation, which names them; it is unticked by default.
  A volume another container still uses is never removed. A running container is never deleted
  (no force).
- A one-tap Delete. It is the first destructive control Mojito offers, so it asks first.
- A daemon that is off showing up as an error. On the Mac, Docker is often not running: that is
  a normal state shown quietly in that host's band.

## Approaches

The human picked **A**.

- **A. Docker Engine API over the unix socket — picked.** The server makes plain HTTP requests to
  the daemon's socket (`node:http` with `socketPath`, no dependency). Ports, state and labels arrive
  as structured JSON. A stack is "every container carrying this `com.docker.compose.project` label".
  That matters because the Supabase stacks come from the Supabase CLI, not `docker compose`: they
  carry the label but have no compose file to run `docker compose stop` against.
- B. The `docker` CLI (`docker ps --format json`, execFile, as git is run). Familiar, but it
  flattens ports and labels into comma-joined strings that must be parsed back. It also needs the
  CLI on the service's PATH, which launchd does not give a job.
- C. `dockerode`. A dependency that adds little over A.

Freshness: the page polls every 5 s while it is open and visible, rather than holding a Docker
event stream open on every instance for a page opened now and then.

Peers: each host's list and actions go through the existing peer relay, as the git graph and
docs do. The relay's allowlist gains the Docker routes, including Delete: the first destructive
entry on it, a deliberate change.

## Design

### Server — `apps/server/src/docker/`

**Socket** (`client.ts`): `DOCKER_HOST` when it is a `unix://` URL, else `/var/run/docker.sock`,
else `~/.docker/run/docker.sock` (Docker Desktop on macOS when the default-socket symlink is
off). Requests are unversioned paths (the daemon answers with its own API version). On
2026-12-01 the Mac ran 29.8.0 (API 1.56). On the box the service user is in the `docker` group.
A missing socket, `ECONNREFUSED` or `ENOENT` means **unavailable**, not an error. `EACCES` is
unavailable with its own reason ("no permission on the Docker socket"). Timeouts: 5 s for the
list, 30 s for an action.

**List** — `GET /api/docker` → `DockerAnswer`:

```ts
type DockerAnswer =
  | { available: false; reason: string }       // daemon off, no socket, no permission
  | { available: true; containers: DockerContainer[] };

type DockerContainer = {
  id: string;            // full 64-hex id
  name: string;          // Names[0] without the leading "/"
  image: string;
  state: string;         // Docker's State: running, exited, created, paused, restarting, dead…
  status: string;        // Docker's Status text, shown as is
  created: number;       // unix seconds
  stack: string | null;  // label com.docker.compose.project
  workdir: string | null;// label com.docker.compose.project.working_dir, else com.supabase.cli.workdir; a HOME prefix sent as "~"
  ports: { public: number; private: number; type: string }[]; // published only, deduped across IPv4/IPv6
  volumes: string[];     // names of its Mounts of Type "volume" (named or anonymous); never binds
};
```

It reads `GET /containers/json?all=1`. Unavailable is a **200** with `available: false`, so the
client shows it in the band and never as a failure toast. Any other daemon failure is a 502
`{error}`.

**Actions** — every one answers `{ ok: true }` or `{ error }`. Docker's 304 ("already
started/stopped") counts as success:

| Route | Effect |
|---|---|
| `POST /api/docker/containers/:id/start` | `POST /containers/:id/start` |
| `POST /api/docker/containers/:id/stop` | `POST /containers/:id/stop` (Docker's default grace) |
| `POST /api/docker/containers/:id/remove` | `DELETE /containers/:id` (no `force`); a running container is a 409 `{error}`; then its volumes, if asked |
| `POST /api/docker/stacks/:stack/start` | start every stopped container of the stack, in parallel |
| `POST /api/docker/stacks/:stack/stop` | stop every running container of the stack, in parallel |
| `POST /api/docker/stacks/:stack/remove` | 409 if any is running; else remove each container, then (best effort) each network labelled with the stack that is now unused; then its volumes, if asked |

- `:id` must be 12–64 lowercase hex (`isDockerId`), checked before any call; Docker resolves a
  short id. `:stack` must match the Compose project name rule `^[a-z0-9][a-z0-9_-]*$`
  (`isStackName`). A shape failure is a 400; an unknown id or a stack with no containers is a 404.
- A stack action that partly fails answers 502 `{error}` naming the containers that failed (the
  others stay done); the client refetches either way.
- A stack Start does what Docker Desktop's group Start does: it starts each container and
  returns, with no dependency order and no wait for health. *(Designer's call.)* The Supabase
  stacks set `restart: unless-stopped` on every service but edge-runtime, so a service that exits
  before the db is ready is restarted by Docker. A stack that still comes back partly exited is
  shown that way by the next poll, and Start is offered again.
- **Volumes on remove.** Both removes take an optional JSON body `RemoveBody { volumes: boolean }`
  (absent or empty = `false`, so a bodyless call keeps nothing but the containers). With
  `volumes: true`, once the containers are gone the server removes each volume they mounted (the
  union of `volumes` over the removed containers) with `DELETE /volumes/:name`, but skips one that
  any other container still mounts, running or not. It reads a fresh `containers/json?all=1` for
  that check; Docker's own 409 on an in-use volume counts as a skip too. The answer becomes
  `{ ok: true, keptVolumes: string[] }`, naming the volumes left because they are in use. A volume
  that fails for any other reason makes it a 502 naming it; the containers stay removed. Labels
  are not used to find volumes, because `cerca-partner_mongodata` carries none: mounts are what
  belongs to a container. Binds (host folders) are never touched.
- Remove is a POST, not a DELETE. The relay has never carried DELETE, and a uniform `…/:verb`
  keeps the allowlist to plain entries.
- Nothing is stored, and no `MojitoEvent` is emitted. Each acting client refetches its list, and
  other clients see the change within one poll.

**Relay** (`peers/relay.ts` `ALLOWED`): `GET docker`, plus `POST` for
`docker/containers/:id/{start,stop,remove}` and `docker/stacks/:stack/{start,stop,remove}`. The
doc comment says this is the first destructive entry, and why: the panel exists to clean up a
peer's containers from any client.

**Shared** (`packages/shared`): `DockerAnswer`, `DockerContainer`, `DockerPort`, `isDockerId`,
`isStackName`, `DOCKER_ACTIONS = ["start", "stop", "remove"]`, and the zod `RemoveBody`.

### Web — `/docker`

**Entry** *(designer's call)*: a `Container` icon (`aria-label="Docker"`) in the session
sidebar's header, beside its New ticket +. That reaches the page from every page at every width,
the phone included. The board's toolbar also gets one beside Settings, from `sm` up only: at
320 px that row already squeezes the host name.
The page is lazy-loaded like the others and sits in `AppShell` with `[var(--dock-width)]`.

**Layout:** a header (`SidebarToggle`, "Docker", Reload), then one band per host, reusing the
sidebar's `HostSection` look: uppercase name, sticky, this instance first. Without peers there is
one band with no host heading. Per band:

- Peer offline: the band alone, dimmed, "· offline" (as the sidebar), no fetch.
- `available: false`: one muted line with the reason ("Docker is not running").
- Peer on an older Mojito (the relay's catch-all 404): "runs an older Mojito".
- Otherwise the stacks, then a "No stack" group for unlabelled containers (per-container actions
  only).

```
MAC
  ▸ weflo-ric-431-absence-checks   8 running                 [■ Stop]
  ▸ weflo                          10 running · 2 stopped    [■ Stop] [▶ Start]
  ▸ cerca-partner                  5 stopped · 10 days       [▶ Start] [🗑 Delete]
    No stack
      greenmail   exited · 2 months   3025→3025 3110→3110 3143→3143   [▶] [🗑]
AI-TONIC
  No containers
```

Expanded, a stack first shows its `workdir` (one muted mono line, `~/…`; the first container's
that has one). That folder is what tells whether a ticket's stack is safe to delete.
*(Designer's call; the relay already carries a peer's paths to the browser.)* Then it lists its
containers: name (the stack prefix dimmed or dropped when the name
starts with it), image, `status`, and published ports as small mono chips. Actions sit on the
right; on a phone they are icon buttons with `aria-label`s.

**Which actions show:**

- A container: Stop when running; Start when not; Delete when not running.
- A stack: Stop when any is running; Start when any is stopped; Delete when none is running.

**Delete** opens a confirmation (a small dialog: bottom sheet below `sm`, centred from `sm`, as
the board's modals): "Delete cerca-partner?" with what goes ("5 containers"). When the containers
mount volumes, it adds an unticked checkbox, "Also delete volumes", listing their names in mono.
It says beside any volume another container still mounts that it will be kept (the client knows
this from the same list). Buttons: Cancel and Delete (destructive). With no volumes it is the same
dialog without the checkbox: one pattern for every Delete. *(Designer's call: one dialog rather
than two taps, since the question about volumes needs room.)* After a delete with volumes, a
non-empty `keptVolumes` is named in the success toast. A pending action disables that row's
buttons and shows a spinner.
Success refetches the host's list. A failure is an error toast with the server's `{error}`, then
a refetch.

**Order:** stacks with something running first, then by name (`localeCompare(b, "en")`).
Containers within a stack: running first, then by name. Stacks start collapsed; expanded state is
local to the page (not in the url).

**Data:** `hooks/useDocker.ts` fetches one query per host, `hostApi(host, "/api/docker")`, with
`refetchInterval: 5000` and no background refetch. Keys live outside `qk`
(`dockerKeys.list(host)`), as `gitKeys` do: the reconnect sweep would only add a redundant read.
Pure logic in `lib/docker.ts`, unit-tested in node: grouping, ordering, counts, which actions to
show, the name prefix and the port label.

## Left to the builder

Exact copy and icons, module layout on the server, whether the stack row's counts show the
oldest exit time, mocking the socket in tests (e.g. a `node:http` server on a temp unix socket),
and the CLAUDE.md entries for the new route, relay rows and page.
