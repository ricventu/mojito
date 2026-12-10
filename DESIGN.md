---
name: Mojito
description: A control room for coding agents — dark, neutral, and lit only where a session needs you.
colors:
  # Dark theme (the default, shipped by index.html)
  background: "oklch(0.145 0 0)"
  surface: "oklch(0.205 0 0)"
  surface-raised: "oklch(0.269 0 0)"
  foreground: "oklch(0.985 0 0)"
  muted-foreground: "oklch(0.708 0 0)"
  border: "oklch(1 0 0 / 10%)"
  input: "oklch(1 0 0 / 15%)"
  primary: "oklch(0.85 0.16 125)"
  primary-foreground: "oklch(0.22 0.05 135)"
  ring: "oklch(0.78 0.14 125)"
  selection: "oklch(0.28 0.03 135)"
  destructive: "oklch(0.704 0.191 22.216)"
  state-running: "oklch(0.765 0.177 163.223)"
  state-starting: "oklch(0.746 0.16 232.661)"
  state-warning: "oklch(0.879 0.169 91.605)"
  state-danger: "oklch(0.704 0.191 22.216)"
  attention: "oklch(0.769 0.188 70.08)"
  attention-foreground: "oklch(0.279 0.077 45.635)"
  status-in-review: "oklch(0.811 0.111 293.571)"
  status-in-progress: "oklch(0.809 0.105 251.813)"
  terminal-black: "#08090a"
  terminal-text: "#c9d1d9"
  terminal-cursor: "#5ce08a"
  # Light theme (opt-in)
  background-light: "oklch(1 0 0)"
  foreground-light: "oklch(0.145 0 0)"
  surface-raised-light: "oklch(0.97 0 0)"
  muted-foreground-light: "oklch(0.52 0 0)"
  border-light: "oklch(0.922 0 0)"
  primary-light: "oklch(0.52 0.15 135)"
  primary-foreground-light: "oklch(0.99 0.01 130)"
  ring-light: "oklch(0.62 0.16 132)"
  selection-light: "oklch(0.95 0.035 135)"
  state-running-light: "oklch(0.508 0.118 165.612)"
  state-starting-light: "oklch(0.5 0.134 242.749)"
  state-warning-light: "oklch(0.555 0.163 48.998)"
  state-danger-light: "oklch(0.505 0.213 27.518)"
  status-in-review-light: "oklch(0.491 0.27 292.581)"
  status-in-progress-light: "oklch(0.488 0.243 264.376)"
typography:
  headline:
    fontFamily: "ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.5
  title:
    fontFamily: "ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.43
  body:
    fontFamily: "ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
  body-strong:
    fontFamily: "ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.375
  label:
    fontFamily: "ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.33
  band:
    fontFamily: "ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.33
    letterSpacing: "0.025em"
  mono-id:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.33
  terminal:
    fontFamily: "ui-monospace, \"SF Mono\", Menlo, Consolas, monospace"
    fontSize: "13px"
    fontWeight: 400
rounded:
  sm: "6px"
  md: "8px"
  lg: "10px"
  xl: "14px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "6px"
  md: "8px"
  lg: "12px"
  xl: "16px"
  2xl: "24px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "36px"
  button-outline:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "36px"
  button-ghost:
    textColor: "{colors.foreground}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.md}"
    height: "32px"
  button-waiting:
    backgroundColor: "{colors.attention}"
    textColor: "{colors.attention-foreground}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.md}"
    height: "32px"
  input:
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "4px 12px"
    height: "36px"
  badge-state:
    textColor: "{colors.state-running}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "2px 8px"
  badge-status:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "2px 8px"
  ticket-card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.foreground}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.lg}"
    padding: "8px 12px 10px"
  host-band:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.foreground}"
    typography: "{typography.band}"
    height: "36px"
    padding: "0 16px"
---

# Design System: Mojito

## Overview

**Creative North Star: "The Control Room"**

Mojito is an instrument panel for coding agents. The human watches several sessions across several
machines, and every surface is built so the readings are what stand out. The room is dark and neutral
by default: shadcn's achromatic greys stepped from near-black to raised grey, hairline borders, the
system's own sans. Against that, colour is a signal and nothing else. Emerald means running, sky
means starting, amber means an agent is waiting for you, red means something ended badly. Violet and
blue name a ticket's Linear status. One accent, a muddled lime, marks what the human's hand does:
the primary action, focus, the selected row, a switch.

Density is that of a working tool, not a page: 14px body text, 16px page titles, compact rows, no
display type. The desk (a wide screen with a project rail and status columns) and the phone (one
list, 40px touch targets, safe-area insets paid by every edge surface) are two layouts of the same
room, both drawn and chosen by CSS. Controls are precise and quiet: low contrast at rest, exact
alignment, nothing appearing on hover. The terminal is a black well inside the room, the same black
in either theme.

Confirmed rejections: greys tinted towards mint or green (tried 2026-12, read as too green);
colourful kanban where colour decorates rather than reports; SaaS marketing gloss (gradients,
glass, hero-sized type).

**Key Characteristics:**
- Dark first, light available; both keep 4.5:1 text contrast.
- Achromatic neutrals; one lime accent; state colours that only ever mean a state.
- Flat surfaces separated by borders and grey steps; shadows only on what floats.
- Small, even type: 12 / 14 / 16px, system sans and system mono.
- Pills for state, status and labels, each told apart by fill versus outline.

## Colors

A neutral grey room with one lime accent and a strict, small vocabulary of signal colours.

### Primary
- **Muddled Lime** (`primary`; light theme `primary-light`, deepened to read on white): the one
  accent. The primary action of a view (+ Ticket, Launch, Save, Run), the focus ring (`ring`), an
  active favourite chip, an on switch, and the pale **Lime Wash** (`selection`) behind a selected
  row (the rail's filtered project, the open document). Its foreground is a deep lime-black, not
  white.

### Secondary
- **Waiting Amber** (`attention`, with `attention-foreground`): the one signal that is allowed to be
  a fill. The waiting dot on the sidebar toggle and the rail, the toolbar's "N waiting" pill, a
  waiting card's border (at 60%), the waiting banner's 10% wash. Its text tone is `state-warning`.

### Tertiary
- **Session state tones**, text colours that keep 4.5:1 on the card and on their own 10–15% tint:
  **Running Emerald** (`state-running`), **Starting Sky** (`state-starting`), **Warning Ochre**
  (`state-warning`, the text of "Needs you" and of alerts), **Fault Red** (`state-danger`: an ended
  session that was killed, lost or out of memory; also deletions in a diff).
- **Ticket status tints**, filled pills: **Review Violet** (`status-in-review`, on a 25% violet fill
  in dark, 15% in light) and **Progress Blue** (`status-in-progress`, same treatment). Todo, Backlog
  and any custom status stay neutral grey.
- **Group Teal** (`group`, `group-fill`, hue 195): the one hue that means nothing but "a project
  starts here" — a desk group's heading, a 15% fill in light (20% dark) with the name in `group`
  (5:1 light, 9:1 dark). One teal for every project, never one colour per project.
- **Git lanes**: eight far-apart hues (`--graph-0` … `--graph-7` in `index.css`), used only for the
  git graph's branch lines, lighter in the dark theme.
- **Linear label dots**: a label's own `#rrggbb` from Linear, only as a 8px dot inside an outline
  pill.

### Neutral
- **Control Room Black** (`background`): the page.
- **Panel Grey** (`surface`): cards, popovers, sheets, the docked sidebar's ground.
- **Raised Grey** (`surface-raised`; light `surface-raised-light`): secondary buttons, neutral
  status pills, host bands, hover fills, muted bands.
- **Instrument White** (`foreground`): primary text.
- **Readout Grey** (`muted-foreground`; light 0.52 lightness, darker than shadcn's 0.556 so it keeps
  4.5:1 on muted bands): ids, timestamps, hosts, secondary text.
- **Hairline** (`border`, 10% white; `input` 15% white): every separation.
- **Terminal Black / Text / Cursor** (`terminal-black`, `terminal-text`, `terminal-cursor`): xterm's
  own palette, kept in both themes.

### Named Rules
**The Signal Rule.** A hue on screen is a reading. Emerald, sky, amber and red belong to a session's
state, violet and blue to a ticket's status, lime to the human's own action, teal to a project
group's heading. Never borrow one for
decoration, and never use a raw palette class for a state: go through the tokens.

**The One Fill Rule.** Amber is the only state colour that fills. Everything else that signals is
text on an outline or a faint tint, so "needs you" is always the loudest thing in the room.

**The Lime Is Not A State Rule.** Lime never means running, done or healthy. It means "this is what
you can do", and that is all.

## Typography

**Display Font:** none; the largest type is the 16px page title.
**Body Font:** the system sans (`ui-sans-serif, system-ui, sans-serif`).
**Label/Mono Font:** the system mono (`ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`)
for ticket ids and paths; the terminal uses `ui-monospace, "SF Mono", Menlo, Consolas, monospace` at
13px.

**Character:** Native and unadorned. The type is the platform's, so the app reads like a tool on
the machine rather than a website, and the mono marks what is an identifier.

### Hierarchy
- **Headline** (600, 16px, 1.5): the page's `h1` in its header: the instance name on the board,
  Settings, Services, Schedules.
- **Title** (600, 14px): section headings — a project, a column, a card's title, "Projects".
- **Body** (400, 14px, 1.43): everything readable. A ticket's title on a card is **Body Strong**
  (500, 14px, snug). Inputs are 16px on a phone (no iOS zoom), 14px from `md`.
- **Label** (500, 12px): pills, counts (with tabular figures), secondary lines, alerts.
- **Band** (600, 12px, 0.025em, uppercase): the host band only — the top tier above project
  headings. Uppercase appears nowhere else.
- **Mono ID** (400, 12px): ticket identifiers, in Readout Grey.

### Named Rules
**The Three Sizes Rule.** 12, 14 and 16px carry the whole app. Hierarchy comes from weight, colour
and position, not from size.

## Layout

Two layouts of one board, chosen by the board column's own width (container queries, so a docked
sidebar narrows it): below `@5xl` (64rem) the **list**, one section per project; from `@5xl` the
**desk**, a sticky Projects rail, then cross-project status columns Todo → In Progress → In Review,
the Backlog and ended sessions at the foot. Both are rendered; CSS picks one, so nothing measures
and nothing jumps.
Inside a column (and the Backlog, and the ended sessions) each project is a group headed by a Group
Teal band the group's width: a 14px semibold name and its count, 24px from the group above; a
capped group's "Show N more" sits indented under its own cards, never where a heading would.

- The board column caps at 120rem (`max-w-[120rem]`); Settings, Services and Schedules at 64rem
  (`max-w-5xl`).
- The session sidebar docks as an 18rem column from 1024px (it sets `--dock-width`, and modals
  centre on what is left); below that it is a left overlay sheet.
- Modals are bottom sheets below `sm` (640px) and centred dialogs from `sm`. From `lg` the ticket
  sheet is a non-modal 28rem inspector on the right edge; from `xl` the git commit sheet is a panel
  beside the graph.
- Spacing is Tailwind's 4px grid used tightly: 6–8px between items in a row, 12px card padding,
  16px page gutters. Every edge surface pays its safe-area inset (`--sat/--sar/--sab/--sal`).
- On coarse pointers, buttons, inputs and selects grow to 40px; phone header rows drop their gaps to
  fit 375px.

### Named Rules
**The Nothing Jumps Rule.** Order comes from things that do not change (creation time, project
name, priority), never from live state. A refetch never moves what the human is reading.

## Elevation & Depth

Flat at rest. Surfaces are separated by hairline borders and by the steps between Control Room
Black, Panel Grey and Raised Grey. Shadows exist only on what floats over the page — menus, selects,
sheets, dialogs, toasts — and a barely-there `shadow-xs` on outline buttons and inputs.

### Shadow Vocabulary
- **Hairline lift** (`box-shadow: 0 1px 2px 0 rgb(0 0 0 / 0.05)`): outline buttons and inputs only.
- **Menu** (`box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)`):
  dropdown menus and select popovers.
- **Overlay** (`box-shadow: 0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)`):
  sheets, dialogs, toasts.

### Named Rules
**The Borders Separate Rule.** A card is a border on Panel Grey, never a shadow. If two things need
telling apart, step the grey or draw a hairline.

## Shapes

Gently rounded, from one base radius of 10px (`--radius`): 8px for buttons and inputs, 10px for
ticket cards and plain dialogs, 14px for settings cards, the board's centred modals and a bottom
sheet's top corners, 6px for small inner pieces. A panel docked to an edge (the inspector, the
commit panel) is square, with a single hairline on its open side. Everything that is a
reading — state, status, label, count — is a full pill. Dots (8px circles) carry the waiting signal
and a label's Linear colour. Borders are 1px hairlines; a selected card adds a 2px lime ring, a
waiting one turns its border amber.

## Components

### Buttons
Precise and quiet: compact, medium weight, colour only where it means something.
- **Shape:** gently rounded (8px).
- **Primary:** Muddled Lime fill, lime-black text, 36px tall (40px on touch), 16px side padding.
  One per view: the action the view exists for.
- **Outline:** transparent with a hairline and a 30% input wash in dark; the usual secondary action.
- **Ghost:** no fill until hover (Raised Grey at 50%); toolbars, menus' triggers, icon buttons.
- **Waiting:** the toolbar's "N waiting" pill, Waiting Amber fill — the only filled signal button.
- **Destructive:** red, rare, and behind two taps (the second at least 300ms after the first, within
  a few seconds) wherever an action cannot be undone.
- **Focus:** a 3px ring in the lime `ring` at 50%. Disabled: 50% opacity.
- **Icon buttons** take their `aria-label` as their tooltip. Sizes run xs (24px), sm (32px), default
  (36px), lg (40px).

### Chips
- **State pill** (`StateBadge`): outline, the state's text tone ("Running", "Starting", "Idle" in
  Readout Grey, "Ended" in Readout Grey with a dashed outline). "Needs you" adds a 15% amber fill and a 50% amber border.
  An abnormal end is red with its reason. With peers the host follows, muted: `Running · mac`,
  and this machine is `here`.
- **Status pill** (`StatusBadge`): filled — violet In Review, blue In Progress (the `review` and
  `progress` tokens), Raised Grey otherwise. Filled so a status never reads as a label or a state.
- **Label pill:** outline, with Linear's colour as a dot inside.
- **Favourite chip:** lime when active; tapping the active one clears it.
- **Rail counts:** status-tinted pills with tabular figures in three fixed slots (Todo, In Progress,
  In Review), a muted `·` for none.
- **Task pill:** neutral outline with a glyph (spinner, check); only Failed is red.
- **Count badge** (Clean's worktrees): Raised Grey, 12px figures, never lime.
- **Banner:** Panel Grey with a hairline border; the warning tone on its icon only, never an amber fill.

### Cards / Containers
- **Ticket card:** 10px radius, Panel Grey, hairline border, 12px padding. A top row (priority
  bars, mono id linking to Linear; at its right the session's state pill, then an inline Done on
  In Review), the title in Body Strong clamped to three lines, then a wrap of status and label pills. Waiting: amber border. Selected: 2px lime ring. The whole body is one tap target.
- **Settings cards:** shadcn cards, 14px radius, 24px padding, title as a real `h2`.
- **Host band:** Raised Grey, 36px, uppercase Band type, sticky so the host is always on screen. No
  status dot (a dot always means a session); an offline peer is the band alone, dimmed.

### Inputs / Fields
- **Style:** hairline border, transparent (15% white wash in dark), 8px radius, 36px (40px on
  touch).
- **Focus:** border turns to the lime ring plus a 3px 50% ring. Invalid: destructive border and ring.
- **Search:** compact on the desk and widening while focused; an icon on the phone that opens the
  field in place of the chips.

### Navigation
- **Session sidebar:** sessions grouped by host band, then project, newest first, each row a link
  with its state dot. A project is a block: a 14px semibold heading with its count, no icon, its rows indented under it, a hairline between projects; docked 18rem from 1024px, an overlay sheet below.
- **Projects rail (desk):** project names that toggle the filter (selected: Lime Wash), counts,
  a waiting dot, and a ⋯ menu always in its own slot. Nothing appears on hover.
- **Command palette:** Cmd-K; live sessions with their state dots, then (once typed) tickets, then
  actions and pages. `?` lists every shortcut.
- **Board toolbar:** host, filters, the waiting pill (every host's), + Ticket, Session and a ⋮
  menu (Services, Schedules, Settings, shortcuts). Solid background, no blur. Below `sm` the
  actions move to a bar on the bottom edge.

### Terminal (signature)
The black well of the room: xterm at 13px system mono on Terminal Black, the same in both themes,
with a green cursor. Its ended panel is dark-scoped so its black matches. On touch, an accessory bar
and a composer sit under it.

## Do's and Don'ts

### Do:
- **Do** use the tokens (`text-success`, `text-info`, `text-warning`, `text-danger`, `bg-attention`)
  for every state; they hold 4.5:1 in both themes.
- **Do** keep one Muddled Lime primary action per view; everything else outline or ghost.
- **Do** separate surfaces with hairline borders and the three grey steps.
- **Do** keep type at 12 / 14 / 16px and build hierarchy with weight and colour.
- **Do** give every touch target 40px on coarse pointers and pay safe-area insets on every edge.
- **Do** put state in an outline pill, status in a filled pill, a label in an outline pill with a dot.

### Don't:
- **Don't** tint the neutrals towards mint or green; the greys stay achromatic.
- **Don't** use colour as decoration: no rainbow columns, a colour per project or tinted sections
  like a colourful kanban (the one Group Teal band that starts a project's group is a signal, not
  decoration).
- **Don't** add SaaS marketing gloss: gradients, glassmorphism, blurred backdrops as style, hero-sized
  type.
- **Don't** use lime for a state, or a state colour for an action.
- **Don't** put a coloured dot on anything that is not a session (or a label's Linear colour).
- **Don't** reveal actions on hover; every control is visible where it lives.
- **Don't** lift cards with shadows; shadows are for what floats.
