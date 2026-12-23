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
  background-light: "oklch(0.975 0 0)"
  surface-light: "oklch(1 0 0)"
  foreground-light: "oklch(0.145 0 0)"
  surface-raised-light: "oklch(0.94 0 0)"
  muted-foreground-light: "oklch(0.49 0 0)"
  border-light: "oklch(0.89 0 0)"
  input-light: "oklch(0.84 0 0)"
  primary-light: "oklch(0.495 0.143 135)"
  primary-foreground-light: "oklch(0.99 0.01 130)"
  ring-light: "oklch(0.6 0.16 132)"
  selection-light: "oklch(0.93 0.05 135)"
  state-running-light: "oklch(0.48 0.112 165.612)"
  state-starting-light: "oklch(0.48 0.128 242.749)"
  state-warning-light: "oklch(0.51 0.145 48.998)"
  state-danger-light: "oklch(0.49 0.2 27.518)"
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
display type. The desktop is where it is designed; the phone has all of it. Home reads in one order
on every screen: the active sessions, then each project. The wide screen (a sessions column, status
columns) and the phone (one list, 40px touch targets, safe-area insets paid by every
edge surface) are two layouts of the same room, both drawn and chosen by CSS. Controls are precise,
quiet and named: low contrast at rest, exact alignment, a word on every page and action that has room
for one, nothing appearing on hover. The terminal is a black well inside the room, the same black
in either theme.

Confirmed rejections: greys tinted towards mint or green (tried 2026-12, read as too green);
colourful kanban where colour decorates rather than reports; SaaS marketing gloss (gradients,
glass, hero-sized type).

**Key Characteristics:**
- Dark first, light available; both keep 4.5:1 text contrast.
- Achromatic neutrals; one lime accent; state colours that only ever mean a state.
- Flat surfaces separated by borders and grey steps; shadows only on what floats.
- Small, even type: 12 / 14 / 16px, system sans and system mono.
- A session's state is a coloured word; status and labels are pills, told apart by fill versus outline.

## Colors

A neutral grey room with one lime accent and a strict, small vocabulary of signal colours.

### Primary
- **Muddled Lime** (`primary`; light theme `primary-light`, deepened to read on white): the one
  accent. The primary action of a view (New ticket, Launch, Save, Run), the focus ring (`ring`), an
  active favourite chip, an on switch, and the pale **Lime Wash** (`selection`) behind a selected
  row (the picked project, the open document). Its foreground is a deep lime-black, not
  white.

### Secondary
- **Waiting Amber** (`attention`, with `attention-foreground`): the one signal that is allowed to be
  a fill. The "Needs you" pill, the top bar's "N waiting" pill, the dot on the terminal's Home button,
  the border of a waiting row or card. Its text tone is `state-warning`.

### Tertiary
- **Session state tones**, text colours that keep 4.5:1 on the card:
  **Running Emerald** (`state-running`), **Starting Sky** (`state-starting`), **Warning Ochre**
  (`state-warning`, the text of the question a session asks), **Fault Red** (`state-danger`: an ended
  session that was killed, lost or out of memory; also deletions in a diff).
- **Ticket status tints**, filled pills: **Review Violet** (`status-in-review`, on a 25% violet fill
  in dark, 15% in light) and **Progress Blue** (`status-in-progress`, same treatment). Todo, Backlog
  and any custom status stay neutral grey.
- **Git lanes**: eight far-apart hues (`--graph-0` … `--graph-7` in `index.css`), used only for the
  git graph's branch lines, lighter in the dark theme.
- **Linear label dots**: a label's own `#rrggbb` from Linear, only as a 8px dot inside an outline
  pill.

### Neutral
- **Control Room Black** (`background`; light: a pale grey, `background-light`): the page. In both themes
  what stands on it is lighter than it.
- **Panel Grey** (`surface`; light: white): cards, popovers, sheets and dialogs. The docked sidebar is the page's ground.
- **Raised Grey** (`surface-raised`; light `surface-raised-light`): secondary buttons, neutral
  status pills, host bands, hover fills, muted bands.
- **Instrument White** (`foreground`): primary text.
- **Readout Grey** (`muted-foreground`; light 0.49 lightness, darker than shadcn's 0.556 so it keeps
  4.5:1 on muted bands): ids, timestamps, hosts, secondary text.
- **Hairline** (`border`, 10% white; `input` 15% white): every separation.
- **Terminal Black / Text / Cursor** (`terminal-black`, `terminal-text`, `terminal-cursor`): xterm's
  own palette, kept in both themes.

### Named Rules
**The Signal Rule.** A hue on screen is a reading. Emerald, sky, amber and red belong to a session's
state, violet and blue to a ticket's status, lime to the human's own action. Never borrow one for
decoration, and never use a raw palette class for a state: go through the tokens.

**The One Fill Rule.** Amber is the only state colour that fills. Every other state is
a coloured word, so "needs you" is always the loudest thing in the room.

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
- **Headline** (600, 16px, 1.5): the page's `h1` in its header (Settings, Services,
  Schedules), and Home's two headings, Active sessions and Projects, and
  each project's name over its block.
- **Title** (600, 14px): section headings — a project in the sessions column, a card's title.
- **Body** (400, 14px, 1.43): everything readable. A ticket's title on a card is **Body Strong**
  (500, 14px, snug). Inputs are 16px on a phone (no iOS zoom), 14px from `md`.
- **Label** (500, 12px): pills, counts (with tabular figures), secondary lines, alerts.
- **Band** (600, 12px, 0.025em, uppercase): the host band of Services and Schedules only.
  Uppercase appears nowhere else.
- **Mono ID** (400, 12px): ticket identifiers, in Readout Grey.

### Named Rules
**The Three Sizes Rule.** 12, 14 and 16px carry the whole app. Hierarchy comes from weight, colour
and position, not from size.

## Layout

Home has the **active sessions** down its left edge, an 18rem column always in view on the desktop, and the
**projects** beside it, one block under the other, each with all that is its own. A block opens with a hairline
and the project's 16px semibold name, which stays under the top bar while the block scrolls, its actions at the
right edge. Its layout follows its own width (container queries): from 60rem its sessions are a first column
(15rem) and Todo → In Progress → In Review stand beside it, of equal widths, lined up from one project to the
next; from 48rem the sessions go on top; below it everything is one list, In Review first. Both are
rendered; CSS picks one, so nothing measures and nothing jumps. Each status has its heading over a hairline.
A project with no active ticket is one line. Ended sessions and the backlog wait closed, one line each. Under
1024px the active sessions are the first part of the page.

- What stands beside Home's sessions caps at 120rem (`max-w-[120rem]`); Settings, Services and Schedules at 64rem
  (`max-w-5xl`).
- The sessions column is the same one on Home and beside a terminal, 18rem from 1024px
  (it sets `--dock-width`, and modals centre on what is left): opening a session moves nothing.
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
ticket cards and plain dialogs, 14px for settings cards, centred modals and a bottom
sheet's top corners, 6px for small inner pieces. A panel docked to an edge (the inspector, the
commit panel) is square, with a single hairline on its open side. Status, labels and the
"Needs you" state are full pills. Dots (8px circles) carry the waiting signal
and a label's Linear colour. Borders are 1px hairlines; a selected card adds a 2px lime ring, a
waiting one turns its border amber.

## Components

### Buttons
Precise and quiet: compact, medium weight, colour only where it means something.
- **Shape:** gently rounded (8px).
- **Primary:** Muddled Lime fill, lime-black text, 36px tall (40px on touch), 16px side padding.
  One per view: the action the view exists for.
- **Outline:** transparent with a hairline and a 30% input wash in dark; the usual secondary action.
- **Ghost:** no fill until hover (Raised Grey at 50%); a project's and a terminal's named actions,
  menus' triggers, icon buttons.
- **Waiting:** the top bar's "N waiting" pill, Waiting Amber fill — the only filled signal button.
- **Destructive:** red, rare, and behind two taps (the second at least 300ms after the first, within
  a few seconds) wherever an action cannot be undone.
- **Focus:** a 3px ring in the `focus` token: the lime `ring` at 50% in dark, solid in light, where half
  strength was 1.8:1. Never `ring-ring/50`. Disabled: 50% opacity.
- **Icon buttons** take their `aria-label` as their tooltip. Sizes run xs (24px), sm (32px), default
  (36px), lg (40px).

### Chips
- **State word** (`StateBadge`): no border — outlined, every state read as a button. "Working" in
  emerald, "Starting" in sky, "Your turn" in Instrument White, "Shell" and "Ended" in Readout Grey, an
  abnormal end in red with its reason. Only "Needs you" is a pill: solid Waiting Amber, dark text. The
  words are the human's side of it: what the session is doing, or whose move it is.
- **Status pill** (`StatusBadge`): filled — violet In Review, blue In Progress (the `review` and
  `progress` tokens), Raised Grey otherwise. Filled so a status never reads as a label or a state.
- **Label pill:** outline, with Linear's colour as a dot inside.
- **Favourite chip:** lime when active; tapping the active one clears it.
- **Project name** (`ProjectLine`): plain text with its count, Readout Grey; Lime Wash when picked.
- **Task pill:** neutral outline with a glyph (spinner, check); only Failed is red.
- **Banner:** Panel Grey with a hairline border; the warning tone on its icon only, never an amber fill.

### Cards / Containers
- **Ticket card:** 10px radius, Panel Grey, hairline border, 12px padding. A top row (priority
  bars, mono id linking to Linear; at its right the session's state word, then an inline Done on
  In Review), the title in Body Strong clamped to three lines, then a wrap of label pills: its column or
  heading says the status. Waiting: amber border. Selected: 2px lime ring. The whole body is one tap
  target; its focus ring goes around the whole card.
- **Session row** (the sessions column): one link, 8px padding, under its project's and machine's names. State dot,
  name in Body Strong with the state word at its right, the end of claude's last message (muted while it works,
  Warning Ochre when it is the question it is blocked on), "since". Waiting: a 1px amber ring inside the row.
- **Project block** (Home): no box, no fill; a hairline and a sticky heading on Control Room Black. The heading:
  a fold, the name (a tap shows the project alone), its count, its actions as icons. Folded, it also counts its
  sessions, with an amber dot when one waits. Its sessions are one compact line each.
- **Settings cards:** shadcn cards, 14px radius, 24px padding, title as a real `h2`.
- **Host band** (Services, Schedules): Raised Grey, 36px, uppercase Band type, sticky so the host is
  always on screen. No
  status dot (a dot always means a session); an offline peer is the band alone, dimmed.

### Inputs / Fields
- **Style:** hairline border, transparent (15% white wash in dark), 8px radius, 36px (40px on
  touch).
- **Focus:** border turns to the lime ring plus the 3px `focus` ring. Invalid: destructive border and ring.
- **Search:** compact on a wide screen and widening while focused; an icon on the phone that opens the
  field in place of the chips.

### Navigation
- **Top bar:** Mojito and this machine's name (a menu of the others), the pages by icon and name, the current
  one on Raised Grey, then the waiting pill, New ticket (lime) and New session. Solid background, no
  blur. Where the names do not fit they fold into one Menu; on a phone Home's two actions sit in a bar on
  the bottom edge.
- **Project line:** All projects, then each project with open tickets, then a menu of the rest. A
  project's actions are on its block's heading, never here. Nothing appears on hover.
- **Sessions column** (Home and the terminal): active sessions by project, newest first, in session rows; a project
  is a 14px semibold heading, a hairline between projects. Beside a terminal the open session is a filled row
  with a neutral bar on its left edge.
- **Command palette:** Cmd-K; live sessions with their state dots, then (once typed) tickets, then
  actions and pages. `?` lists every shortcut.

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
- **Do** say state with a coloured word (a pill for "Needs you" alone), status with a filled pill, a label
  with an outline pill and a dot.

### Don't:
- **Don't** tint the neutrals towards mint or green; the greys stay achromatic.
- **Don't** use colour as decoration: no rainbow columns, a colour per project or tinted sections
  like a colourful kanban.
- **Don't** add SaaS marketing gloss: gradients, glassmorphism, blurred backdrops as style, hero-sized
  type.
- **Don't** use lime for a state, or a state colour for an action.
- **Don't** put a coloured dot on anything that is not a session (or a label's Linear colour).
- **Don't** reveal actions on hover; every control is visible where it lives.
- **Don't** lift cards with shadows; shadows are for what floats.
