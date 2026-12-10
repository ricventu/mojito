# Project groups on the desk Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make each project group's boundary in the desk's columns, Backlog and ended sessions plain at a glance.

**Architecture:** One presentational component, `ProjectGroupHeading`, replaces the `SUBHEADING` class; the desk's group lists get `gap-6`. No logic changes, so no `lib` test (components are glue in this repo).

**Tech Stack:** React 19, Tailwind 4.

**Spec:** `docs/superpowers/specs/2026-12-10-desk-project-groups-design.md`

## Global Constraints

- Only Tailwind utilities + shadcn components; colours through tokens (`text-muted-foreground`, `bg-border`), never raw palette classes.
- Headings never uppercase.

## Review Focus

- A long project name: truncates, count and rule stay visible.
- A capped group: count is the whole group's size, "Show N more" sits under its own cards.
- The phone list (`ProjectSection`) unchanged.

---

### Task 1: ProjectGroupHeading and desk spacing

**Files:**
- Create: `apps/web/src/components/board/ProjectGroupHeading.tsx`
- Modify: `apps/web/src/components/board/Desk.tsx`, `EndedSessions.tsx`, `styles.ts` (drop `SUBHEADING`)

**Interfaces:**
- Produces: `ProjectGroupHeading({ project: string; count: number; as?: "h3" | "h4" })`

- [ ] **Step 1:** Create the component: name `min-w-0 truncate text-sm font-semibold`, count `text-xs font-normal text-muted-foreground tabular-nums`, `aria-hidden` rule `h-px flex-1 bg-border`; row `flex items-center gap-2 px-1`.
- [ ] **Step 2:** Desk columns: wrap groups in `flex flex-col gap-6`; heading with `group.tickets.length`; "Show N more" gets `px-3` (aligned with the cards' text). Backlog: `gap-6`, heading with `s.backlog.length`. EndedSessions (grouped): `gap-6` between groups, `as="h4"` with `group.sessions.length`.
- [ ] **Step 3:** `pnpm test && pnpm typecheck` → pass; look at the desk in a browser.
- [ ] **Step 4:** Commit `feat(web): project groups read apart on the desk (RIC-649)`.
