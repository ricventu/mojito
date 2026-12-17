# Touch keys: your order, synced — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The human orders the touch key row in Settings, and the order follows to every peer node automatically, latest edit winning.

**Architecture:** A new settings key `touchKeys` (`{order, editedAt} | null`), stamped by the server on a PUT that changes the order. Each `PeerLink` reads its peer's `/api/settings` on open and on the peer's `settings.updated`, and adopts a strictly newer order. The web's `AccessoryBar` draws its slots in the stored order; a Settings card moves keys with two taps.

**Tech Stack:** TypeScript, zod 4 (api.ts only), Hono, better-sqlite3, React 19, TanStack Query, vitest.

**Spec:** `docs/superpowers/specs/2026-12-17-touch-keys-design.md`

## Global Constraints

- Slot ids, in the shipped order: `compose, prompts, right, tab, esc, ctrl-c, shift-enter, enter, up, down, left, copy, shift-tab, attach`.
- `editedAt` is stamped by the server (`stampTime(deps)`), never taken from a client.
- A peer's order is adopted only when its `editedAt` is strictly newer (equal or unparsable: nothing). An older peer with no `touchKeys`: nothing.
- Order only: no hiding, no custom keys. One order per node.
- `touchKeys.ts` in shared has no zod (Home's chunk imports shared; schemas live in `api.ts`).
- All copy English, plain. Touch targets 40px on coarse pointers (the shadcn Button already does it).
- Pure logic in `src/lib`, tested in node; components are glue.

## Review Focus

1. A stored order from an older build that lacks a key added since → the key appears at its default place, the rest keeps the human's order (Task 1, `completeOrder`).
2. A peer on an older build (no `touchKeys` in its settings, or `/api/settings` failing) → nothing adopted, and the link stays online (Task 3).
3. Two nodes after a sync hold the same `editedAt` → neither re-adopts, no event loop (Task 3, "equal date").
4. A peer's `editedAt` that does not parse → never adopted (Task 1, `newerTouchKeys`).
5. A PUT of the order already in force → no new stamp, so a no-op save on one node never overrides a real edit elsewhere (Task 2).

---

### Task 1: Shared model

**Files:**
- Create: `packages/shared/src/touchKeys.ts`, `packages/shared/test/touchKeys.test.ts`
- Modify: `packages/shared/src/index.ts` (export), `packages/shared/src/types.ts` (`Settings.touchKeys: TouchKeys | null`), `packages/shared/src/api.ts` (`TouchKeysBody`, `SettingsBody.touchKeys`)

**Interfaces — Produces:**
- `TOUCH_KEY_IDS: readonly TouchKeyId[]` (the shipped order above), `type TouchKeyId` (the union of those strings)
- `interface TouchKeys { order: TouchKeyId[]; editedAt: string }`
- `completeOrder(ids: readonly unknown[]): TouchKeyId[]` — drops unknown and repeated ids; inserts each missing id right after the nearest id that precedes it in `TOUCH_KEY_IDS` and is already in the result (at the start when none is), processing missing ids in `TOUCH_KEY_IDS` order.
- `readTouchKeys(raw: unknown): TouchKeys | null` — null unless an object with a string `editedAt` and an array `order`; else `{order: completeOrder(order), editedAt}`.
- `newerTouchKeys(mine: TouchKeys | null, theirs: TouchKeys | null): TouchKeys | null` — `theirs` when it is non-null, its `Date.parse(editedAt)` is a number, and `mine` is null or older; else null.
- `sameOrder(a: readonly TouchKeyId[], b: readonly TouchKeyId[]): boolean`
- `TouchKeysBody = z.object({ order: z.array(z.enum(TOUCH_KEY_IDS)) })` refined: every id exactly once (message `"order must list every key once"`). `SettingsBody.touchKeys: TouchKeysBody.optional()`. A reset is the client sending `TOUCH_KEY_IDS`.

- [ ] **Step 1: Write the failing tests** (`touchKeys.test.ts`)
  - `completeOrder(TOUCH_KEY_IDS)` equals `TOUCH_KEY_IDS`.
  - `completeOrder(["attach","compose","nope","attach", ...rest without "left"])` drops `nope` and the second `attach`; `left` lands right after `down`.
  - `completeOrder(TOUCH_KEY_IDS.filter(id => id !== "compose"))` puts `compose` first.
  - `completeOrder([])` equals `TOUCH_KEY_IDS`.
  - `readTouchKeys(undefined | null | "x" | {order: []} | {editedAt: "2026-12-17T10:00:00.000Z"})` is null; a valid one returns completed order and the same `editedAt`.
  - `newerTouchKeys`: null theirs → null; mine null → theirs; theirs newer → theirs; equal → null; older → null; `editedAt: "garbage"` → null.
  - `TouchKeysBody` (from `api.ts`): accepts `{order: [...TOUCH_KEY_IDS].reverse()}`; refuses one missing an id, one with a repeat, one with `"nope"`.
- [ ] **Step 2:** `pnpm --filter @mojito/shared test` — FAIL (module missing).
- [ ] **Step 3:** Implement as the interfaces say; add `touchKeys: TouchKeys | null` to `Settings` with a one-line doc comment.
- [ ] **Step 4:** `pnpm --filter @mojito/shared test` — PASS. (`pnpm typecheck` fails in the server until Task 2 adds the default: expected.)
- [ ] **Step 5:** Commit `feat(shared): the touch keys' order is a setting (RIC-659)`.

### Task 2: Server storage and stamping

**Files:**
- Modify: `apps/server/src/db/settings.ts`, `apps/server/src/http/routes/settings.ts`
- Test: `apps/server/test/http/settings.test.ts`

**Interfaces:**
- Consumes: Task 1's `readTouchKeys`, `sameOrder`, `TOUCH_KEY_IDS`, `TouchKeys`.
- Produces: `defaultSettings().touchKeys === null`; `SettingsRepo.setTouchKeys(tk: TouchKeys): void` (stores under key `touchKeys`); `get()` reads it through `readTouchKeys`. `SettingsRepo.set` ignores `touchKeys` (the route stamps it).
- Route rule: if the body carries `touchKeys` and its order is not `sameOrder` with the order in force (`stored?.order ?? TOUCH_KEY_IDS`), `setTouchKeys({order, editedAt: stampTime(deps)})`; otherwise nothing is stored for it. The rest of the body goes through `settings.set` as today; one `settings.updated` as today.

- [ ] **Step 1: Failing tests** in `settings.test.ts`:
  - "answers no touch keys order on a fresh database": `touchKeys` is null (the existing defaults test covers it once `defaultSettings` changes).
  - "stamps a changed touch keys order with the server's time": `setup({now})`, PUT reversed order → answer `touchKeys` = `{order: reversed, editedAt: "2026-12-17T10:00:00.000Z"}`.
  - "keeps the date when the same order is put again": clock +60 s, PUT the same → `editedAt` unchanged; PUT the order in force while never edited (`TOUCH_KEY_IDS`) on a fresh db → still null.
  - "a reset is an edit": after an edit, PUT `TOUCH_KEY_IDS` → order is `TOUCH_KEY_IDS` with the new time.
  - "refuses an order missing a key": 400, nothing stored.
  - "reads a corrupt touch keys row as none": write `"nope"` straight into the settings table → `get().touchKeys` null.
- [ ] **Step 2:** `pnpm --filter @mojito/server test -- settings` — FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Same command — PASS; `pnpm typecheck` passes.
- [ ] **Step 5:** Commit `feat(server): the touch keys' order is stamped when it changes (RIC-659)`.

### Task 3: Sync over the peer link

**Files:**
- Modify: `apps/server/src/peers/link.ts`, `apps/server/src/main.ts`
- Test: `apps/server/test/peers/link.test.ts`

**Interfaces:**
- Consumes: Task 1's `readTouchKeys`, `newerTouchKeys`; Task 2's `SettingsRepo.get`/`setTouchKeys`.
- Produces: `PeerLinkDeps.settings?: Pick<SettingsRepo, "get" | "setTouchKeys">`. Absent → the link never reads `/api/settings` (the existing tests stay as they are). `main.ts` passes `settings`.
- Behaviour: a private `syncTouchKeys()` reads `/api/settings` (the same `read` helper and timeout), then `newerTouchKeys(settings.get().touchKeys, readTouchKeys(answer.touchKeys))`; when non-null, `setTouchKeys` it and emit `{type: "settings.updated"}` on this bus. Called after the open's reads succeed (not part of their `Promise.all`: its failure must not take the peer offline) and on the peer's `settings.updated` event. Any failure is swallowed (no log, no close).

- [ ] **Step 1: Failing tests** in `link.test.ts` (extend `setup` with an optional fake `settings` holding a `TouchKeys | null`, and `fakePeer` with a `/api/settings` answer):
  - "adopts a newer touch keys order on open, announcing it": peer `editedAt` later than local → stored, one `settings.updated` on the bus.
  - "keeps its own order when the peer's is older or the same date" (two cases) → nothing stored, no `settings.updated`.
  - "re-reads the peer's settings on its settings.updated".
  - "a peer without touch keys or failing /api/settings changes nothing and stays online" (answer `{}` and answer 500).
  - "reads no settings without a settings dep": no `/api/settings` call.
- [ ] **Step 2:** `pnpm --filter @mojito/server test -- link` — FAIL.
- [ ] **Step 3:** Implement; wire `settings` in `main.ts`.
- [ ] **Step 4:** Same command — PASS; whole server suite passes.
- [ ] **Step 5:** Commit `feat(server): a peer's newer touch keys order is adopted (RIC-659)`.

### Task 4: The bar follows the order

**Files:**
- Modify: `apps/web/src/lib/terminal/accessoryKeys.ts`, `apps/web/src/components/terminal/AccessoryBar.tsx`
- Create: `apps/web/src/hooks/useTouchKeys.ts`
- Test: `apps/web/test/lib/terminal/accessoryKeys.test.ts`

**Interfaces:**
- Consumes: Task 1's `TouchKeyId`, `TOUCH_KEY_IDS`.
- Produces:
  - Every `AccessorySlot` carries `id: TouchKeyId`; `ACCESSORY_SLOTS` stays in the shipped order (update its comment: now the default, the human orders it in Settings).
  - `slotsInOrder(order: readonly TouchKeyId[]): AccessorySlot[]` — the slots in `order` (an order from `readTouchKeys` is always complete).
  - `slotName(slot: AccessorySlot): string` — "Compose", "Quick prompts", "Copy text", "Attach file", else the key's label.
  - `moveKey(order: readonly TouchKeyId[], from: number, to: number): TouchKeyId[]` — remove at `from`, insert at `to`; returns `order` itself when `from === to` or either is out of range.
  - `useTouchKeys(): { order: TouchKeyId[]; ready: boolean; save(order: TouchKeyId[]): void }` — `order` is the latest pending write's, else `settings.data?.touchKeys?.order`, else `TOUCH_KEY_IDS`; `save` PUTs `{touchKeys: {order}}` in mutation scope `"touchKeys"` (serial), `setQueryData(qk.settings)` on success, toast the error and invalidate `qk.settings` on failure.
- `AccessoryBar` maps `slotsInOrder(useTouchKeys().order)` instead of `ACCESSORY_SLOTS`.

- [ ] **Step 1: Failing tests:** ids follow `TOUCH_KEY_IDS`; `slotsInOrder(reversed)` reverses the slots; `moveKey(["a","b","c","d"] as any, 0, 3)` → `b,c,d,a`; `(…, 3, 0)` → `d,a,b,c`; same index or out of range returns the same array (`toBe`). Keep the existing order and bytes tests.
- [ ] **Step 2:** `pnpm --filter @mojito/web test -- accessoryKeys` — FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Same — PASS; `pnpm typecheck` passes.
- [ ] **Step 5:** Commit `feat(web): the touch key row follows the stored order (RIC-659)`.

### Task 5: Settings → Touch keys

**Files:**
- Create: `apps/web/src/components/settings/TouchKeysCard.tsx`
- Modify: `apps/web/src/components/settings/SettingsPage.tsx` (section `{ id: "touch-keys", label: "Touch keys" }` right after Quick prompts)

**Interfaces:** Consumes Task 4's `useTouchKeys`, `slotsInOrder`, `slotName`, `moveKey`; `confirmTap` from `lib/confirmTap.ts`.

- Card title "Touch keys"; description "The keys under the terminal on a touch screen, in the order you put them. Shared with your other machines."
- The keys as wrapped outline buttons (`flex flex-wrap gap-1.5`), each drawn as the bar draws it: icons `SquarePen`, `Zap`, `Copy`, `Paperclip` for the four non-key slots, the label in `font-mono font-semibold` for keys; each `aria-label` its `slotName`.
- Tap a key: it is picked (`aria-pressed`, the primary/selected look). Tap another: `save(moveKey(order, picked, tapped))`, nothing picked. Tap the picked one again or Escape: nothing picked.
- A hint line under the keys, `aria-live="polite"`: "Tap a key, then tap where it goes." / "Now tap where <name> goes."
- Reset: disabled when `sameOrder(order, TOUCH_KEY_IDS)`; two taps through `confirmTap` (the first reads "Tap again to reset" for 3 s), then `save([...TOUCH_KEY_IDS])`.
- Shown on every pointer (it is the same order on the desk's Settings); loading and error states as `SessionsCard`.

- [ ] **Step 1:** Implement the card and the section.
- [ ] **Step 2:** `pnpm typecheck && pnpm --filter @mojito/web test` — PASS.
- [ ] **Step 3:** Check it in the dev server (`pnpm dev`, Settings → Touch keys at a phone width): a move saves and survives a reload; the terminal's bar (touch emulation) follows.
- [ ] **Step 4:** Commit `feat(web): touch keys are ordered in Settings (RIC-659)`.

### Task 6: Record it

- [ ] Update `CLAUDE.md`: shared's list (`TOUCH_KEY_IDS`, `TouchKeys`, `completeOrder`, `readTouchKeys`, `newerTouchKeys`, `TouchKeysBody`); a Server bullet (the `touchKeys` key, server stamp, sync rule over `PeerLink`, latest wins, older peer ignored); the terminal paragraph's "fixed — never learned from taps (RIC-644)" sentence becomes: the shipped order is `ACCESSORY_SLOTS`, the human's is Settings → Touch keys (RIC-659), still never learned from taps; a Settings bullet for the card.
- [ ] `pnpm test && pnpm typecheck && pnpm build` — all pass.
- [ ] Commit `docs: touch keys in CLAUDE.md (RIC-659)`.
