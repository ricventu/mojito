import { describe, expect, it, vi } from "vitest";
import type { DockerAnswer } from "@mojito/shared";
import { DockerError, type DockerService } from "../../src/docker/service";
import { setup, TOKEN } from "./setup";

const ID = "6500db1228e6";

function withDocker(answer: DockerAnswer = { available: true, containers: [] }) {
  const docker = {
    list: vi.fn<DockerService["list"]>(async () => answer),
    act: vi.fn<DockerService["act"]>(async () => ({ ok: true as const })),
  };
  return { ...setup({ docker }), docker };
}

/** A POST with a raw body (or none). */
const post = (ctx: ReturnType<typeof withDocker>, url: string, body?: string) =>
  ctx.app.request(url, {
    method: "POST",
    headers: { "x-mojito-token": TOKEN, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    ...(body === undefined ? {} : { body }),
  });

describe("GET /api/docker", () => {
  it("passes the list through", async () => {
    const ctx = withDocker();
    const res = await ctx.req("/api/docker");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ available: true, containers: [] });
  });

  it("answers a daemon that is off as a 200", async () => {
    const ctx = withDocker({ available: false, reason: "Docker is not running" });
    const res = await ctx.req("/api/docker");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ available: false, reason: "Docker is not running" });
  });

  it("answers a DockerError with its status", async () => {
    const ctx = withDocker();
    ctx.docker.list.mockRejectedValueOnce(new DockerError(502, "boom"));
    const res = await ctx.req("/api/docker");
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "boom" });
  });

  it("needs the token", async () => {
    const ctx = withDocker();
    expect((await ctx.app.request("/api/docker")).status).toBe(401);
  });
});

describe("POST /api/docker/…/:action", () => {
  it("acts on a container", async () => {
    const ctx = withDocker();
    const res = await post(ctx, `/api/docker/containers/${ID}/stop`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(ctx.docker.act).toHaveBeenCalledWith({ kind: "container", id: ID }, "stop", { volumes: false });
  });

  it("removes a stack with its volumes when asked", async () => {
    const ctx = withDocker();
    ctx.docker.act.mockResolvedValueOnce({ ok: true, keptVolumes: ["shared"] });
    const res = await post(ctx, "/api/docker/stacks/weflo/remove", JSON.stringify({ volumes: true }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, keptVolumes: ["shared"] });
    expect(ctx.docker.act).toHaveBeenCalledWith({ kind: "stack", name: "weflo" }, "remove", { volumes: true });
  });

  it("reads a bodyless remove as keeping the volumes", async () => {
    const ctx = withDocker();
    expect((await post(ctx, `/api/docker/containers/${ID}/remove`)).status).toBe(200);
    expect(ctx.docker.act).toHaveBeenCalledWith({ kind: "container", id: ID }, "remove", { volumes: false });
  });

  it("ignores a body on start and stop", async () => {
    const ctx = withDocker();
    expect((await post(ctx, `/api/docker/containers/${ID}/start`, "{")).status).toBe(200);
    expect(ctx.docker.act).toHaveBeenCalledWith({ kind: "container", id: ID }, "start", { volumes: false });
  });

  it("refuses a bad remove body", async () => {
    const ctx = withDocker();
    expect((await post(ctx, `/api/docker/containers/${ID}/remove`, JSON.stringify({ volumes: "yes" }))).status).toBe(400);
    expect((await post(ctx, `/api/docker/containers/${ID}/remove`, "{")).status).toBe(400);
    expect(ctx.docker.act).not.toHaveBeenCalled();
  });

  it("refuses a bad id or stack before asking Docker", async () => {
    const ctx = withDocker();
    for (const url of ["/api/docker/containers/6500DB1228E6/stop", "/api/docker/containers/abc/stop", "/api/docker/containers/..%2F..%2Fx/stop"]) {
      const res = await post(ctx, url);
      expect(res.status, url).toBe(400);
      expect(await res.json()).toEqual({ error: "invalid container id" });
    }
    const res = await post(ctx, "/api/docker/stacks/Weflo/stop");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid stack name" });
    expect(ctx.docker.act).not.toHaveBeenCalled();
  });

  it("404s an unknown action", async () => {
    const ctx = withDocker();
    const res = await post(ctx, `/api/docker/containers/${ID}/kill`);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not found" });
  });

  it("answers a DockerError with its status", async () => {
    const ctx = withDocker();
    ctx.docker.act.mockRejectedValueOnce(new DockerError(409, "stop x before deleting it"));
    const res = await post(ctx, `/api/docker/containers/${ID}/remove`);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "stop x before deleting it" });
  });
});
