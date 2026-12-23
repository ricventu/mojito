import { describe, expect, it } from "vitest";
import {
  FILTER_PRIORITIES,
  FILTER_STATUSES,
  NO_FILTERS,
  canonicalSearch,
  filterChips,
  filterCount,
  filterSearch,
  isFiltered,
  narrowsTickets,
  parseFilters,
  sheetProjects,
} from "@/lib/filters";

describe("FILTER_STATUSES", () => {
  it("follows the workflow, from Backlog to In Review", () => {
    expect(FILTER_STATUSES).toEqual(["Backlog", "Todo", "In Progress", "In Review"]);
  });
});

describe("parseFilters", () => {
  it("parses repeated project and status", () => {
    expect(parseFilters(new URLSearchParams("project=b&project=a&status=Todo&q=x"))).toEqual({
      projects: ["a", "b"],
      statuses: ["Todo"],
      priorities: [],
      labels: [],
      live: false,
      q: "x",
    });
  });

  it("drops unknown parameters and statuses", () => {
    expect(parseFilters(new URLSearchParams("doc=1&status=Done&status=Todo"))).toEqual({
      projects: [],
      statuses: ["Todo"],
      priorities: [],
      labels: [],
      live: false,
      q: "",
    });
  });

  it("drops empty and duplicate projects and orders statuses canonically", () => {
    expect(
      parseFilters(new URLSearchParams("project=&project=a&project=a&status=Backlog&status=In+Review&status=Backlog")),
    ).toEqual({ projects: ["a"], statuses: ["Backlog", "In Review"], priorities: [], labels: [], live: false, q: "" });
  });

  it("orders projects by code unit, never by the device's locale", () => {
    // Favourites are compared as strings across devices: the order must not depend on ICU.
    expect(parseFilters(new URLSearchParams("project=b&project=%C3%A4&project=a&project=B")).projects).toEqual([
      "B",
      "a",
      "b",
      "ä",
    ]);
  });

  it("reads the active-sessions filter from live=1 only", () => {
    expect(parseFilters(new URLSearchParams("live=1")).live).toBe(true);
    expect(parseFilters(new URLSearchParams("live=0")).live).toBe(false);
    expect(parseFilters(new URLSearchParams("")).live).toBe(false);
  });

  it("parses repeated labels, deduped in code-unit order, empty ones dropped", () => {
    expect(parseFilters(new URLSearchParams("label=Bug&label=&label=Aa&label=Bug&label=bug")).labels).toEqual([
      "Aa",
      "Bug",
      "bug",
    ]);
  });

  it("parses priorities in Urgent → No priority order, unknown and repeated ones dropped", () => {
    expect(
      parseFilters(new URLSearchParams("priority=none&priority=urgent&priority=bogus&priority=urgent&priority=Low")).priorities,
    ).toEqual(["urgent", "none"]);
    expect(FILTER_PRIORITIES).toEqual(["urgent", "high", "medium", "low", "none"]);
  });

  it("reads a search saved before priorities existed", () => {
    expect(parseFilters(new URLSearchParams("project=a&status=Todo&label=Bug")).priorities).toEqual([]);
  });

  it("reads a search saved before labels existed", () => {
    expect(parseFilters(new URLSearchParams("project=a&status=Todo")).labels).toEqual([]);
  });

  it("round-trips awkward label names", () => {
    const f = { ...NO_FILTERS, labels: ["R&D", "a=b", "c+d", "needs review"] };
    expect(parseFilters(new URLSearchParams(filterSearch(f))).labels).toEqual([...f.labels].sort());
  });

  it("keeps q's spaces in the live url", () => {
    expect(parseFilters(new URLSearchParams(filterSearch({ ...NO_FILTERS, q: "foo " }))).q).toBe("foo ");
  });

  it("round-trips awkward project names", () => {
    const f = { projects: ["R&D", "a=b", "c+d", "Città nuova"], statuses: [], priorities: [], labels: [], live: false, q: "" };
    const parsed = parseFilters(new URLSearchParams(filterSearch(f)));
    expect(parsed.projects).toEqual([...f.projects].sort());
    expect(parseFilters(new URLSearchParams(filterSearch(parsed)))).toEqual(parsed);
  });
});

describe("filterSearch", () => {
  it("writes the canonical order", () => {
    expect(
      filterSearch({
        projects: ["b", "a", "a"],
        statuses: ["In Review", "Backlog"],
        priorities: ["none", "urgent"],
        labels: ["Bug", "Aa"],
        live: true,
        q: "x",
      }),
    ).toBe(
      "project=a&project=b&status=Backlog&status=In+Review&priority=urgent&priority=none&label=Aa&label=Bug&live=1&q=x",
    );
  });

  it("writes projects in code-unit order", () => {
    expect(filterSearch({ ...NO_FILTERS, projects: ["b", "a", "B"] })).toBe("project=B&project=a&project=b");
  });

  it("omits defaults", () => {
    expect(filterSearch(NO_FILTERS)).toBe("");
    expect(filterSearch({ ...NO_FILTERS, q: "   " })).toBe("");
  });
});

describe("canonicalSearch", () => {
  it("trims q", () => {
    expect(canonicalSearch({ ...NO_FILTERS, q: " foo " })).toBe(canonicalSearch({ ...NO_FILTERS, q: "foo" }));
    expect(canonicalSearch({ ...NO_FILTERS, q: " foo " })).toBe("q=foo");
  });
});

describe("isFiltered", () => {
  it("is false for no filters and a blank q", () => {
    expect(isFiltered(NO_FILTERS)).toBe(false);
    expect(isFiltered({ ...NO_FILTERS, q: "  " })).toBe(false);
  });

  it("is true for each axis alone", () => {
    expect(isFiltered({ ...NO_FILTERS, projects: ["a"] })).toBe(true);
    expect(isFiltered({ ...NO_FILTERS, statuses: ["Todo"] })).toBe(true);
    expect(isFiltered({ ...NO_FILTERS, labels: ["Bug"] })).toBe(true);
    expect(isFiltered({ ...NO_FILTERS, priorities: ["none"] })).toBe(true);
    expect(isFiltered({ ...NO_FILTERS, live: true })).toBe(true);
    expect(isFiltered({ ...NO_FILTERS, q: "x" })).toBe(true);
  });
});

describe("filterCount", () => {
  it("counts projects, statuses and active sessions, not q", () => {
    expect(filterCount({ projects: ["a", "b"], statuses: ["Todo"], priorities: [], labels: [], live: false, q: "x" })).toBe(3);
    expect(filterCount({ projects: ["a", "b"], statuses: ["Todo"], priorities: [], labels: ["Bug"], live: true, q: "x" })).toBe(5);
    expect(filterCount({ ...NO_FILTERS, priorities: ["urgent", "high"] })).toBe(2);
  });
});

describe("narrowsTickets", () => {
  it("is any filter but a project pick", () => {
    for (const f of [NO_FILTERS, { ...NO_FILTERS, projects: ["a"] }, { ...NO_FILTERS, q: "  " }]) expect(narrowsTickets(f)).toBe(false);
    for (const by of [{ statuses: ["Todo"] }, { priorities: ["high"] }, { labels: ["Bug"] }, { live: true }, { q: "x" }]) {
      expect(narrowsTickets({ ...NO_FILTERS, ...by })).toBe(true);
    }
  });
});

describe("filterChips", () => {
  it("is empty for the bare board, and never shows the search text", () => {
    expect(filterChips(NO_FILTERS)).toEqual([]);
    expect(filterChips({ ...NO_FILTERS, q: "pec" })).toEqual([]);
  });

  it("lists each value once, projects → statuses → priorities → labels → Active, priorities by name", () => {
    const f = { ...NO_FILTERS, projects: ["Weflo"], statuses: ["Todo"], priorities: ["high"], labels: ["Bug"], live: true };
    expect(filterChips(f).map((c) => c.label)).toEqual(["Weflo", "Todo", "High", "Bug", "Active"]);
  });

  it("removes only its own value, keeping the search", () => {
    const f = { ...NO_FILTERS, statuses: ["Todo", "In Review"], priorities: ["high"], live: true, q: "pec" };
    const [todo, , high, active] = filterChips(f);
    expect(todo.without).toEqual({ ...f, statuses: ["In Review"] });
    expect(high.without).toEqual({ ...f, priorities: [] });
    expect(active.without).toEqual({ ...f, live: false });
  });

  it("gives each chip a distinct key, even a label named like a status", () => {
    const keys = filterChips({ ...NO_FILTERS, statuses: ["Todo"], labels: ["Todo"] }).map((c) => c.key);
    expect(new Set(keys).size).toBe(2);
  });
});

describe("sheetProjects", () => {
  it("keeps selected unknown projects", () => {
    expect(sheetProjects(["b", "a"], ["z", "a"])).toEqual(["a", "b", "z"]);
  });
});
