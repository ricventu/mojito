/**
 * Which way the next page change moves on a phone (`index.css`): a session slides in over the list, Home
 * slides it away. Set by the link itself, before the browser takes its snapshots.
 */
export function slide(direction: "in" | "out"): void {
  document.documentElement.dataset.slide = direction;
}
