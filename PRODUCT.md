# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

One person: the developer who owns the instances. No accounts, roles, teammates or onboarding; one
shared `MOJITO_TOKEN` opens everything. They run several Claude Code agents at once across their own
projects, from a desk (a wide screen, keyboard, the open terminal beside the other sessions) and from
a phone (on the move, checking in, answering an agent that is waiting). The phone is the installed
web app, reached over Tailscale. They open Mojito first to see what each session is doing and carry on
with it; then, or with none running, to pick the next ticket.

## Product Purpose

Mojito turns Linear tickets into Claude Code sessions and keeps watch over them. Two jobs weigh the
same:

- **Dispatch**: from a ticket (or a quick command, or a free session) to a running agent in as few
  steps as possible, on whichever machine maps the project.
- **Supervision**: at a glance, which session is running, idle, or waiting for the human, and one tap
  into its live terminal.

Success is the human spending their attention only where an agent needs it, and never losing a
session: a live tmux never disappears from the UI, and an ended one says why.

## Positioning

A personal control room for coding agents that run in real terminals the human owns. Sessions are
tmux panes on the human's machines, not a hosted sandbox: they survive Mojito restarts, can be
resumed, and are the same terminal on the desk and on the phone (xterm in the browser). Live state
comes from Claude Code's own hooks, not from guessing at output. Several machines (peers: the Linux
box, the Mac) appear as one client, each session addressed by host and id.

## Operating Context

- Work is tracked in Linear. Mojito writes In Progress at launch; the agent writes In Review when its
  work is complete; Done is the human's. Tickets are read from Linear every 45 s and never stored.
- Each project maps a Linear project to a checkout path. Sessions may work in git worktrees.
- Around the sessions: Pull/Push per project (conflicts go to a git session, never half-done), a
  read-only git graph and docs viewer, quick commands and their schedules, a Services page (Docker
  containers and orphaned dev servers), Settings.
- Runs as a systemd user service on the Linux box (`ai-tonic`) and a LaunchAgent on the Mac, each a
  peer of the other, behind Tailscale Serve. `make deploy` updates it.

## Capabilities and Constraints

- Terminology: **ticket** (a Linear issue), **session** (a Claude Code or shell in tmux, `mj-…`),
  **peer** / **host** (another Mojito instance),
  **command** (a saved prompt run as a session), **schedule**, **Home** (the work list: every session and open ticket, one row each, by project).
- Session states: starting, running, idle, needs input, ended (with a reason: exited, other, gone,
  oom); on screen Starting, Working, Your turn, Needs you, Ended. Ticket statuses: Backlog, Todo, In Progress, In Review, Done.
- Mojito never kills a session: claude is quit in its own terminal; only an ended row is forgotten.
- Destructive actions are rare and guarded (two taps, not a double click): stopping a dev server,
  deleting a schedule, removing containers.
- A peer runs its own build; the client must degrade cleanly when a peer is older or offline.
- v1 (tag `v1`) is a reference for requirements and pitfalls only, never for how; features are
  redesigned simpler, with fewer controls, phone-complete.

## Brand Commitments

- Name: Mojito. The tab title names the instance (`<host> · Mojito`).
- All copy is English: plain, short, factual, no marketing voice, no exclamation marks. The only
  Italian is the create-ticket agent's output on Linear.
- The look is the category's standard, by the owner's choice ("the usual", 2027-01-01, over bolder proposals): a quiet
  dark app and its light twin, grey rail, one violet accent, rail + list + detail. Craft bar: Linear, Superhuman.
  No kanban board: the owner finds it useless.
- The installed app's manifest `id`/`start_url`/`scope` stay `/`, and its icons stay where they are:
  changing either un-installs it.

## Evidence on Hand

- Design specs for every feature: `docs/superpowers/specs/`.
- Product and engineering record: `CLAUDE.md` (root); v1's at `git show v1:CLAUDE.md`.
- App icons: `apps/web/public/icon.svg` and its PNGs.
- No users other than the owner, no testimonials, no metrics, no public site. Do not invent any.

## Product Principles

1. **Attention goes where an agent needs it.** Waiting, running and finished must read apart at a
   glance on any screen; nothing else competes with a session that needs input.
2. **Dispatch is short.** Every launch path (ticket, command, free session) is one sheet with sane
   defaults, nothing to configure on the way.
3. **Nothing is lost and nothing jumps.** A live session is always visible, ordered by things that do
   not change; a refetch never moves what the human is reading.
4. **Desktop first, phone complete.** The wide screen gets the full desk; the phone can do every job,
   including typing into a terminal with the keyboard up.
5. **Fewer, better controls.** A feature earns a control only when it cannot be folded into an
   existing one; actions never appear on hover.

## Accessibility & Inclusion

- Text and state colours keep at least 4.5:1 contrast in both light and dark themes.
- Touch targets are 40 px tall on coarse pointers; every edge surface respects the safe-area insets.
- Full keyboard use on the desk: a command palette, single-key shortcuts outside fields, row
  navigation, focus returned where it came from, a skip link. Every icon button has a label.
