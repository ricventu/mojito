import { describe, expect, it } from "vitest";
import type { ProjectRow, TicketSummary } from "@mojito/shared";
import { pickProject, projectLine } from "@/lib/projectLine";

const project = (name: string): ProjectRow => ({ name, path: `/repos/${name}`, teamKey: "RIC" });

const ticket = (identifier: string, statusName: string, projectName: string | null): TicketSummary => ({
  identifier,
  title: `title ${identifier}`,
  url: `https://linear.app/x/issue/${identifier}`,
  statusName,
  statusType: "started",
  project: projectName,
  labels: [],
  assignedToMe: false,
});

describe("projectLine", () => {
  it("splits projects by active tickets, Backlog not counted, in board order", () => {
    const tickets = [ticket("RIC-1", "Todo", "Weflo"), ticket("RIC-2", "QA", "Alpha"), ticket("RIC-3", "Backlog", "CV")];
    expect(projectLine([project("Weflo"), project("CV"), project("Alpha")], tickets, [])).toEqual({
      open: [
        { project: "Alpha", count: 1 },
        { project: "Weflo", count: 1 },
      ],
      quiet: ["CV"],
    });
  });

  it("shows a picked project with nothing open, or no longer mapped, so it can be cleared", () => {
    expect(projectLine([project("CV")], [], ["CV", "Gone"])).toEqual({
      open: [
        { project: "CV", count: 0 },
        { project: "Gone", count: 0 },
      ],
      quiet: [],
    });
  });

  it("puts every project on the line, uncounted, when the tickets never loaded: none can be said to have nothing open", () => {
    expect(projectLine([project("Weflo"), project("CV")], null, ["Gone"])).toEqual({
      open: [
        { project: "CV", count: null },
        { project: "Gone", count: null },
        { project: "Weflo", count: null },
      ],
      quiet: [],
    });
  });

  it("leaves out a project with tickets that is not mapped here: it has no card either", () => {
    expect(projectLine([], [ticket("RIC-1", "Todo", "Gone")], [])).toEqual({ open: [], quiet: [] });
    expect(projectLine([], [ticket("RIC-1", "Todo", "Gone")], ["Gone"])).toEqual({ open: [{ project: "Gone", count: 0 }], quiet: [] });
  });
});

describe("pickProject", () => {
  it("shows only that project, and the lit one clears", () => {
    expect(pickProject([], "A")).toEqual(["A"]);
    expect(pickProject(["A", "B"], "B")).toEqual(["B"]);
    expect(pickProject(["B"], "B")).toEqual([]);
  });
});
