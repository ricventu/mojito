# Peers' sessions on the board — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The board's loose session rows include every online peer's live sessions, each naming its host.

**Architecture:** `groupBoard` takes the peers' snapshots and merges their live sessions into the loose rows as `BoardSession` (a `SessionMeta` with an optional `host`, absent = this instance). Everything downstream (`filterBoard`, `deskLoose`, `splitLoose`, `byProject`) carries the type through. `LooseSessionRow` opens a peer row through `sessionHref` and puts the host on its pill.

**Tech Stack:** React 19, TanStack Query, vitest (node, no jsdom).

**Spec:** `docs/superpowers/specs/2026-12-12-board-peer-sessions-design.md`

## Global Constraints

- English copy; this instance is named `here` (`HERE` from `lib/peers.ts`), a peer by its `name`.
- Without peers nothing changes on screen: no host on any pill.
- Only online peers' sessions; a peer snapshot never holds an ended one.
- Rows never group or reorder by host: newest `createdAt` first across hosts.
- Pure logic in `src/lib`, tested in `test/lib`; components are glue.

## Review Focus

- The same id on two hosts (`mj-factorybook-git` here and on mac): both rows render, React keys differ (`looseKey`).
- A peer ticket session whose ticket has a card here: on the card only, never also a loose row.
- A peer session in a project this instance does not map: in General, its row naming the project on the phone list too.
- An offline peer still listed with sessions (stale cache): none of its sessions appear.
- A search for the host name (`mac`) finds that peer's rows.

---

### Task 1: Peers' sessions in the board model

**Files:**
- Modify: `apps/web/src/lib/board.ts` (`BoardSection`, `groupBoard`, `filterBoard`, `deskLoose`, `byProject`, `splitLoose`; new `BoardSession`, `looseKey`)
- Test: `apps/web/test/lib/board.test.ts`

**Interfaces:**
- Produces:
  - `export type BoardSession = SessionMeta & { host?: string }` — `host` is the peer's name, absent for this instance.
  - `BoardSection.loose: BoardSession[]`
  - `groupBoard(projects: ProjectRow[], tickets: TicketSummary[], sessions: SessionMeta[], peers: PeerSnapshot[] = []): BoardSection[]`
  - `looseKey(s: BoardSession): string` → `` `${s.host ?? ""}/${s.id}` ``
  - `deskLoose(sections): { live: BoardSession[]; ended: BoardSession[] }`
  - `byProject<T extends SessionMeta>(sessions: T[]): { project: string | null; sessions: T[] }[]` (make `SessionGroup` generic with default `SessionMeta`)
  - `splitLoose<T extends SessionMeta>(loose: T[]): { live: T[]; ended: T[] }`

- [ ] **Step 1: Write the failing tests** in `describe("groupBoard with peers")` (a `peer(name, sessions, online = true): PeerSnapshot` helper: `url: "http://"+name`, `projects: []`, `ticketTitles: {}`):

```ts
it("merges an online peer's sessions into the loose rows, newest first across hosts, tagged with the host", () => {
  const [section] = groupBoard([project("Alpha")], [], [session("mj-alpha-aaaaaa", { createdAt: 1 })],
    [peer("mac", [session("mj-alpha-bbbbbb", { createdAt: 5 })])]);
  expect(section.loose.map((s) => [s.host ?? null, s.id])).toEqual([["mac", "mj-alpha-bbbbbb"], [null, "mj-alpha-aaaaaa"]]);
});
it("keeps both rows when two hosts share an id, with distinct keys", () => {
  const [section] = groupBoard([project("Alpha")], [], [session("mj-alpha-git")], [peer("mac", [session("mj-alpha-git")])]);
  expect(section.loose.map(looseKey).sort()).toEqual(["/mj-alpha-git", "mac/mj-alpha-git"]);
});
it("leaves a peer's ticket session on its card while the ticket is on the board", () => {
  const s = session("mj-RIC-1", { kind: "ticket", ticket: "RIC-1", state: "running" });
  expect(groupBoard([project("Alpha")], [ticket("RIC-1", "Todo")], [], [peer("mac", [s])])[0].loose).toEqual([]);
});
it("puts a peer session of a project not mapped here in General", () => {
  const sections = groupBoard([project("Alpha")], [], [], [peer("mac", [session("mj-gamma-aaaaaa", { project: "Gamma" })])]);
  expect(sections.map((s) => [s.project, s.loose.map((l) => l.id)])).toEqual([["Alpha", []], [null, ["mj-gamma-aaaaaa"]]]);
});
it("ignores an offline peer's sessions", () => {
  expect(groupBoard([project("Alpha")], [], [], [peer("mac", [session("mj-alpha-aaaaaa")], false)])[0].loose).toEqual([]);
});
```

and in `describe("search over loose sessions")`:

```ts
it("matches a peer's row by its host name", () => {
  const remote = { ...session("mj-alpha-aaaaaa"), host: "mac" };
  expect(filterBoard(sections([remote, session("mj-alpha-bbbbbb")]), q("mac"), [])[0].loose).toEqual([remote]);
});
```

and in `describe("deskLoose")`: a peer row comes back from `deskLoose` with `host: "mac"` kept.

- [ ] **Step 2: Run** `pnpm --filter web exec vitest run test/lib/board.test.ts`. Expected: FAIL (`looseKey` is not exported, `groupBoard` ignores its 4th argument).

- [ ] **Step 3: Implement.** `groupBoard` adds `peers.filter((p) => p.online).flatMap((p) => p.sessions.map((s) => ({ ...s, host: p.name })))` to `sessions` before the existing loose filter and sort (the `carded` check then covers peers' ticket sessions). `filterBoard`'s `sessionMatches` adds `s.host ?? ""` to the searched fields. `deskLoose`, `byProject` and `splitLoose` become generic as in Interfaces, with no behaviour change. Update the doc comments on `BoardSection.loose`, `groupBoard` and `filterBoard` (`q` matches the host).

- [ ] **Step 4: Run** `pnpm --filter web exec vitest run test/lib/board.test.ts && pnpm typecheck`. Expected: PASS. Existing callers still compile (the 4th argument has a default).

- [ ] **Step 5: Commit** `feat(web): peers' live sessions in the board's loose rows`.

### Task 2: The rows on screen, and the docs

**Files:**
- Modify: `apps/web/src/components/board/Board.tsx`, `LooseSessionRow.tsx`, `ProjectSection.tsx`, `Desk.tsx`, `EndedSessions.tsx`
- Modify: `CLAUDE.md` (Web → Peers in the web; Board bullet)

**Interfaces:**
- Consumes: `BoardSession`, `looseKey`, the `groupBoard` 4th argument (Task 1); `sessionHref(host, id)` from `lib/host.ts`; `HERE` from `lib/peers.ts`; `usePeers()`.

- [ ] **Step 1: Board.tsx.** Pass `peers.data?.peers ?? []` as `groupBoard`'s 4th argument (and add it to the memo deps). `railRows` gets `liveSessions` instead of `sessionList`, so the rail's waiting dot counts peers.

- [ ] **Step 2: LooseSessionRow.tsx.** `session: BoardSession`. Its button navigates to `sessionHref(session.host ?? null, session.id)`, and so does Resume's `onDone`. It reads `usePeers()` as `BoardTicketCard` does. With peers, its `StateBadge` gets `host={session.host ?? HERE}`, otherwise `null`. A peer row is never ended, so the Resume/Remove branch stays as it is.

- [ ] **Step 3: Keys and the General row.** Every `LooseSessionRow` list (`ProjectSection`, `Desk`, `EndedSessions`) uses `key={looseKey(s)}`. `ProjectSection` passes `showProject` to a General section's row whose `session.project` is not null, so a peer session of an unmapped project names its project. Prop and list types become `BoardSession`.

- [ ] **Step 4: CLAUDE.md.** Under "Peers in the web", "The board stays local, but its waiting pill counts every host" becomes: the board's tickets stay local; its loose rows and the rail's waiting dot include online peers' live sessions (`groupBoard`'s `peers`, `BoardSession.host`, `looseKey`), and a row's pill names its host (`· mac`, `· here`) when there are peers. In the Board bullet, the loose rows include peers' live sessions. In "A peer's session in this client", "The board stays local: its toolbar `<h1>`…" becomes "The board is this instance's: its toolbar `<h1>`…".

- [ ] **Step 5: Verify** `pnpm test && pnpm typecheck`. Expected: all pass. Then, with `pnpm dev` and a peer configured if one is reachable, check that a peer's free session shows in its project with `· <peer>` and that tapping it opens `/session/<id>?host=<peer>`. If no peer is reachable, say that this step was not run.

- [ ] **Step 6: Commit** `feat(web): the board shows every node's sessions` (with the spec and the plan).
