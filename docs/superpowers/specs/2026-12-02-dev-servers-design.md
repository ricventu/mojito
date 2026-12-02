# Dev servers on the Docker page

Follow-up to RIC-637 (`2026-12-01-docker-panel-design.md`).

## Why

Sessions start dev servers (`php artisan serve`, `vite`, `next dev`…) and often leave them
running after the session is gone: on 2026-12-02 the Mac had a Laravel server on :8010, eight
`php -S` workers whose parent was already `launchd`, started 17 hours earlier from a Factorybook
worktree. The Docker page should show these next to the containers and let the human stop them,
on every host.

## Decided with the human

- Shown: every **php** or **node** process listening on a TCP port, on every host (peers too).
- Actions: **Stop** and **Open**. No Start (Mojito cannot know how to start one again), no Delete.

## Approaches

1. **`lsof` on macOS, `ss` + `/proc` on Linux, `ps` on both** (chosen after review). One `lsof`
   on both was the first pick, but on Linux lsof skips a process whose name holds a `)` — `next
   dev`'s server renames itself `next-server (v15…)` — and the renamed name hides the runtime; `ss`
   lists it and `/proc/<pid>/exe` still says `node`. On macOS lsof's `c` is the kernel's executable
   name, which a rename does not touch. The runtime always comes from the executable.
2. `lsof` + `ps` on both, runtime from the command line: misses `next dev` on both platforms.
3. Only sessions' own processes (tmux pane trees): misses exactly the orphans this is for.

## Design

- **What is a server**: the listening php/node processes grouped by **process group and top
  command** (the top = the highest php/node ancestor in the group). The eight `php -S` workers —
  orphans, each its own top, one command — are one server; a php and a node that one shell started
  without job control (same group, different commands) are two. Identified by its oldest top's pid. Runtime = the basename of `argv[0]`, `node`/`php` optionally
  followed by a version (`php8.4`); anything else (`php-fpm`) is not a dev server. Mojito's own
  process group is never listed (its `pnpm dev` group holds its Vite too).
- **Row**: runtime, command (the group's topmost php/node process, executable shown by basename,
  a HOME prefix as `~`), working directory (`lsof -d cwd`, `~`), ports (address and port, sorted,
  deduped), running since (oldest `etime`).
- **Stop** (`POST /api/devservers/:pid/stop`): re-scan; a pid that no longer tops a listed server
  is a 404 (never signal a reused pid). The signalled set is each listener plus its php/node ancestors in
  the same group — a chain that stops at any other executable, so the group of a shell or of a
  claude that started the server is never signalled as a whole. SIGTERM, up to 5 s for all to go,
  then SIGKILL the survivors; answer `{ok: true, forced}`. Under the relay's 30 s.
- **Open**: a link `http://<host>:<port>`, host = the browser's hostname for this instance, the
  peer URL's hostname for a peer. A loopback-only listener (`127.0.0.1`, `::1`) gets an Open only
  for this instance and only when the browser itself is on loopback.
- **Unavailable** (`lsof` missing or failing): a 200 `{available: false, reason}`, as Docker.
- **Relay**: `GET devservers` and `POST devservers/:pid/stop` on the allowlist.
- **Web**: under each host band, the containers, then a "Dev servers" group. Page title becomes
  "Services" (the route stays `/docker`). One query per host, 5 s poll, no retry, like Docker; an
  older peer's 404 reads "runs an older Mojito" in that group only. Stop takes two taps (a stopped
  server cannot be started from here), the second within 4 s, as the board's "Remove all".

## Left to the builder

Parsing details, copy, component split.
