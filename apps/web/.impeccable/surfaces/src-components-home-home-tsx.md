---
version: 1
slug: "src-components-home-home-tsx"
primary_target: "src/components/workspace/Workspace.tsx"
related_targets: []
---

# Mojito workspace (Home, terminal, ticket)

- **Scope:** the whole web client; this surface is the workspace every session and ticket opens in.
- **Mode:** Operate. **Audience:** the one owner, at a wide desk and on a phone.
- **Job:** see whose move it is, answer, carry on; then start the next ticket.
- **Answers:** opens beside the list on the desktop; tickets grouped by project, no status columns; on the phone, replying is fastest.
- **Constraints:** nothing jumps (order by project, then creation), no action on hover, AA contrast in both themes, older and offline peers, iOS keyboard and safe areas, the manifest ids.

## Direction contract

- **THESIS:** One row per piece of work: a ticket and the agent on it are the same line. Refuses the board, where one ticket stood in three places.
- **OWN-WORLD:** The category standard played straight, alongside Linear and Superhuman: cool near-black (and its light twin), hairlines, Inter, one violet accent, 8px session dots, status drawn as ring glyphs, amber only for a blocked agent.
- **STORY:** The owner reads what each agent last said, answers in the row or in the terminal beside it, and launches the next ticket without leaving the list.
- **FIRST VIEWPORT:** 1440x900: a 13.5rem rail (pages, projects), a 25rem work list, the live terminal filling the rest; New ticket at the list's head. 390px: the list alone, each waiting agent with its reply field.
- **FORM:** the standing exit (the category standard), chosen by the owner over the roll; seed:5e447ef7f83fcb28.
- **FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
