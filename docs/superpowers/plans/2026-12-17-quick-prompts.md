# Quick prompts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A button in an open claude session that lists configurable pieces of prompt and inserts the one tapped, never sending it.

**Architecture:** `Settings.quickPrompts: string[]`, stored and written exactly as the favourites are (partial `PUT /api/settings`, `settings.updated`, a serial write queue in the web). The browser inserts through xterm's `paste`, or into the Compose draft.

**Tech Stack:** zod 4, Hono, better-sqlite3 settings table, React 19, TanStack Query, shadcn/Radix dropdown menu, vitest.

**Spec:** `docs/superpowers/specs/2026-12-17-quick-prompts-design.md`

## Global Constraints

- A prompt: trimmed, 1 to 4000 characters, no NUL, unique (exact, after trim); at most 100; the list ships empty.
- A tap inserts text + one space through `term.paste`, and never sends a CR.
- Copy is English: "Quick prompts", "Manage quick prompts", "Add a quick prompt".
- Never "commands" in names or copy: those start new sessions.
- Home's eager chunk carries no zod: the constants and the lenient reader live in a module without it.
- Tailwind utilities + shadcn only; lucide icons with `size`; pure logic in `src/lib`, tested in node.

## Review Focus

- A stored list with one bad entry (a number, an over-long text) → the others are still served (Task 1).
- Two quick edits in a row, or a row's blur plus the tap that caused it → both land (Task 2, the shared queue).
- Inserting into a draft with a selection, at its middle, or against existing spaces → no glued words, no double spaces (Task 3).
- Swiping the key row starting on the button → the row scrolls and no menu opens (Task 4, checked in the browser).
- The settings not loaded or failed → the menu says so, never "no prompts yet" (Task 4).

---

### Task 1: The setting

**Files:**
- Create: `packages/shared/src/quickPrompts.ts` (exported from `index.ts`)
- Modify: `packages/shared/src/types.ts` (`Settings.quickPrompts: string[]`), `packages/shared/src/api.ts` (`QuickPromptsBody`, `SettingsBody.quickPrompts` optional), `apps/server/src/db/settings.ts`
- Test: `packages/shared/test/quickPrompts.test.ts`, `apps/server/test/http/settings.test.ts`; fix the `Settings` fixture in `apps/web/test/lib/launch.test.ts`

**Interfaces (produces):**
- `QUICK_PROMPT_MAX = 4000`, `QUICK_PROMPTS_MAX = 100`
- `readQuickPrompts(raw: unknown, warn?: (problem: string) => void): string[]`: not a list → `[]` and a warning; otherwise each valid entry trimmed, invalid or repeated ones dropped, at most one warning per call.
- `QuickPromptsBody`: the strict write schema; a repeat is refused with `duplicate quick prompt`.

- [ ] **Step 1: Failing tests.** Shared: `readQuickPrompts([" a ", 1, "", "a", "x".repeat(4001), "b"])` → `["a", "b"]`, `warn` called once; `readQuickPrompts({})` → `[]` with a warning; `QuickPromptsBody` trims, refuses `""`, 4001 characters, a NUL, `["a", " a"]`, 101 entries; accepts `["/impeccable audit", "two\nlines"]`. Server: `GET` answers `quickPrompts: []` by default; a `PUT {quickPrompts}` stores it, keeps favourites and prompts, and answers it; a bad `PUT` is a 400 and stores nothing; a stored row `["ok", 1]` serves `["ok"]` and warns once over two reads.
- [ ] **Step 2:** `pnpm vitest run` on both files → FAIL.
- [ ] **Step 3: Implement.** In `SettingsRepo`, read with `readQuickPrompts` behind a `warnedQuickPrompts` flag, as `commands`.
- [ ] **Step 4:** the same tests → PASS; `pnpm typecheck` clean.
- [ ] **Step 5: Commit** `feat: quick prompts are a setting (RIC-660)`.

### Task 2: The Settings card

**Files:**
- Create: `apps/web/src/lib/listEdit.ts`, `apps/web/src/lib/quickPrompts.ts`, `apps/web/src/hooks/useSettingsList.ts`, `apps/web/src/hooks/useQuickPrompts.ts`, `apps/web/src/components/settings/QuickPromptsCard.tsx`
- Modify: `apps/web/src/lib/favorites.ts` and `hooks/useFavorites.ts` (use the shared pieces, same public API except `currentFavorites`, which becomes `currentList`), `lib/queryKeys.ts`, `hooks/useEvents.ts`, `components/settings/SettingsPage.tsx`
- Test: `apps/web/test/lib/listEdit.test.ts`, `apps/web/test/lib/quickPrompts.test.ts`, `apps/web/test/lib/favorites.test.ts`

**Interfaces:**
- Consumes: Task 1's constants.
- Produces:
  - `listEdit.ts`: `moveItem<T>(list: T[], index: number, delta: -1 | 1): T[]`, `removeItem<T>(list: T[], index: number): T[]`, `currentList<T>(cached: T[] | undefined, queued: T[][]): T[] | undefined` (moved from `favorites.ts`, behaviour unchanged).
  - `quickPrompts.ts`: `quickPromptRefusal(list: string[], text: string, except?: number): string | null` ("Text required", "At most 4000 characters", "This quick prompt already exists"), `addQuickPrompt(list, text): string[]`, `editQuickPrompt(list, index, text): string[]` (a refused text returns `list` itself).
  - `useSettingsList<K extends "favorites" | "quickPrompts">(key: K, mutationKey, failure: string): { list: Settings[K]; ready: boolean; save(update): Promise<boolean> }`, the body of today's `useFavorites`.
  - `useQuickPrompts(): { quickPrompts: string[]; ready: boolean; save }`, `quickPromptsMutationKey = ["quick-prompts"]`.
  - Settings section id `quick-prompts`, after Commands; `/settings#<any section id>` scrolls to it.

- [ ] **Step 1: Failing tests** for the functions above: move at both ends returns `list` itself; `quickPromptRefusal(["a"], " a ")` refuses, with `except = 0` it does not; add trims and appends; edit out of range returns `list`.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3: Implement** the libs and the hooks; `useEvents` also waits for `quickPromptsMutationKey`.
- [ ] **Step 4: The card.** Rows as `FavoritesCard`'s: a `Textarea` (Enter is a newline; blur commits; Escape restores), Move up, Move down, Delete. Below, a `Textarea` and "Add" (disabled when blank, or at 100 entries), cleared only once the write is accepted.
- [ ] **Step 5:** tests PASS, typecheck clean. **Commit** `feat(web): quick prompts are edited in Settings (RIC-660)`.

### Task 3: Inserting into a draft

**Files:**
- Modify: `apps/web/src/lib/quickPrompts.ts`, `apps/web/src/components/terminal/Composer.tsx`
- Test: `apps/web/test/lib/quickPrompts.test.ts`

**Interfaces (produces):**
- `insertIntoDraft(draft: string, start: number, end: number, text: string): { draft: string; caret: number }`: replaces the selection; a space before when the character there is not whitespace, a space after unless one follows; the caret goes after that space.
- `Composer` takes `ref: Ref<ComposerHandle>`; `ComposerHandle = { insert(text: string): void; focus(): void }`.

- [ ] **Step 1: Failing tests:** `("", 0, 0, "/x")` → `"/x "`, caret 3; `("fix this", 8, 8, "now")` → `"fix this now "`, caret 13; `("a b", 1, 1, "x")` → `"a x b"`, caret 4; `("a OLD b", 2, 5, "x")` → `"a x b"`, caret 4; `("a\n", 2, 2, "x")` → `"a\nx "`.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3: Implement**; in `Composer`, set the draft with `flushSync`, then the caret.
- [ ] **Step 4:** run → PASS. **Commit** `feat(web): the composer takes an inserted quick prompt (RIC-660)`.

### Task 4: The button

**Files:**
- Create: `apps/web/src/components/terminal/QuickPromptsMenu.tsx`
- Modify: `apps/web/src/lib/terminal/accessoryKeys.ts` (`{ kind: "prompts" }` after compose), `AccessoryBar.tsx` (prop `quickPrompts: ReactNode`, drawn in that slot; null in a shell), `TerminalPage.tsx`, `CLAUDE.md`
- Test: `apps/web/test/lib/terminal/accessoryKeys.test.ts`

**Interfaces:**
- Consumes: `useQuickPrompts`, `useSettings`, `ComposerHandle`.
- Produces: `QuickPromptsMenu({ variant: "ghost" | "outline"; className?: string; disabled: boolean; onPick(text: string): void; onClosed(): void })`.

- [ ] **Step 1: Failing test:** the slot order starts `"compose", "prompts", "→"`. Run → FAIL.
- [ ] **Step 2: The menu.** Controlled `open`; the trigger's `onPointerDown` is prevented and `onClick` opens, so a swipe never does. Items `line-clamp-2 whitespace-pre-wrap`; a separator; the link to `/settings#quick-prompts`. Loading, failed (the error's message) and empty each have their line. `onCloseAutoFocus` is prevented and calls `onClosed`.
- [ ] **Step 3: The page.** Header button `pointer-coarse:hidden` before Notes, not when `gone` nor for `session.kind === "shell"`; the same menu in the bar. `onPick`: the composer's `insert` when it is open, else `term.paste(text + " ")`. `onClosed`: the composer's `focus`, else `term.focus()` on a fine pointer.
- [ ] **Step 4:** test PASS; `pnpm test && pnpm typecheck && pnpm build`.
- [ ] **Step 5: In a browser** against a dev server with its own state directory and a session of its own: desktop pick, phone pick, pick into Compose, a swipe from the button, empty list, Settings add/edit/move/delete.
- [ ] **Step 6:** `CLAUDE.md`: the setting, the hook, the card, the button. **Commit** `feat(web): a quick prompts button in the session (RIC-660)`.
