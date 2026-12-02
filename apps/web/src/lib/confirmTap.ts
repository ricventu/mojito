/** A second tap within this of arming is a double-click's second half, not a confirmation. */
export const CONFIRM_MIN_MS = 300;

/**
 * What a tap on a two-tap action (a dev server's Stop, a schedule's Delete) does: arm it, confirm
 * it, or nothing — a double-click must not do what cannot be undone.
 */
export function confirmTap(armedAt: number | null, now: number): "arm" | "confirm" | "ignore" {
  if (armedAt === null) return "arm";
  return now - armedAt < CONFIRM_MIN_MS ? "ignore" : "confirm";
}
