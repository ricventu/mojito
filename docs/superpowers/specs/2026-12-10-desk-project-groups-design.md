# Project groups on the desk (RIC-649)

## Why

On the desk a status column (Todo, In Progress, In Review) groups its tickets by project, but the
boundary between two groups did not read at a glance: the project name was a small grey label
(`SUBHEADING`), groups were 12 px apart against 8 px between cards, and a capped group's "Show 7
more" — the same small grey text — sat right above the next project's name, so the end of one group
and the start of the next looked like two equal grey lines.

## Goals / non-goals

- A group's start and end are plain at a glance, in every desk column, the Backlog and the desk's
  ended sessions (all three group by project).
- Non-goal: the phone list (one `ProjectSection` per project, already headed by its own header).
- Anti-goal: heavier surfaces — no box per group inside the already tinted column.

## Approaches

1. **Stronger heading and a clear gap** (picked): the project name in the foreground colour,
   semibold, with its count and a hairline rule to the column's edge; ~24 px between groups;
   "Show N more" inside its group, indented under the cards, so it never reads as a heading.
2. A tinted box per group: unmistakable, but a box in a box in a tinted column, narrower cards.
3. Sticky project headings: helps long scrolls only, not the glance; fiddly with page scroll.

## Design

- `ProjectGroupHeading` (`components/board`): `<name> <count> ───` — name `text-sm font-semibold`
  (truncates), count muted `tabular-nums`, then an `aria-hidden` `h-px flex-1 bg-border` rule. The
  count is the group's whole size (a capped group says how many it holds).
- Desk columns: groups in their own flex column with `gap-6`; the status heading keeps its 12 px
  above the first group. "Show N more" stays the same button, indented to the cards' text (`px-3`),
  inside the group.
- Backlog and the desk's ended sessions: the same heading and `gap-6` between project groups.
- `SUBHEADING` goes (no use left).

## Follow-up: a colour (same day)

The human asked for the heading in a colour, one for every project, not grey. All existing hues carry
a meaning (state, status, action), so teal (hue 195, between emerald and sky) and rose (350) were
rendered; teal was picked as the calmer one beside the cards' pills. The heading became a band the
group's width — `bg-group-fill/15` (`/20` dark), name and count in `text-group` — and the hairline
rule went (the band already spans the width). New tokens `--group`/`--group-fill`; contrast 5.0:1
light, 8.9:1 dark (the count at full opacity: at 80% it fell to 3.5:1 in light). DESIGN.md names it
Group Teal and its Don't now forbids a colour *per* project instead of any coloured header.
