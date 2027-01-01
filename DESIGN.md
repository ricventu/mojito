---
name: Mojito
description: The work list and the live terminals of one developer's coding agents; the category standard, played straight.
colors:
  # Dark theme (the default)
  background: "oklch(0.177 0.004 264.5)"
  rail: "oklch(0.157 0.004 264.5)"
  card: "oklch(0.209 0.006 271.1)"
  popover: "oklch(0.227 0.008 274.6)"
  muted: "oklch(0.257 0.009 276.7)"
  selection: "oklch(0.274 0.011 278.1)"
  foreground: "oklch(0.935 0.004 286.3)"
  muted-foreground: "oklch(0.721 0.013 281)"
  border: "oklch(1 0 0 / 9%)"
  input: "oklch(1 0 0 / 15%)"
  primary: "oklch(0.563 0.177 280.6)"
  primary-foreground: "oklch(1 0 0)"
  link: "oklch(0.758 0.112 285.1)"
  ring: "oklch(0.72 0.14 283)"
  attention: "oklch(0.769 0.188 70.08)"
  attention-foreground: "oklch(0.279 0.077 45.635)"
  success: "oklch(0.765 0.177 163.223)"
  info: "oklch(0.746 0.16 232.661)"
  warning: "oklch(0.879 0.169 91.605)"
  danger: "oklch(0.704 0.191 22.216)"
  destructive: "oklch(0.704 0.191 22.216)"
  review: "oklch(0.811 0.111 293.571)"
  review-fill: "oklch(0.606 0.25 292.717)"
  progress: "oklch(0.809 0.105 251.813)"
  progress-fill: "oklch(0.623 0.214 259.815)"
  # Light theme (attention and the two status fills are the same in both)
  background-light: "oklch(0.988 0.001 286.4)"
  rail-light: "oklch(0.968 0.003 286.3)"
  card-light: "oklch(1 0 0)"
  popover-light: "oklch(1 0 0)"
  muted-light: "oklch(0.956 0.004 286.3)"
  selection-light: "oklch(0.935 0.007 286.3)"
  foreground-light: "oklch(0.227 0.008 274.6)"
  muted-foreground-light: "oklch(0.488 0.016 281.2)"
  border-light: "oklch(0.92 0.007 286.3)"
  input-light: "oklch(0.87 0.009 286.3)"
  primary-light: "oklch(0.512 0.19 279.4)"
  link-light: "oklch(0.48 0.186 278.9)"
  ring-light: "oklch(0.56 0.19 279.4)"
  success-light: "oklch(0.48 0.112 165.612)"
  success-dot-light: "oklch(0.58 0.155 155)"
  info-light: "oklch(0.48 0.128 242.749)"
  warning-light: "oklch(0.51 0.145 48.998)"
  danger-light: "oklch(0.49 0.2 27.518)"
  destructive-light: "oklch(0.52 0.215 27.4)"
  review-light: "oklch(0.491 0.27 292.581)"
  progress-light: "oklch(0.488 0.243 264.376)"
  # The terminal, the same in both themes
  terminal-background: "#08090a"
  terminal-foreground: "#c9d1d9"
  terminal-cursor: "#5ce08a"
typography:
  headline:
    fontFamily: "Inter Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.375
  title:
    fontFamily: "Inter Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 600
    lineHeight: 1.54
  body:
    fontFamily: "Inter Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.54
  body-touch:
    fontFamily: "Inter Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
  label:
    fontFamily: "Inter Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.33
  code:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.33
  terminal:
    fontFamily: "ui-monospace, SF Mono, Menlo, Consolas, monospace"
    fontSize: "13px"
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  full: "9999px"
spacing:
  hair: "1px"
  row-y: "6px"
  row-x: "10px"
  gutter: "16px"
  group: "16px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    height: "32px"
    padding: "0 10px"
  button-ghost:
    textColor: "{colors.muted-foreground}"
    rounded: "{rounded.md}"
    height: "32px"
    padding: "0 10px"
  button-ghost-hover:
    backgroundColor: "{colors.muted}"
    textColor: "{colors.foreground}"
  button-secondary:
    backgroundColor: "{colors.muted}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.md}"
    height: "32px"
  input:
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    height: "36px"
    padding: "4px 12px"
  rail-item:
    textColor: "{colors.muted-foreground}"
    rounded: "{rounded.md}"
    height: "32px"
    padding: "0 8px"
  rail-item-current:
    backgroundColor: "{colors.selection}"
    textColor: "{colors.foreground}"
  work-row:
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "6px 10px"
  work-row-current:
    backgroundColor: "{colors.selection}"
  badge-needs-you:
    backgroundColor: "{colors.attention}"
    textColor: "{colors.attention-foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.full}"
    padding: "2px 8px"
  terminal:
    backgroundColor: "{colors.terminal-background}"
    textColor: "{colors.terminal-foreground}"
    typography: "{typography.terminal}"
---

# Design System: Mojito

## Overview

**Creative North Star: "The Usual"**

The owner was offered bolder worlds and chose the category standard, with Linear and Superhuman as the craft bar. So nothing here is meant to be noticed as style: a quiet dark app and its light twin, cool greys a step apart, hairlines, Inter, one violet accent. Quality shows in alignment, in contrast that holds, and in nothing moving under the reader.

The app is a rail, a list and a detail. The list holds one row per piece of work: a ticket and the agent on it are the same line. What is open, a live terminal or a ticket, fills the rest of the window, and the list stays where it was. On a phone the list is the page, and a finished turn is answered in its row.

Rejected by the owner: the kanban board and its status columns.

**Key Characteristics:**
- Dark by default, light by choice; text keeps 4.5:1 in both, and a test holds the tokens to it.
- One violet accent for what the human does; state and status have colours of their own.
- Small, even type: 12 and 13px at a desk, 12 and 14px on a phone or a touch screen.
- Flat panes parted by hairlines; only what floats has a real shadow.
- The terminal is its own near-black in either theme.

## Colors

Cool greys with a trace of violet, one violet accent, and a small set of signal colours that each mean one thing. All are tokens in `apps/web/src/index.css`, but the terminal's three, which xterm takes from `apps/web/src/lib/terminal/terminalOptions.ts`.

### Primary
- **Violet** (`primary`): a fill under white text, for the primary action, a switch that is on, and the highlighted branch in the git graph. Text selection is its 35% tint.
- **Violet ink** (`link`): violet as text, and the caret. `primary` is never text: it does not keep 4.5:1 on every ground.
- **Violet ring** (`ring`): keyboard focus; solid in light, 60% in dark (`--focus`).

### Secondary
- **Waiting amber** (`attention`): a blocked agent, as a dot, a pill or a count. The same in both themes, always under its own dark brown text.

### Tertiary
- **Session tones** (`success` Working, `info` Starting, `danger` an abnormal end): text tones, also used for a diff's lines and a service that runs or fails. In light the working dot has a brighter green of its own (`success-dot`), since the text green read as black.
- **Caution** (`warning`): the icon of a notice, an expired login, a disk nearly full, a blocked agent's question in the terminal header. Never a fill behind text.
- **Ticket status** (`review` In Review, `progress` In Progress): the ring glyph, and the status pill on a ticket's page over a tint of its `-fill` (15% in light, 25% in dark). Every other status is neutral.
- **Label dots**: a Linear label's own colour, a 6px dot beside neutral text.
- **Graph lanes** (`--graph-0` to `--graph-7`): eight hues, for git graph lines only.

### Neutral
- **Ground steps**: `rail` under `background`, then `card`, `popover`, `muted`, `selection`. In light the cards and popovers are white over a grey page.
- **Ink** (`foreground`) and **quiet ink** (`muted-foreground`): text, and text that is secondary.
- **Hairline** (`border`) and **field line** (`input`).

### Named Rules
**The Violet Is Not A State Rule.** Violet says what the human can do or where the keyboard is. It never says how a session is doing.

**The Amber Rule.** The amber fill belongs to a blocked agent alone. A notice, a failure or a full disk never wears it.

**The Ring And Dot Rule.** A ticket's status is a ring, a session's state a solid dot. They differ in shape before they differ in colour.

**The Selection Is Grey Rule.** What is open or current is a neutral fill (`selection`), with no side bar and no accent.

## Typography

**Body Font:** Inter Variable, served with the app in its Latin faces only, with `cv11` and `ss03` on; `ui-sans-serif, system-ui` behind it.
**Mono Font:** the system's (`ui-monospace`), for paths, hashes, branches, ports, code and the terminal.

There is no display type. Hierarchy comes from weight, ink and position more than from size.

### Hierarchy
- **Headline** (600, 20px, 1.375, at most 34ch): a ticket's title on its own page, the largest type in the app.
- **Title** (600, 13px; a page's or the brand's name is 16px below 1024px): a page, a project, a host.
- **Body** (400, 13px on a desk): messages, rows, fields. A session's name is 500. Read at 14px on a phone or any touch screen; fields typed into there are 16px, or iOS zooms the page.
- **Label** (500, 12px): pills, counts, times, labels, the rail's "Projects". Numbers use tabular figures.
- **Code** (400, 12px) and **Terminal** (13px).

### Named Rules
**The Desk Reads Denser Rule.** Body drops from 14 to 13px only from 1024px with a fine pointer. It is one token (`--text-sm`), never a per-component size.

**The Sentence Case Rule.** Headings and labels are sentence case, without tracking or capitals.

## Layout

Three columns from 1024px: the rail (`--rail-width`), the work list (`--list-width`), the detail from `--dock-width` to the right edge. Each scrolls by itself.

| Window | Rail | Work list |
|---|---|---|
| below 1024px | none; its pages are a menu | the whole page |
| 1024px | 3.5rem, icons with tooltips | 21rem |
| 1280px | 13.5rem, with names and projects | 22rem |
| 1440px | 13.5rem | 25rem |

- The list can be hidden beside a terminal, and only there. Every column has a 48px header on one line (56px below 1024px).
- The other pages keep the rail and centre their content: 64rem for Services, Schedules, Settings, the git graph and a ticket; 80rem for Docs, its text at most 48rem.
- A ticket's page puts its Launch form in a 17rem column beside the description from 48rem of its own width; narrower, under it.
- Row rhythm: a 14px mark column, a 10px gap, then text, so every row's text starts on the same line. Rows are 1px apart on a desk; session rows 6px apart below 1024px. A group ends with 16px of space, not with a rule.
- Sheets are bottom sheets below 640px and dialogs from there, centred on what the columns leave.
- Touch: controls are 40px tall on a coarse pointer. Every surface at an edge pays its safe-area inset.

### Named Rules
**The One Row Rule.** A piece of work has one row. A ticket with an agent on it is the agent's row, never a second one.

**The Nothing Jumps Rule.** Rows are ordered by project, then agents by creation, then tickets by status, priority and number. A session's state never reorders them; a count or a button leads to the one that waits.

**The Always There Rule.** An action is visible where it lives. Hover may tint it, never reveal it.

## Elevation & Depth

Depth is tonal: the rail a shade under the page, panels and floating surfaces a step above it, hairlines between panes. Inside a card, sheet or dialog `--background` becomes the card's grey, so nested surfaces stay on their own ground.

### Shadow Vocabulary
- **Field** (`0 1px 2px 0 rgb(0 0 0 / 0.05)`): outline buttons, inputs, selects, switches.
- **Card** (`0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)`): the cards of Settings.
- **Menu** (`0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)`): dropdowns and selects.
- **Overlay** (`0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)`): sheets and dialogs, over a 50% black scrim.

Motion is brief and carries a change of state: 150ms for colour on rows and buttons, 200ms for a dot's colour and a dialog's rise. Below 1024px a terminal slides in over the list (260ms) and away (220ms), both on `cubic-bezier(0.22, 1, 0.36, 1)`. With reduced motion, overlays only fade and the slide is gone.

## Shapes

Gently rounded and consistent: 6px for controls and rows, 8px for notices, toasts and command dialogs, 12px for cards and sheets, full round for pills, dots and counts. 4px is for small chips and keys. Borders are 1px; a dashed one marks a tag in the git graph.

Two marks carry meaning:
- **Status ring**: 14px, 1.5px stroke. Dashed for Backlog, empty for Todo and custom statuses, half filled In Progress, 78% filled In Review.
- **State dot**: 8px, solid. Working adds a 2px halo at 30%, so it differs from Your turn in shape too.

## Components

### Buttons
Plain and compact; violet only for what the pane is for.
- **Shape:** 6px corners; 32px tall in headers, 36px in forms, 24px in a row; on a coarse pointer 40px, the 24px one 32px.
- **Primary:** violet fill, white text; 90% on hover. New ticket, Launch, Save, and Send once there is something to send.
- **Ghost:** quiet ink, `muted` on hover. The default for headers, rows and icons.
- **Outline / Secondary:** a hairline field, or a `muted` fill, for the second choice and for a picked filter or favourite.
- **Destructive:** red fill, only on the second tap or in the dialog that confirms.
- **Focus:** a 3px ring in `--focus`. Rows use a 2px outline inside their edge instead, so it is not clipped. Disabled is 50% opacity.
- An icon alone has an accessible name, which is also its tooltip.

### Chips and badges
- **State** (`StateBadge`): Working and Your turn are the dot alone, named for a screen reader; Starting, Shell and an end are a word; Needs you is the one filled pill.
- **Status pill** (`StatusBadge`): on a ticket's page, where it is also the control that changes it.
- **Filter chip:** secondary, 24px, with ×. **Favourite:** a star, filled when active, on a `muted` ground.

### Cards
Used for settings sections, notices, and lists that stand apart (ended sessions, created tickets): `card` ground, hairline. Work is rows, not cards. A notice is neutral with the caution tone on its icon only.

### Inputs
A hairline field over a faint fill in dark, transparent in light; 6px corners, 36px tall. Focus turns the border violet and adds the ring; an invalid one is red.

### Navigation
- **Rail:** 32px lines, a 16px icon and a name in quiet ink; the current one has the grey selection and medium weight. Home carries the amber count of waiting agents, which opens the one waiting longest. Below the pages, the projects, each narrowing the list.
- **List header:** titled by what the list shows: the lit favourite's name, the project picked, "2 projects", else "All projects"; never "Home", which the rail beside it says. Then search, filter and hide as icons, and New ticket in violet; New session joins them from 1440px, under which the title needs its room. Below 1024px the machine's name stands in the title's place.
- **Page header:** one row on the page's own ground with a hairline under it: title, actions, and below 1024px Back, the waiting pill and the pages menu.

### Work row
The signature component.
- **Session:** dot, ticket id in quiet ink, title in medium, the time at the right, then what the agent last said: ink when it waits for the human, quiet while it works. All of the row opens the terminal. Reply is a button at a desk, a field that is always there below 1024px.
- **Ticket:** ring, id, title in regular weight with its priority mark, label dots. Done stands on the row In Review.
- **States:** hover is a 60% `muted` tint; open is the grey selection.

### Terminal
Near-black to its edges in both themes, 13px system mono, under the same 48px header as the list. The panel that replaces it when a session ends keeps that black and the dark tokens.

## Do's and Don'ts

### Do:
- **Do** use the tokens of `index.css` for every colour, in both themes; a new text pair keeps 4.5:1, a dot or a focus ring 3:1.
- **Do** keep one violet fill per pane.
- **Do** write violet text with `link`, and violet fills with `primary`.
- **Do** mark a ticket's status with the ring and a session's state with the dot.
- **Do** show an open or current row with the `selection` fill.
- **Do** keep a row's text on the shared left line, after the 14px mark column.
- **Do** use `ring-focus` for keyboard focus; `ring-ring/50` is too faint in light, and a test refuses it.
- **Do** keep the terminal `#08090a` in both themes.

### Don't:
- **Don't** use violet for a state, or a state's colour for an action.
- **Don't** fill anything with amber but a blocked agent's dot, pill or count.
- **Don't** mark selection with a coloured side bar or an accent tint.
- **Don't** bring back the board: no status columns, no second place for the same ticket.
- **Don't** reorder rows by state, or move what is being read.
- **Don't** reveal an action on hover.
- **Don't** put a shadow on a row or a pane; shadows are for fields, cards and what floats.
