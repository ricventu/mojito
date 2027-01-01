import { describe, expect, it } from "vitest";
import { pickProject, railProjects } from "@/lib/projectLine";
import type { WorkGroup } from "@/lib/workList";

const group = (project: string | null, count: number) => ({ project, count }) as WorkGroup;

describe("railProjects", () => {
  it("counts each project's rows, by name, without General", () => {
    expect(railProjects([group("Weflo", 1), group("Alpha", 3), group(null, 2)], [])).toEqual([
      { project: "Alpha", count: 3 },
      { project: "Weflo", count: 1 },
    ]);
  });

  it("leaves out a project with no row", () => expect(railProjects([group("CV", 0)], [])).toEqual([]));

  it("keeps a picked project with nothing open, or no longer mapped, so it can be cleared", () => {
    expect(railProjects([group("Alpha", 2), group("CV", 0)], ["Gone", "CV"])).toEqual([
      { project: "Alpha", count: 2 },
      { project: "CV", count: 0 },
      { project: "Gone", count: 0 },
    ]);
  });
});

describe("pickProject", () => {
  it("shows one project, and every project again on a second tap", () => {
    expect(pickProject([], "A")).toEqual(["A"]);
    expect(pickProject(["A", "B"], "A")).toEqual(["A"]);
    expect(pickProject(["A"], "A")).toEqual([]);
  });
});
