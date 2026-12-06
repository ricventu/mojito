# Phone input row Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reorder the phone accessory bar by use and let the Composer take a pasted (or dropped) image.

**Architecture:** The bar's order becomes one fixed list in `lib/terminal/accessoryKeys.ts`, pinned by a unit test,
rendered by `AccessoryBar`. The Composer gets `onAttach(files)` from `TerminalPage` (its existing `attach`), called
from the textarea's paste/drop when `pastedAttachments` / the drop yields files.

**Tech Stack:** React 19, vitest (node, no jsdom), lucide.

**Spec:** `docs/superpowers/specs/2026-12-06-phone-input-row-design.md`

## Global Constraints

- Order: Compose · ⇧⏎ · ⏎ · Esc · ^C · ← · → · ↑ · ↓ · Copy · Tab · ⇧Tab · Attach.
- Key bytes unchanged (`⇧⏎` = `\n`, `⏎` = `\r`, `Esc` = `\x1b`, `^C` = `\x03`, arrows `\x1b[D|C|A|B`, `Tab` = `\t`, `⇧Tab` = `\x1b[Z`).
- Composer stays open with its draft after an image paste; a paste with text is untouched.

## Review Focus

- A copy holding text and a picture pasted in the Composer → text only (covered by `pastedAttachments` tests).
- A dropped non-file (text drag) on the Composer → default behaviour, nothing uploaded (`dragHasFiles` guard).
- An unsupported/oversized file → existing error toast, draft kept (the Composer never clears on attach).

---

### Task 1: Key order list

**Files:**
- Create: `apps/web/src/lib/terminal/accessoryKeys.ts`
- Modify: `apps/web/src/components/terminal/AccessoryBar.tsx`
- Test: `apps/web/test/lib/terminal/accessoryKeys.test.ts`

**Interfaces:**
- Produces: `type AccessorySlot = { kind: "compose" } | { kind: "copy" } | { kind: "attach" } | { kind: "key"; label: string; bytes: string }` and `ACCESSORY_SLOTS: readonly AccessorySlot[]`.

- [ ] Test: `ACCESSORY_SLOTS.map(label-or-kind)` equals `["compose","⇧⏎","⏎","Esc","^C","←","→","↑","↓","copy","Tab","⇧Tab","attach"]`, and each key's bytes match Global Constraints.
- [ ] Run, see it fail; implement; run, see it pass.
- [ ] `AccessoryBar` maps `ACCESSORY_SLOTS` to the existing buttons (same props, titles, disabled rules); update its doc comment (composer first, then the keys in the human's order, copy, then the rest past the swipe).
- [ ] Commit.

### Task 2: Composer takes files

**Files:**
- Modify: `apps/web/src/components/terminal/Composer.tsx`, `apps/web/src/components/terminal/TerminalPage.tsx:434`

- [ ] `Composer` prop `onAttach(files: File[]): void`. Textarea `onPaste`: `pastedAttachments(e.clipboardData)`; non-empty → `preventDefault()`, `onAttach(files)`. `onDragOver`: `dragHasFiles(e.dataTransfer.types)` → `preventDefault()`. `onDrop`: files present → `preventDefault()`, `onAttach(files)`. Draft untouched, Composer stays open. Doc comment says so.
- [ ] `TerminalPage` passes `onAttach={attach}`.
- [ ] `pnpm test && pnpm typecheck` pass; commit.

### Task 3: Docs

- [ ] `CLAUDE.md` Terminal bullet: Files also enter through the Composer's paste/drop; the bar's order lives in `accessoryKeys.ts` (the human's order, RIC-644). Commit.
