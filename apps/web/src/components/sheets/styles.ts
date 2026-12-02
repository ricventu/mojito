/** A bottom sheet on a phone: rounded top, scrolls inside, pays the home-indicator inset itself. */
export const BOTTOM_SHEET_CLASS = "max-h-[92dvh] overflow-y-auto rounded-t-xl pb-[max(1rem,var(--sab))]";

/**
 * From `sm` up, turns a `side="bottom"` SheetContent into a dialog centred over the page's
 * column: beside a docked sidebar, not under it (`--dock-width`, index.css), and never wider
 * than what the sidebar leaves. It rises a little and fades instead of sliding up the screen.
 * Pure CSS, so a resize never remounts an open modal. The width cap (`sm:max-w-*`) and the
 * height are the caller's.
 */
export const CENTRED_ON_WIDE_CLASS = [
  "sm:inset-x-auto sm:bottom-auto sm:top-1/2 sm:left-[calc(var(--dock-width)+(100%-var(--dock-width))/2)]",
  "sm:w-[calc(100%-var(--dock-width)-2rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl sm:border",
  "sm:data-[state=open]:slide-in-from-bottom-2 sm:data-[state=open]:fade-in-0 sm:data-[state=open]:zoom-in-95 sm:data-[state=open]:duration-200",
  "sm:data-[state=closed]:slide-out-to-bottom-2 sm:data-[state=closed]:fade-out-0 sm:data-[state=closed]:zoom-out-95 sm:data-[state=closed]:duration-150",
].join(" ");

/** The board's modals: a bottom sheet on a phone, a centred dialog wider up. */
export const SHEET_CONTENT_CLASS = `${BOTTOM_SHEET_CLASS} ${CENTRED_ON_WIDE_CLASS} sm:max-h-[85dvh] sm:max-w-lg`;

/**
 * From `lg`, turns the board's ticket sheet into an inspector: a panel down the right edge, under
 * the toolbar (`--board-toolbar`, which `Toolbar` publishes), so the board stays in view and in
 * reach beside it (the sheet goes non-modal there). It slides in a little from the right, where
 * the centred dialog rose; each `sm:` placement of `CENTRED_ON_WIDE_CLASS` is undone here.
 */
export const INSPECTOR_ON_DESKTOP_CLASS = [
  "lg:top-[var(--board-toolbar,0px)] lg:right-0 lg:bottom-0 lg:left-auto lg:w-[28rem] lg:max-w-none lg:max-h-none",
  "lg:translate-x-0 lg:translate-y-0 lg:rounded-none lg:border-y-0 lg:border-r-0 lg:border-l lg:pb-[max(1rem,var(--sab))]",
  "lg:data-[state=open]:[--tw-enter-translate-y:0] lg:data-[state=open]:[--tw-enter-scale:1] lg:data-[state=open]:[--tw-enter-translate-x:1rem]",
  "lg:data-[state=closed]:[--tw-exit-translate-y:0] lg:data-[state=closed]:[--tw-exit-scale:1] lg:data-[state=closed]:[--tw-exit-translate-x:1rem]",
].join(" ");

/**
 * From `xl`, the git page's commit sheet as a panel down the right edge, `--commit-panel` wide
 * (index.css): the page pads its right by as much, so the graph stays whole beside it.
 */
export const COMMIT_PANEL_ON_WIDE_CLASS = [
  "xl:top-0 xl:right-0 xl:bottom-0 xl:left-auto xl:h-dvh xl:w-(--commit-panel) xl:max-w-none xl:pt-[var(--sat)]",
  "xl:translate-x-0 xl:translate-y-0 xl:rounded-none xl:border-y-0 xl:border-r-0 xl:border-l",
  "xl:data-[state=open]:[--tw-enter-translate-y:0] xl:data-[state=open]:[--tw-enter-scale:1] xl:data-[state=open]:[--tw-enter-translate-x:1rem]",
  "xl:data-[state=closed]:[--tw-exit-translate-y:0] xl:data-[state=closed]:[--tw-exit-scale:1] xl:data-[state=closed]:[--tw-exit-translate-x:1rem]",
].join(" ");
