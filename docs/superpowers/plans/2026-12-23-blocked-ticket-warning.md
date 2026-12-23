# Blocked Ticket Warning Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The ticket sheet warns before launching a ticket that another open ticket blocks.

**Architecture:** A live read, `GET /api/tickets/:id/blockers`, twin of `/description`. The launch form queries it when it opens and feeds the answer to the two-tap guard the offline-peer warning already uses.

**Tech Stack:** Hono, Linear GraphQL, React 19, TanStack Query 5, vitest.

**Spec:** `docs/superpowers/specs/2026-12-23-blocked-ticket-warning-design.md`

## Global Constraints

- Everything in English, UI copy included. Tailwind utilities and shadcn components only; state colours through tokens (`text-warning`), lucide icons with `size`.
- No new dependency. `POST /api/sessions` does not change.
- A blocker is open unless its state type is `completed`, `canceled` or `duplicate`.
- Linear being down never prevents a launch: the check lasts 5 s at most.
- Web logic is pure in `src/lib`, tested in node (no jsdom).

## Review Focus

- The issue is itself the blocker, or only related: no warning (Task 1: only `inverseRelations`, only `blocks`).
- The browser is offline: TanStack pauses the query and "Checking blockers…" would last forever; it must end in "Could not check" (Task 2: `networkMode: "always"`).
- A re-read fails after a good one: the known blockers stay (Task 2 test).
- ⌘↵ while the check runs: nothing launches (Task 2: `go` returns on `checking`).
- A blocker's url that is not http(s): shown as text, no link (Task 2: `safeHref`).

---

### Task 1: The blockers route

**Files:**
- Modify: `packages/shared/src/types.ts` (after `TicketSummary`), `apps/server/src/linear/client.ts` (after `issueDescription`), `apps/server/src/http/app.ts:57`, `apps/server/src/http/routes/tickets.ts`
- Test: `apps/server/test/linear/client.test.ts`, `apps/server/test/http/tickets.test.ts`, mock in `apps/server/test/http/setup.ts`

**Interfaces:**
- Produces: `interface TicketBlocker { identifier: string; title: string; url: string; statusName: string }`; `LinearClient.issueBlockers(identifier: string): Promise<TicketBlocker[] | null>` (null: no such issue); `GET /api/tickets/:id/blockers` → `{ blockers: TicketBlocker[] }`.

- [ ] **Step 1: Failing client tests** in `describe("LinearClient.issueBlockers")`, with the file's `seq` helper

One answer holds `inverseRelations.nodes` with: `blocks` from RIC-1 (`Todo`/`unstarted`), `blocks` from RIC-2 (`In Review`/`started`), `blocks` from RIC-3, RIC-4, RIC-5 (`completed`, `canceled`, `duplicate`), `related` from RIC-6 (`Todo`/`unstarted`).

```ts
expect(await client.issueBlockers("RIC-9")).toEqual([
  { identifier: "RIC-1", title: "One", url: "https://linear.app/x/issue/RIC-1", statusName: "Todo" },
  { identifier: "RIC-2", title: "Two", url: "https://linear.app/x/issue/RIC-2", statusName: "In Review" },
]);
expect(calls[0].body.variables).toEqual({ key: "RIC", n: 9 });
expect(calls[0].body.query).toContain("inverseRelations");
```

Two more: `{ inverseRelations: { nodes: [] } }` → `[]`; no issue node → `null`.

- [ ] **Step 2: Failing route tests** in `describe("GET /api/tickets/:id/blockers")`, mirroring `/description`'s four: 200 with `{ blockers: [...] }`, 400 on `nope` without asking Linear, 404 on `null`, 502 with `{ error: "Linear API error: 503" }`.

- [ ] **Step 3: Run** `pnpm --filter ./apps/server exec vitest run test/linear/client.test.ts test/http/tickets.test.ts`. Expected: the new tests FAIL.

- [ ] **Step 4: Implement.** Query `issues(filter: …, first: 1) { nodes { inverseRelations(first: 100) { nodes { type issue { identifier title url state { name type } } } } } }`: in a `blocks` relation `issue` is the source, the blocker. Linear's order is kept.

- [ ] **Step 5: Run the same command** (PASS), then commit `feat(server): read a ticket's open blockers from Linear`.

### Task 2: The guard in the launch form

**Files:**
- Create: `apps/web/src/lib/blockers.ts`, `apps/web/src/hooks/useBlockers.ts`, `apps/web/test/lib/blockers.test.ts`
- Modify: `apps/web/src/components/sheets/TicketSheet.tsx` (`LaunchForm`), `CLAUDE.md`

**Interfaces:**
- Consumes: `TicketBlocker` and the route from Task 1; `confirmTap`, `offlineRisk`, `StatusBadge`, `safeHref`.
- Produces:

```ts
export const BLOCKERS_TIMEOUT_MS = 5_000;
export type BlockCheck = { kind: "checking" } | { kind: "clear" } | { kind: "blocked"; blockers: TicketBlocker[] } | { kind: "unknown" };
export function blockCheck(read: { data: TicketBlocker[] | undefined; isError: boolean }): BlockCheck;
export function launchLabel(s: { launching: boolean; checking: boolean; armed: boolean; guarded: boolean }): string;
export function useBlockers(ticket: string): { check: BlockCheck; retry: () => void };
```

- [ ] **Step 1: Failing tests**

```ts
expect(blockCheck({ data: undefined, isError: false })).toEqual({ kind: "checking" });
expect(blockCheck({ data: [], isError: false })).toEqual({ kind: "clear" });
expect(blockCheck({ data: [blocker], isError: false })).toEqual({ kind: "blocked", blockers: [blocker] });
expect(blockCheck({ data: undefined, isError: true })).toEqual({ kind: "unknown" });
expect(blockCheck({ data: [blocker], isError: true })).toEqual({ kind: "blocked", blockers: [blocker] }); // a failed re-read
```

`launchLabel`, first match wins: launching "Launching…", checking "Checking blockers…", armed "Tap again to launch", guarded "Launch anyway", else "Launch".

- [ ] **Step 2: Run** `pnpm --filter ./apps/web exec vitest run test/lib/blockers.test.ts`. Expected: FAIL, no module.

- [ ] **Step 3: Implement both functions and the hook.** Query key `["ticket-blockers", ticket]`, outside `qk`; `apiFetch` with `signal: AbortSignal.timeout(BLOCKERS_TIMEOUT_MS)`; `retry: false`, `gcTime: 0`, `staleTime: 0`, `networkMode: "always"`. The default refetch on focus gives the read on each return to the page.

- [ ] **Step 4: Run the test** (PASS).

- [ ] **Step 5: Wire `LaunchForm`.** Guarded = an offline risk, or `blocked`, or `unknown`; it replaces `risk.length > 0` in `go`, the button's variant and its label. `go` returns, and the button is disabled, while `checking`. The offline notice's box becomes a local `Notice` used by all three:
  - `blocked`: "RIC-666 is blocked by:", then a line per blocker: id (mono, a new-tab link through `safeHref`), `StatusBadge`, title;
  - `unknown`: "Could not check whether RIC-666 is blocked." and a Retry link button.

- [ ] **Step 6: `CLAUDE.md`:** the route beside `/description` under Persistence; the guard beside `offlineRisk` in the web's peers section; `TicketBlocker` in the shared types list.

- [ ] **Step 7: Verify.** `pnpm test && pnpm typecheck && pnpm build` pass. Then drive the sheet in a browser at 375px and 1280px with the blockers answer stubbed: blocked (two taps needed), clear (one tap), slow (disabled, then "Could not check" at 5 s), failed (Retry works). No real session is launched.

- [ ] **Step 8: Commit** `feat(web): warn before launching a blocked ticket (RIC-666)`.
