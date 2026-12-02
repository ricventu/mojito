import { describe, expect, it, vi } from "vitest";
import type { DevServersAnswer } from "@mojito/shared";
import { DevServerError, type DevServerService } from "../../src/devservers/service";
import { setup, TOKEN } from "./setup";

function withServers(answer: DevServersAnswer = { available: true, servers: [] }) {
  const devServers = {
    list: vi.fn<DevServerService["list"]>(async () => answer),
    stop: vi.fn<DevServerService["stop"]>(async () => ({ ok: true as const, forced: false })),
  };
  return { ...setup({ devServers }), devServers };
}

const post = (ctx: ReturnType<typeof withServers>, url: string) =>
  ctx.app.request(url, { method: "POST", headers: { "x-mojito-token": TOKEN } });

describe("GET /api/devservers", () => {
  it("passes the list through", async () => {
    const ctx = withServers({ available: false, reason: "lsof is not installed" });
    const res = await ctx.req("/api/devservers");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ available: false, reason: "lsof is not installed" });
  });

  it("needs the token", async () => {
    expect((await withServers().app.request("/api/devservers")).status).toBe(401);
  });
});

describe("POST /api/devservers/:pgid/stop", () => {
  it("stops a group", async () => {
    const ctx = withServers();
    const res = await post(ctx, "/api/devservers/75921/stop");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, forced: false });
    expect(ctx.devServers.stop).toHaveBeenCalledWith(75921);
  });

  it.each(["0", "abc", "-1", "12345678901"])("refuses the group %s before asking", async (pgid) => {
    const ctx = withServers();
    expect((await post(ctx, `/api/devservers/${pgid}/stop`)).status).toBe(400);
    expect(ctx.devServers.stop).not.toHaveBeenCalled();
  });

  it("knows no other action", async () => {
    const ctx = withServers();
    expect((await post(ctx, "/api/devservers/75921/kill")).status).toBe(404);
    expect(ctx.devServers.stop).not.toHaveBeenCalled();
  });

  it("answers a DevServerError with its status", async () => {
    const ctx = withServers();
    ctx.devServers.stop.mockRejectedValueOnce(new DevServerError(404, "no dev server in process group 7"));
    const res = await post(ctx, "/api/devservers/7/stop");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "no dev server in process group 7" });
  });
});
