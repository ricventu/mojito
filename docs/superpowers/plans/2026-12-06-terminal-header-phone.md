# Terminal header on the phone Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The session page's header fits a 375 pt phone, with New ticket / New session reachable (RIC-642).

**Architecture:** `TerminalPage.tsx` only: the phone's + menu becomes a ⋮ menu also holding Git graph and Docs
(their buttons `max-sm:hidden`); the host name moves from its own span into `Identity` as a second line.

**Tech Stack:** React 19, Tailwind 4, shadcn `DropdownMenu`, lucide.

**Spec:** `docs/superpowers/specs/2026-12-06-terminal-header-phone-design.md`

## Global Constraints

- Only Tailwind utilities + shadcn components; lucide icons with `size`.
- English copy. Touch targets stay 40 px (`pointer-coarse`), no change to `components/ui`.

## Review Focus

- A peer session with `needs-input` and an alert at 375 pt: the alert truncates, ⋮ stays on screen.
- A General session (no project): ⋮ shows only New ticket / New session, no separator.
- An offline peer: second line reads `on <peer> · offline`.
- Cold load of a peer session (no row yet): the url id with the host line under it.
- Keyboard up: the header unmounts as before (no change).

(Components have no tests in this repo — `src/lib` is the tested layer; this change adds no logic.
Verified by typecheck, the existing suite, and a look at 375 px.)

---

### Task 1: Phone header

**Files:**
- Modify: `apps/web/src/components/terminal/TerminalPage.tsx`
- Modify: `CLAUDE.md` (the session sidebar paragraph naming the terminal header's + menu)

- [ ] **Step 1:** `Identity` takes `host: { name: string; offline: boolean } | null`; wraps today's line in a
  `min-w-0 flex-1 flex-col` block and adds, for a host, `<p class="truncate text-xs text-muted-foreground">on
  {name}{offline && " · offline"}</p>`. The cold-load `<h1>{id}</h1>` gets the same line. Remove the
  standalone `on {host.peer.name}` span.
- [ ] **Step 2:** Git and Docs buttons get `max-sm:hidden`. The `sm:hidden` + menu becomes `EllipsisVertical`,
  `aria-label="More"`, items New ticket, New session, then with `session?.project` a `DropdownMenuSeparator`,
  Git graph and Docs (`DropdownMenuItem asChild` around the same `Link`s).
- [ ] **Step 3:** `pnpm test && pnpm typecheck` — all pass.
- [ ] **Step 4:** Look at `/session/<id>` at 375 px (local session; a peer one if reachable) — nothing past the edge.
- [ ] **Step 5:** Update CLAUDE.md ("below `sm` both are one + menu" → the ⋮ menu with Git and Docs); commit.
