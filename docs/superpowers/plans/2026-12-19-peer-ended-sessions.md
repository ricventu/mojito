# Ended Sessions of Every Node Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Home's "N ended sessions" lists every node's ended sessions, and any client can open, resume and remove a peer's.

**Architecture:** `PeerLink` keeps the ended rows it already reads in a separate `PeerSnapshot.ended`, sent on `peers.updated` only when it changed. Two POST routes join the peer relay (`resume`, and a new `remove`). The web carries each row's `host` through the list, the hooks and the terminal page.

**Tech Stack:** TypeScript, Hono, React 19, TanStack Query, vitest. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-19-peer-ended-sessions-design.md`

## Global Constraints

- `PeerSnapshot.sessions` still means live sessions only; no reader of it changes.
- `ended` is optional. Absent on `peers.updated` = unchanged; `GET /api/peers` always carries it.
- The relay carries no DELETE. Only an ended row can be removed (409 for a live one).
- Ids are unique per node only: every key and lookup uses host and id (`looseKey`).
- Undo stays 3 s (`UNDO_MS`); the group cap stays `TODO_CAP`.
- English everywhere; Tailwind utilities and the existing components only.
- No test or check may touch the live tmux sessions of this box.

## Review Focus

1. The same id ended on two nodes (`mj-mojito-git`): removing one leaves the other listed. (Task 3)
2. An ended peer session started again under its id: live only, never in both lists. (Tasks 1, 3)
3. A peer's live session updates often: an event without `ended` must not empty the list. (Task 3)
4. A removed peer row must not flash back before the peer's event arrives. (Task 3)
5. A peer on an older build: Remove says why, while a session already removed there does not read as "older". (Task 3)

---

### Task 1: The peer link keeps ended sessions

**Files:**
- Modify: `packages/shared/src/types.ts` (`PeerSnapshot`), `packages/shared/src/events.ts` (comment)
- Modify: `apps/server/src/peers/link.ts`
- Test: `apps/server/test/peers/link.test.ts`

**Interfaces:**
- Produces: `PeerSnapshot.ended?: SessionMeta[]`. `PeerLink.snapshot()` always sets it; the emitted `peers.updated` omits the key when it has not changed since the last emit.

- [ ] **Step 1: Write the failing tests** (in `describe("PeerLink")`)

```ts
it("keeps the ended sessions apart, and sends them only when they change", async () => {
  const s = setup();
  await connected(s);
  expect(s.link.snapshot().ended).toEqual([ended]);
  expect(s.updates[0].ended).toEqual([ended]);
  s.ws.deliver({ type: "session.updated", session: { ...running, lastEventAt: 2 } });
  expect(s.updates[1]).not.toHaveProperty("ended");
  expect(s.link.snapshot().ended).toEqual([ended]);
});

it("moves a session between live and ended, never in both", async () => {
  const s = setup();
  await connected(s);
  const over = { ...running, state: "ended" as const };
  s.ws.deliver({ type: "session.updated", session: over });
  expect(s.link.snapshot()).toMatchObject({ sessions: [], ended: [ended, over] });
  expect(s.updates.at(-1)?.ended).toEqual([ended, over]);
  s.ws.deliver({ type: "session.updated", session: running });
  expect(s.link.snapshot()).toMatchObject({ sessions: [running], ended: [ended] });
  expect(s.updates.at(-1)?.ended).toEqual([ended]);
});

it("drops a removed ended session, and all of them when the peer goes offline", async () => {
  const s = setup();
  await connected(s);
  s.ws.deliver({ type: "session.removed", id: ended.id });
  expect(s.updates.at(-1)?.ended).toEqual([]);
  s.ws.deliver({ type: "session.updated", session: ended });
  s.ws.drop();
  expect(s.updates.at(-1)).toEqual(offline);
});
```

- [ ] **Step 2:** In the same file add `ended: []` to the `offline` constant and `ended: [ended]` to the "on open reads…" expectation. In "session events patch…" and "tickets.changed…", compare the last update with `const { ended: _, ...rest } = s.link.snapshot()` → `toEqual(rest)`.
- [ ] **Step 3:** Run `pnpm --filter @mojito/server exec vitest run test/peers/link.test.ts`. Expected: the new tests FAIL (`ended` undefined).
- [ ] **Step 4: Implement.** In `PeerLink`, `private ended: SessionMeta[] = []` is replaced, never mutated, and only when its content changes; `private endedSent: SessionMeta[] | null = null` is the array last emitted. `emit()` omits `ended` when `this.ended === this.endedSent`. `load()` splits the one `/api/sessions` answer; `closed()` sets `[]`; `session.updated` and `session.removed` update both lists. Document `ended` on the type and the event ("absent: unchanged").
- [ ] **Step 5:** Run the same command, then `pnpm --filter @mojito/server exec vitest run test/http/peers.test.ts`. Expected: PASS.
- [ ] **Step 6: Commit** `feat: a peer's snapshot carries its ended sessions`

### Task 2: Resume and Remove through the relay

**Files:**
- Modify: `apps/server/src/http/routes/sessions.ts`, `apps/server/src/peers/relay.ts`
- Test: `apps/server/test/http/sessions.test.ts`, `apps/server/test/peers/relay.test.ts`

**Interfaces:**
- Produces: `POST /api/sessions/:id/remove` → `{ok: true}`, or 404/409 `{error}` exactly as the DELETE. Relayed: `POST sessions/:id/resume`, `POST sessions/:id/remove`.

- [ ] **Step 1: Write the failing tests**

```ts
// sessions.test.ts
describe("POST /api/sessions/:id/remove", () => {
  it("forgets an ended session, as the DELETE does (the peer relay has none)", async () => {
    const { req, sessions, events } = setup();
    sessions.insert(meta({ state: "ended" }));
    const res = await req("/api/sessions/mj-RIC-1/remove", { method: "POST" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(sessions.get("mj-RIC-1")).toBeNull();
    expect(events).toEqual([{ type: "session.removed", id: "mj-RIC-1" }]);
  });
  it("refuses a live one, and answers 404 for an unknown one", async () => {
    const { req, sessions } = setup();
    expect((await req("/api/sessions/mj-RIC-1/remove", { method: "POST" })).status).toBe(404);
    sessions.insert(meta());
    expect((await req("/api/sessions/mj-RIC-1/remove", { method: "POST" })).status).toBe(409);
    expect(sessions.get("mj-RIC-1")).not.toBeNull();
  });
});

// relay.test.ts
it("relays an ended session's Resume and Remove, as POSTs only", () => {
  expect(matchRelay("POST", ["sessions", "mj-a", "resume"])).toBe("/api/sessions/mj-a/resume");
  expect(matchRelay("POST", ["sessions", "mj-a", "remove"])).toBe("/api/sessions/mj-a/remove");
  expect(matchRelay("GET", ["sessions", "mj-a", "remove"])).toBeNull();
  expect(matchRelay("DELETE", ["sessions", "mj-a"])).toBeNull();
});
```

- [ ] **Step 2:** Run `pnpm --filter @mojito/server exec vitest run test/http/sessions.test.ts test/peers/relay.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Both routes call the existing `remove(id)` and share one answer. Add the two `ALLOWED` rows, and correct the comments that say a peer's rows are forgotten only on the peer (`relay.ts`'s header, the "refuses anything off the allowlist" test).
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(server): resume and remove a peer's ended session through the relay`

### Task 3: Web logic

**Files:**
- Modify: `apps/web/src/lib/homeSessions.ts`, `apps/web/src/lib/peers.ts`, `apps/web/src/lib/peerSession.ts`
- Create: `apps/web/src/lib/endedSessions.ts`
- Test: `apps/web/test/lib/homeSessions.test.ts`, `peers.test.ts`, `peerSession.test.ts`, new `endedSessions.test.ts`

**Interfaces:**
- Consumes: `PeerSnapshot.ended?` (Task 1); `BoardSession`, `looseKey` (`lib/board.ts`).
- Produces:
  - `endedLoose(sessions: SessionMeta[], peers: PeerSnapshot[], tickets: TicketSummary[], projects: ProjectRow[]): BoardSession[]`: this node's as today, then each online peer's (all of them, with `host`), each newest first. `sessionGroups` then groups it unchanged.
  - `replacePeer`: an absent `ended` keeps the cached one.
  - `withPeerSession`: also drops the id from that peer's `ended`.
  - `withoutPeerEnded(answer: PeersAnswer | undefined, peerName: string, id: string): PeersAnswer | undefined`
  - `peerRow(peer: PeerSnapshot, id: string): SessionMeta | undefined` in `peerSession.ts`: live first, then ended; `peerSessionView` uses it.
  - `removeAllLabel(ended: BoardSession[]): string` and `endedActionError(e: unknown, host: string | null): string` in `endedSessions.ts`.

- [ ] **Step 1: Write the failing tests**

```ts
// homeSessions.test.ts (the existing endedLoose test gains [] as its second argument)
it("adds each online peer's, a ticket with a card here too, after this node's", () => {
  const here = [session("mj-x-git", { state: "ended", createdAt: 1 })];
  const mac = peer("mac", {
    ended: [
      session("mj-x-git", { state: "ended", createdAt: 5 }),
      session("mj-RIC-1", { state: "ended", createdAt: 9, kind: "ticket", ticket: "RIC-1" }),
    ],
  });
  const off = peer("box", { online: false, ended: [session("z", { state: "ended" })] });
  const list = endedLoose(here, [mac, peer("old"), off], [ticket("RIC-1")], [project("Alpha")]);
  expect(list.map(looseKey)).toEqual(["/mj-x-git", "mac/mj-RIC-1", "mac/mj-x-git"]);
});

// peers.test.ts
const gone = session("mj-a", { state: "ended" });
it("replacePeer keeps the ended sessions an event leaves out, and takes an empty list", () => {
  const answer = { self: "box", peers: [peer("mac", [], { ended: [gone] })] };
  expect(replacePeer(answer, peer("mac", ["Web"]))?.peers[0]).toMatchObject({ projects: ["Web"], ended: [gone] });
  expect(replacePeer(answer, peer("mac", [], { ended: [] }))?.peers[0].ended).toEqual([]);
});
it("withPeerSession takes a resumed session out of the ended ones", () => {
  const answer = { self: "box", peers: [peer("mac", [], { ended: [gone] })] };
  const live = session("mj-a", { state: "starting" });
  expect(withPeerSession(answer, "mac", live)?.peers[0]).toMatchObject({ sessions: [live], ended: [] });
});
it("withoutPeerEnded forgets it on that peer only", () => {
  const answer = { self: "box", peers: [peer("mac", [], { ended: [gone] }), peer("air", [], { ended: [gone] })] };
  expect(withoutPeerEnded(answer, "mac", "mj-a")?.peers.map((p) => p.ended)).toEqual([[], [gone]]);
  expect(withoutPeerEnded(undefined, "mac", "mj-a")).toBeUndefined();
});

// peerSession.test.ts
it("takes a peer's ended row, so a cold load shows the ended panel; a live one wins", () => {
  const over = { ...a, state: "ended" as const };
  expect(peerSessionView({ ...peer(true, []), ended: [over] }, "mj-a", null).session).toBe(over);
  expect(peerSessionView({ ...peer(true, [a]), ended: [over] }, "mj-a", null).session).toBe(a);
});

// endedSessions.test.ts (`row(host?)` builds an ended BoardSession)
expect(removeAllLabel([row(), row()])).toBe("Remove 2?");
expect(removeAllLabel([row("mac")])).toBe("Remove 1 on mac?");
expect(removeAllLabel([row(), row("mac"), row("mac")])).toBe("Remove 3 on 2 machines?");
expect(endedActionError(new ApiError(404, "not found", null), "mac")).toBe("mac runs an older Mojito, update it to do this there");
expect(endedActionError(new ApiError(404, "session not found: mj-a", null), "mac")).toBe("session not found: mj-a");
expect(endedActionError(new ApiError(404, "not found", null), null)).toBe("not found");
```

- [ ] **Step 2:** Run `pnpm --filter @mojito/web exec vitest run test/lib/homeSessions.test.ts test/lib/peers.test.ts test/lib/peerSession.test.ts test/lib/endedSessions.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the functions above; the message in `endedActionError` reuses `OLDER_MOJITO` from `commandSync.ts`. Update the comments that say a snapshot holds live sessions only.
- [ ] **Step 4:** Run the same command. Expected: PASS (`Home.tsx` is fixed in Task 4).
- [ ] **Step 5: Commit** together with Task 4: the new `endedLoose` signature breaks its caller until then.

### Task 4: Home, the hooks and the terminal page

**Files:**
- Modify: `apps/web/src/hooks/useRemoveSession.ts`, `apps/web/src/hooks/useResume.ts`
- Modify: `apps/web/src/components/home/Home.tsx`, `SessionList.tsx`, `EndedSessions.tsx`
- Modify: `apps/web/src/components/terminal/TerminalPage.tsx`, `apps/web/src/components/sheets/TicketSheet.tsx`
- Modify: `CLAUDE.md`

**Interfaces:**
- Consumes: everything Task 3 produces; `hostApi`, `sessionHref` (`lib/host.ts`).
- Produces:
  - `forgetSession(qc: QueryClient, session: BoardSession): Promise<void>`: `POST` `hostApi(host, "/api/sessions/<id>/remove")`, then the row out of `qk.sessions` (`removeById`) or `qk.peers` (`withoutPeerEnded`).
  - `useRemoveSession(): (session: BoardSession) => void`; `useRemovingSessions()` now holds `looseKey`s.
  - `useResume(host: string | null, id: string, onResumed?: (session: SessionMeta) => void)`

- [ ] **Step 1: Hooks.** `useRemoveSession` schedules under `looseKey(session)` (the toast id too) and runs `forgetSession`; a failure toasts `endedActionError` and invalidates the list it came from. `useResume` posts through `hostApi`; for a peer it writes the answer with `withPeerSession`, here it invalidates `qk.sessions` as today; errors through `endedActionError`. `TicketSheet` passes `null`.
- [ ] **Step 2: Home.** Filter `sessionList` and the `endedLoose` result by `!removing.has(looseKey(s))`; pass `peerList`.
- [ ] **Step 3: EndedSessions.** Props `{ ended: BoardSession[]; self: string; peers: PeerSnapshot[] }`. Render `sessionGroups(ended, self, peers)`: the project heading with its whole count, then per machine its name (`text-xs text-muted-foreground`, only when not null), its card of rows and its own `ShowMore`. Rows use `looseKey`, `sessionHref(session.host ?? null, id)` and the host in `useResume`. "Remove all" runs `forgetSession` on each with `Promise.allSettled`, confirms with `removeAllLabel(ended)`, and on failures toasts `<failed> of <n> sessions could not be removed: <first reason>` and invalidates `qk.sessions` and `qk.peers`.
- [ ] **Step 4: TerminalPage.** `peerRow` comes from `peerSession.ts`. `resumable` and `removable` hold for this node, or a peer that is online, with the session ended. Remove passes `{ ...session, host: hostName ?? undefined }`.
- [ ] **Step 5:** Run `pnpm test`, `pnpm typecheck` and `pnpm build`, in parallel where they do not share output. Expected: all pass. A tmux integration failure is re-run alone first.
- [ ] **Step 6: See it work.** Run two built servers on spare ports with their own `MOJITO_STATE_DIR` and `TMUX_TMPDIR` (a scratch directory, so the live `mj-*` sessions are neither seen nor adopted), one at `127.0.0.1` and one reached as `localhost`, each the other's `MOJITO_PEERS`, with ended rows seeded in both databases, one id in both. In the browser, at phone and desktop width: both machines listed under a project; a peer's row opens "Session ended" after a reload; Remove with Undo, then without; "Remove all" names the machines; stopping the peer empties its rows. Resume needs a real claude: check only that the request reaches the peer and its answer is shown. Stop both servers afterwards.
- [ ] **Step 7: CLAUDE.md.** Correct what is no longer true: `PeerSnapshot` holds live sessions only (add `ended` and when it is sent); Resume and Remove "this instance only", in Server and Web; the relay table; Home's ended list; `/session?host=` on a cold load of an ended session.
- [ ] **Step 8: Commit** Tasks 3 and 4: `feat(web): the ended sessions of every node, with Resume and Remove`

## Rollout

Each node needs `make deploy`. Until a peer is updated its ended sessions are listed and resumable, and Remove says it runs an older Mojito.
