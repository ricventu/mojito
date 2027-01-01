import { byProjectName } from "@/lib/board";
import type { WorkGroup } from "@/lib/workList";

/**
 * The rail's projects: those with something open, each with its rows in the list before any filter, since it is
 * how one moves between projects. A picked one is always there, even with nothing open or no longer mapped
 * here (an old link, a favourite): hidden, it could not be cleared. General is no project to pick.
 */
export function railProjects(groups: WorkGroup[], picked: readonly string[]): { project: string; count: number }[] {
  const counts = new Map(picked.map((project) => [project, 0]));
  for (const g of groups) if (g.project !== null && (g.count > 0 || counts.has(g.project))) counts.set(g.project, g.count);
  return [...counts].map(([project, count]) => ({ project, count })).sort((a, b) => byProjectName(a.project, b.project));
}

/** A tap on a name shows only that project; on one already lit alone, every project again. */
export function pickProject(selected: readonly string[], project: string): string[] {
  return selected.length === 1 && selected[0] === project ? [] : [project];
}
