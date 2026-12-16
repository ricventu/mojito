import { effectiveCommands, EMPTY_COMMANDS, type Command } from "@mojito/shared";
import { describe, expect, it } from "vitest";
import { ApiError } from "../../src/lib/api";
import { commandMessage, commandRunError, commandRunPath, splitCommands, worktreeLabel } from "../../src/lib/commands";

describe("worktreeLabel", () => {
  it("says how many are left to clean, nothing at 0 or before the count is known", () => {
    expect(worktreeLabel(undefined)).toBeNull();
    expect(worktreeLabel(0)).toBeNull();
    expect(worktreeLabel(1)).toBe("1 worktree");
    expect(worktreeLabel(12)).toBe("12 worktrees");
  });
});

describe("commandMessage", () => {
  it("says whether the command's session started or was already open", () => {
    expect(commandMessage("Deps", false)).toBe("Started Deps");
    expect(commandMessage("Clean", true)).toBe("Clean is already open");
  });

  it("names the peer it ran on", () => {
    expect(commandMessage("Deps", false, "mac")).toBe("Started Deps on mac");
    expect(commandMessage("Clean", true, "mac")).toBe("Clean is already open on mac");
  });
});

describe("commandRunPath", () => {
  it("addresses this instance's run route, or the peer's through the relay", () => {
    expect(commandRunPath(null, "My App", "cmd-a1b2c3")).toBe("/api/projects/My%20App/commands/cmd-a1b2c3/run");
    expect(commandRunPath("mac", "Web", "clean")).toBe("/api/peers/mac/projects/Web/commands/clean/run");
  });
});

describe("commandRunError", () => {
  it("tells an older peer, which has no run route, from any other failure", () => {
    expect(commandRunError("Deps", new ApiError(404, "not found", { error: "not found" }), "mac")).toBe(
      "Deps failed: mac runs an older Mojito, update it to run commands there",
    );
    expect(commandRunError("Deps", new ApiError(404, "project not found: Web", {}), "mac")).toBe("Deps failed: project not found: Web");
    expect(commandRunError("Deps", new ApiError(404, "not found", {}), null)).toBe("Deps failed: not found");
    expect(commandRunError("Deps", new Error("offline"), null)).toBe("Deps failed: offline");
  });
});

const custom = (id: string, name: string, project: string | null): Command => ({
  id,
  name,
  prompt: "p",
  icon: "zap",
  project,
  excluded: [],
  model: "sonnet",
  effort: "high",
  worktree: false,
});

describe("splitCommands", () => {
  const effective = effectiveCommands({
    items: [custom("cmd-aaaaaa", "Deps", null), custom("cmd-bbbbbb", "Web only", "Web"), custom("cmd-cccccc", "Api only", "Api")],
    removed: [],
  });

  it("holds the project's commands, Clean apart", () => {
    const { clean, others } = splitCommands(effective, "Web");
    expect(clean?.id).toBe("clean");
    expect(others.map((c) => c.name)).toEqual(["Security audit and package updates", "Deps", "Web only"]);
  });

  it("has no Clean once it is removed, or skipped on the project", () => {
    expect(splitCommands(effectiveCommands({ items: [], removed: ["clean", "audit"] }), "Web")).toEqual({ clean: null, others: [] });
    const skipped = effective.map((c) => (c.id === "clean" ? { ...c, excluded: ["Web"] } : c));
    expect(splitCommands(skipped, "Web").clean).toBeNull();
    expect(splitCommands(skipped, "Api").clean?.id).toBe("clean");
  });
});
