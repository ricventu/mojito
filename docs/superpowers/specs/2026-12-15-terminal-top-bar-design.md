# The top bar on the terminal page

Approved 2026-12-15. Reverses one point of `2026-12-15-sessions-first-home-design.md` (section 4,
"It has no top bar").

## Why

The terminal is the only page without the top bar. Services, Schedules, Settings and the menu of the
other machines cannot be reached by name from it, and it does not look like the other pages.

## Goals

- From 1024px up, the terminal page starts with the same `TopBar` as every other page.
- Nothing is offered twice on the screen.

## Non-goals

- No change below 1024px: a second bar would take too much of a phone's terminal, in landscape above
  all. The terminal header there already has Home, and New ticket and New session in its menu.
- No change to the bar on the other pages.

## Anti-goals

- The pty resized more than once when the page opens.
- The bar taking height while the iOS keyboard is up.

## Approaches

- **A. The shared bar at full width, the sidebar and the terminal under it.** Picked: the bar is in the
  same place on every page. It costs about 50px of height, some three terminal rows.
- B. One row merging the bar and the terminal header. Page names, session title and session actions do
  not fit together, and the bar would differ from the other pages'.
- C. The bar only to the right of the sidebar. It saves no height, and the bar shifts sideways from one
  page to the next.

## Design

```
┌───────────────────────────────────────────────────────────────────────┐
│ Mojito mac ▾  Home Services Schedules Settings   2 waiting [+ New ticket] [New session]
├──────────────┬────────────────────────────────────────────────────────┤
│ Sessions Hide│ RIC-12 Fix the…  · mojito, mac   Your turn  Notes Git Docs
│ ● RIC-12     ├────────────────────────────────────────────────────────┤
│ ● clean      │ terminal                                               │
└──────────────┴────────────────────────────────────────────────────────┘
```

- **When:** from 1024px (the sidebar's own threshold), whether the sidebar is shown or hidden, on live
  and ended terminals, and never while the iOS keyboard is up.
- **Placement:** full width, at the top. The sidebar and the terminal start at its bottom edge. The bar
  then pays the top inset, and they no longer do.
- **New ticket / New session:** the bar's, preselecting the session's project and host. They leave the
  terminal header and the sidebar's foot.
- **Home:** the header's Home button goes where the bar is shown. The bar's Home link, on this page,
  returns to Home with the last ticket filters (`boardHref`), as that button did.
- **"N waiting":** on this page it leaves out the session on screen, in the count and as its target.
- **Sessions:** the button that shows a hidden sidebar stays in the terminal header.
- **Below 1024px:** the header is as today, with Home and its amber dot, and More.

## Left to the builder

How the page reserves the bar's height, as long as the terminal is fitted once on load; whether the
pill's link pushes or replaces the history entry (a sidebar pick replaces it).
