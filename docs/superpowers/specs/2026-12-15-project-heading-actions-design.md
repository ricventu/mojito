# A project's actions on its own heading

Date: 2026-12-15. Size: a small change, web app only.

## Why

Git graph, Docs, Pull, Push and Commands showed only with exactly one project picked, at the far
right of the project line. With "All projects", Home's usual view, there was no way to them.

## What

```
All projects   Factorybook 11   Weflo 11   7 with nothing open ⌄

(Todo) 22
──────────────────────────────────────────────────────────────
Factorybook 11        Git graph  Pull  Push  Clean 3  More ⌄
[ RIC-627 … ]
```

- Every project heading over tickets carries its actions, by name: each status, and the Backlog.
  A project with tickets in several statuses has them under each.
- Docs is in the menu and Clean out of it, by the human's choice while this was being built. Clean keeps its
  count of linked worktrees; the menu, now Docs, the other commands and Manage commands, is "More".
- Where the heading is too narrow for the words, and on a phone, they are one "Actions" menu with the
  same names in the same order.
- With one project picked there are no headings: the actions stay on the project line, as before.
  That is also the way to a project with nothing open.
- The ended sessions' headings stay plain.

## Approaches

- **A. On the heading. Picked by the human.** Acts on a project without picking it; the actions repeat
  once per status.
- **B. On the project line, right after the picked name.** Smaller, but still needs a pick, and the
  other names shift at each one.

## How

- `components/home/ProjectActions.tsx` (new): the buttons, for both places, and the heading's menu.
  The heading is a container and CSS picks words or menu: nothing is measured.
- `useGitSync`: the same project's buttons are now on screen several times, so what runs is read from the
  mutation cache (`gitSyncKey`): a Pull disables every copy, not only the one tapped.
- `hooks/useProjectCommands.ts` (new, for `CommandsMenu`): the commands with Clean apart
  (`splitCommands`), and the worktree count, one query per project however many buttons show it.
- `Tickets` holds the run sheet: a poll that moves a group's last ticket must not close it.

## Changed on 2026-12-16, by the human

The row is icons alone, each named by its tooltip: New ticket, New session, Git graph, Pull, Clean with its
count, More. The menus keep icon and name. Push moved into More; New ticket and New session are new, and
start on the heading's project.
