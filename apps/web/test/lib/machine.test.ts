import type { MachineStatus } from "@mojito/shared";
import { describe, expect, it } from "vitest";
import { ApiError } from "../../src/lib/api";
import { machineError, machineView, sizeText } from "../../src/lib/machine";

const GB = 1024 ** 3;
const status: MachineStatus = {
  at: 1,
  cpu: { percent: 23.4, cores: 10 },
  memory: { used: 18.1 * GB, total: 32 * GB },
  disk: { used: 424 * GB, free: 36.5 * GB, total: 460.4 * GB },
  network: { received: 1.25 * 1024 ** 2, sent: 340 * 1024 },
};

describe("sizeText", () => {
  it.each([
    [0, "0 KB"],
    [300, "0.3 KB"],
    [340 * 1024, "340 KB"],
    [1.25 * 1024 ** 2, "1.3 MB"],
    [1023.9 * 1024, "1 MB"],
    [32 * GB, "32 GB"],
    [1.8 * 1024 * GB, "1.8 TB"],
  ])("%d is %s", (bytes, text) => {
    expect(sizeText(bytes)).toBe(text);
  });
});

describe("machineView", () => {
  it("leads with what each part is asked for", () => {
    expect(machineView(status)).toEqual({
      cpu: { value: "23%", detail: "10 cores", percent: 23, tight: false },
      memory: { value: "57%", detail: "18 GB of 32 GB", percent: 57, tight: false },
      disk: { value: "37 GB free", detail: "92% of 460 GB used", percent: 92, tight: true },
      network: { received: "1.3 MB/s", sent: "340 KB/s" },
    });
  });

  it("marks memory and disk from 90%, never a busy cpu", () => {
    const view = machineView({
      ...status,
      cpu: { percent: 100, cores: 1 },
      memory: { used: 9 * GB, total: 10 * GB },
      disk: { used: 89 * GB, free: 11 * GB, total: 100 * GB },
    });
    expect(view.cpu).toEqual({ value: "100%", detail: "1 core", percent: 100, tight: false });
    expect(view.memory?.tight).toBe(true);
    expect(view.disk?.tight).toBe(false);
  });

  it("measures the disk on what can be written, as df does", () => {
    // ext4 keeps 5% for root: 50 used and 45 writable of 100 is 53%, not 50%.
    expect(machineView({ ...status, disk: { used: 50 * GB, free: 45 * GB, total: 100 * GB } }).disk?.percent).toBe(53);
  });

  it("keeps a part that was not read apart from a zero", () => {
    expect(machineView({ at: 1, cpu: null, memory: null, disk: null, network: null })).toEqual({
      cpu: null,
      memory: null,
      disk: null,
      network: null,
    });
  });
});

describe("machineError", () => {
  it("names an older peer", () => {
    expect(machineError(new ApiError(404, "not found", {}), "ai-tonic")).toBe("ai-tonic runs an older Mojito, update it to see how loaded it is");
    expect(machineError(new Error("boom"), null)).toBe("boom");
  });
});
