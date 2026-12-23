import type { ProjectRow, TicketSummary } from "@mojito/shared";
import { byProjectName } from "@/lib/board";

export interface ProjectLineData {
  /** A name each on the line: the projects with active tickets, and any picked one. No count when the tickets are unknown. */
  open: { project: string; count: number | null }[];
  /** The rest, behind "N with nothing open". */
  quiet: string[];
}

/**
 * The line of names over the tickets, in board order, counted before any filter: it is how one
 * moves between projects, so it must not change as they are picked. A picked project is always on
 * the line, even with nothing open or no longer mapped here (an old link, a favourite): hidden, it
 * could not be cleared. With `tickets` null (they never loaded) every project is on it, uncounted:
 * nothing says which have nothing open.
 */
export function projectLine(projects: ProjectRow[], tickets: TicketSummary[] | null, selected: readonly string[]): ProjectLineData {
  const mapped = projects.map((p) => p.name);
  const names = [...new Set([...mapped, ...selected])].sort(byProjectName);
  if (tickets === null) return { open: names.map((project) => ({ project, count: null })), quiet: [] };
  const rows = names.map((project) => ({
    project,
    count: mapped.includes(project) ? tickets.filter((t) => t.project === project && t.statusName !== "Backlog").length : 0,
  }));
  const onLine = (r: { project: string; count: number }) => r.count > 0 || selected.includes(r.project);
  return { open: rows.filter(onLine), quiet: rows.filter((r) => !onLine(r)).map((r) => r.project) };
}

/** A tap on a name shows only that project; on one already lit alone, every project again. */
export function pickProject(selected: readonly string[], project: string): string[] {
  return selected.length === 1 && selected[0] === project ? [] : [project];
}
