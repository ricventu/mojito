import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { readBootId, type BootIdSystem } from "../../src/env/bootId";

const system = (over: Partial<BootIdSystem>): BootIdSystem => ({
  platform: "linux",
  readFile: async () => {
    throw new Error("not read here");
  },
  run: async () => {
    throw new Error("not run here");
  },
  ...over,
});

describe("readBootId", () => {
  let warn: MockInstance;
  beforeEach(() => {
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => warn.mockRestore());

  it("reads the kernel's file on Linux", async () => {
    const readFile = vi.fn(async () => "29245feb-a167-475a-9df5-65eee77a8e52\n");
    expect(await readBootId(system({ readFile }))).toBe("29245feb-a167-475a-9df5-65eee77a8e52");
    expect(readFile).toHaveBeenCalledWith("/proc/sys/kernel/random/boot_id");
    expect(warn).not.toHaveBeenCalled();
  });

  it("asks sysctl on macOS", async () => {
    const run = vi.fn(async () => ({ stdout: "DC233D13-0D2D-4DE3-A07D-82421E89AA8E\n", code: 0 }));
    expect(await readBootId(system({ platform: "darwin", run }))).toBe("DC233D13-0D2D-4DE3-A07D-82421E89AA8E");
    expect(run).toHaveBeenCalledWith("sysctl", ["-n", "kern.bootsessionuuid"]);
  });

  it.each<[string, Partial<BootIdSystem>]>([
    ["a file that cannot be read", {}],
    ["an empty file", { readFile: async () => "\n" }],
    ["a missing sysctl", { platform: "darwin" }],
    ["a failing sysctl", { platform: "darwin", run: async () => ({ stdout: "half", code: 1 }) }],
    ["an empty sysctl answer", { platform: "darwin", run: async () => ({ stdout: "", code: 0 }) }],
    ["another platform", { platform: "win32" }],
  ])("is null, with one warning, for %s", async (_name, over) => {
    expect(await readBootId(system(over))).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
