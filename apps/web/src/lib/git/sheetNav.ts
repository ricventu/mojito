// Closing the commit sheet lands on the graph, whichever view of the sheet is open, and never
// leaves the app. The diff is a section of the sheet, not an entry of its own, so one step back
// is always the graph; the tab's first entry is replaced with the graph instead.
// Entries are told by react-router's history index (0 = the tab's first entry, kept across a
// replace), never by `location.key`: a replace gives the first entry a fresh key.

export type CloseMove = { kind: "back"; steps: number } | { kind: "replace" };

/** How to close the sheet from the entry at history `index`: one step back in the app, else the graph. */
export function closeMove(index: number): CloseMove {
  return index <= 0 ? { kind: "replace" } : { kind: "back", steps: 1 };
}
