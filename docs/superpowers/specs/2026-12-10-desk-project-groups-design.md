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
