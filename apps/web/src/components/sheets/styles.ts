/** A bottom sheet on a phone: rounded top, scrolls inside, pays the home-indicator inset itself. */
export const BOTTOM_SHEET_CLASS = "max-h-[92dvh] overflow-y-auto rounded-t-xl pb-[max(1rem,var(--sab))]";

/**
 * From `sm` up, turns a `side="bottom"` SheetContent into a dialog centred over the page's
 * column: beside the rail and the work list, not under them (`--dock-width`, index.css), and never wider
 * than what they leave. It rises a little and fades instead of sliding up the screen.
 * Pure CSS, so a resize never remounts an open modal. The width cap (`sm:max-w-*`) and the
 * height are the caller's.
 */
export const CENTRED_ON_WIDE_CLASS = [
  "sm:inset-x-auto sm:bottom-auto sm:top-1/2 sm:left-[calc(var(--dock-width)+(100%-var(--dock-width))/2)]",
  "sm:w-[calc(100%-var(--dock-width)-2rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl sm:border",
  "sm:data-[state=open]:slide-in-from-bottom-2 sm:data-[state=open]:fade-in-0 sm:data-[state=open]:zoom-in-95 sm:data-[state=open]:duration-200",
  "sm:data-[state=closed]:slide-out-to-bottom-2 sm:data-[state=closed]:fade-out-0 sm:data-[state=closed]:zoom-out-95 sm:data-[state=closed]:duration-150",
].join(" ");

/** The app's modals: a bottom sheet on a phone, a centred dialog wider up. */
export const SHEET_CONTENT_CLASS = `${BOTTOM_SHEET_CLASS} ${CENTRED_ON_WIDE_CLASS} sm:max-h-[85dvh] sm:max-w-lg`;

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
