import { describe, expect, it } from "vitest";
import type { MachineStatus } from "@mojito/shared";
import { setup } from "./setup";

const status: MachineStatus = { at: 1, cpu: { percent: 12, cores: 8, load: [1, 2, 3] }, memory: null, disk: null, network: null };

describe("GET /api/machine", () => {
  it("passes the reading through", async () => {
    const res = await setup({ machine: { read: async () => status } }).req("/api/machine");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(status);
  });

  it("needs the token", async () => {
    expect((await setup({ machine: { read: async () => status } }).app.request("/api/machine")).status).toBe(401);
  });
});
