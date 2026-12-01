import { describe, expect, it } from "vitest";
import { DockerUnavailableError, type DockerApi, type DockerResponse } from "../../src/docker/client";
import { DockerError, dockerService } from "../../src/docker/service";

const home = "/home/me";

type Raw = { Id: string; Names: string[]; State: string; Labels: Record<string, string>; Mounts: { Type: string; Name: string }[] };

const hex = (n: number) => n.toString(16).padStart(64, "0");

function raw(n: number, name: string, state: string, stack: string | null, volumes: string[] = []): Raw {
  return {
    Id: hex(n),
    Names: [`/${name}`],
    State: state,
    Labels: stack ? { "com.docker.compose.project": stack } : {},
    Mounts: volumes.map((v) => ({ Type: "volume", Name: v })),
  };
}

/**
 * A tiny daemon: containers, volumes and networks in memory, the Engine API's answers for the
 * calls the service makes. `fail` makes one `METHOD path` answer an error; `calls` records them.
 */
function daemon(containers: Raw[], opts: { networks?: { Id: string; stack: string }[]; fail?: Record<string, DockerResponse> } = {}) {
  const state = {
    containers: [...containers],
    volumes: new Set(containers.flatMap((c) => c.Mounts.map((m) => m.Name))),
    networks: [...(opts.networks ?? [])],
    calls: [] as string[],
    timeouts: [] as (number | undefined)[],
  };
  const api: DockerApi = async (method, path, callOpts) => {
    state.timeouts.push(callOpts?.timeoutMs);
    const call = `${method} ${path}`;
    state.calls.push(call);
    const failed = opts.fail?.[call];
    if (failed) return failed;
    if (call === "GET /containers/json?all=1") return { status: 200, body: state.containers };
    let m = /^POST \/containers\/(\w+)\/(start|stop)(?:\?t=20)?$/.exec(call);
    if (m) {
      const c = state.containers.find((x) => x.Id === m![1]);
      if (!c) return { status: 404, body: { message: "No such container" } };
      const target = m[2] === "start" ? "running" : "exited";
      if (c.State === target) return { status: 304, body: undefined };
      c.State = target;
      return { status: 204, body: undefined };
    }
    m = /^DELETE \/containers\/(\w+)$/.exec(call);
    if (m) {
      state.containers = state.containers.filter((x) => x.Id !== m![1]);
      return { status: 204, body: undefined };
    }
    m = /^GET \/networks\?filters=(.*)$/.exec(call);
    if (m) {
      const label: string = JSON.parse(decodeURIComponent(m[1])).label[0];
      const stack = label.split("=")[1];
      return { status: 200, body: state.networks.filter((n) => n.stack === stack).map((n) => ({ Id: n.Id })) };
    }
    m = /^DELETE \/networks\/(\w+)$/.exec(call);
    if (m) {
      state.networks = state.networks.filter((n) => n.Id !== m![1]);
      return { status: 204, body: undefined };
    }
    m = /^DELETE \/volumes\/(.+)$/.exec(call);
    if (m) {
      const name = decodeURIComponent(m[1]);
      if (state.containers.some((c) => c.Mounts.some((x) => x.Name === name))) return { status: 409, body: { message: "volume is in use" } };
      if (!state.volumes.delete(name)) return { status: 404, body: { message: "no such volume" } };
      return { status: 204, body: undefined };
    }
    throw new Error(`unexpected call ${call}`);
  };
  return { state, service: dockerService(api, home) };
}

const fails = async (p: Promise<unknown>) => {
  const err = await p.catch((e: unknown) => e);
  if (!(err instanceof DockerError)) throw new Error(`expected a DockerError, got ${String(err)}`);
  return { status: err.status, message: err.message };
};

const weflo = () => [
  raw(1, "supabase_db_weflo", "running", "weflo", ["supabase_db_weflo"]),
  raw(2, "supabase_kong_weflo", "exited", "weflo"),
  raw(3, "supabase_rest_weflo", "running", "weflo"),
];

describe("dockerService.list", () => {
  it("lists the containers", async () => {
    const { service } = daemon(weflo());
    const answer = await service.list();
    expect(answer.available).toBe(true);
    expect(answer.available && answer.containers.map((c) => c.name)).toEqual(["supabase_db_weflo", "supabase_kong_weflo", "supabase_rest_weflo"]);
  });

  it("maps unavailable to available:false", async () => {
    const service = dockerService(async () => {
      throw new DockerUnavailableError("Docker is not running");
    }, home);
    expect(await service.list()).toEqual({ available: false, reason: "Docker is not running" });
  });

  it("is a 502 when the daemon fails otherwise", async () => {
    const { service } = daemon([], { fail: { "GET /containers/json?all=1": { status: 500, body: { message: "boom" } } } });
    expect(await fails(service.list())).toEqual({ status: 502, message: "boom" });
  });
});

describe("dockerService.act on a container", () => {
  it("stops a container found by a short id", async () => {
    const { service, state } = daemon(weflo());
    expect(await service.act({ kind: "container", id: hex(1).slice(0, 12) }, "stop", { volumes: false })).toEqual({ ok: true });
    expect(state.calls).toContain(`POST /containers/${hex(1)}/stop?t=20`);
    expect(state.containers[0].State).toBe("exited");
    // Under the peer relay's 30 s, so a peer's success is never read as a 504.
    expect(Math.max(...state.timeouts.map((t) => t ?? Infinity))).toBeLessThanOrEqual(25_000);
  });

  it("treats 304 as done", async () => {
    // The list still says running, but another client stopped it in between.
    const { service, state } = daemon(weflo(), { fail: { [`POST /containers/${hex(1)}/stop?t=20`]: { status: 304, body: undefined } } });
    expect(await service.act({ kind: "container", id: hex(1) }, "stop", { volumes: false })).toEqual({ ok: true });
    expect(state.calls).toContain(`POST /containers/${hex(1)}/stop?t=20`);
  });

  it("404s an unknown container", async () => {
    const { service } = daemon(weflo());
    expect(await fails(service.act({ kind: "container", id: hex(9) }, "start", { volumes: false }))).toEqual({
      status: 404,
      message: `container not found: ${hex(9)}`,
    });
  });

  it("refuses to remove a live container", async () => {
    const { service, state } = daemon(weflo());
    expect(await fails(service.act({ kind: "container", id: hex(1) }, "remove", { volumes: true }))).toEqual({
      status: 409,
      message: "stop supabase_db_weflo before deleting it",
    });
    expect(state.calls.some((c) => c.startsWith("DELETE"))).toBe(false);
  });

  it("removes volumes only when asked", async () => {
    const lone = [raw(7, "greenmail", "exited", null, ["gm"])];
    let d = daemon(lone.map((c) => ({ ...c })));
    expect(await d.service.act({ kind: "container", id: hex(7) }, "remove", { volumes: false })).toEqual({ ok: true });
    expect(d.state.volumes.has("gm")).toBe(true);
    d = daemon(lone.map((c) => ({ ...c })));
    expect(await d.service.act({ kind: "container", id: hex(7) }, "remove", { volumes: true })).toEqual({ ok: true, keptVolumes: [] });
    expect(d.state.volumes.has("gm")).toBe(false);
    expect(d.state.containers).toEqual([]);
  });

  it("keeps a volume another container mounts", async () => {
    const { service, state } = daemon([raw(7, "a", "exited", null, ["shared", "mine"]), raw(8, "b", "running", null, ["shared"])]);
    expect(await service.act({ kind: "container", id: hex(7) }, "remove", { volumes: true })).toEqual({ ok: true, keptVolumes: ["shared"] });
    expect([...state.volumes]).toEqual(["shared"]);
    expect(state.calls).not.toContain("DELETE /volumes/shared");
  });

  it("treats a 409 on a volume as kept", async () => {
    const { service } = daemon([raw(7, "a", "exited", null, ["v"])], { fail: { "DELETE /volumes/v": { status: 409, body: { message: "in use" } } } });
    expect(await service.act({ kind: "container", id: hex(7) }, "remove", { volumes: true })).toEqual({ ok: true, keptVolumes: ["v"] });
  });

  it("reports a volume that fails otherwise", async () => {
    const { service, state } = daemon([raw(7, "a", "exited", null, ["v"])], {
      fail: { "DELETE /volumes/v": { status: 500, body: { message: "disk on fire" } } },
    });
    expect(await fails(service.act({ kind: "container", id: hex(7) }, "remove", { volumes: true }))).toEqual({
      status: 502,
      message: "could not delete volume v: disk on fire",
    });
    expect(state.containers).toEqual([]);
  });

  it("act maps unavailable to a 502", async () => {
    const service = dockerService(async () => {
      throw new DockerUnavailableError("no permission on the Docker socket");
    }, home);
    expect(await fails(service.act({ kind: "container", id: hex(1) }, "stop", { volumes: false }))).toEqual({
      status: 502,
      message: "no permission on the Docker socket",
    });
  });
});

describe("dockerService.act on a stack", () => {
  it("starts only the stopped containers of a stack", async () => {
    const { service, state } = daemon([...weflo(), raw(4, "other", "exited", "other")]);
    expect(await service.act({ kind: "stack", name: "weflo" }, "start", { volumes: false })).toEqual({ ok: true });
    expect(state.calls.filter((c) => c.startsWith("POST"))).toEqual([`POST /containers/${hex(2)}/start`]);
  });

  it("stops only the live ones", async () => {
    const { service, state } = daemon(weflo());
    await service.act({ kind: "stack", name: "weflo" }, "stop", { volumes: false });
    expect(state.calls.filter((c) => c.startsWith("POST")).sort()).toEqual([`POST /containers/${hex(1)}/stop?t=20`, `POST /containers/${hex(3)}/stop?t=20`]);
  });

  it("names the containers that failed", async () => {
    const { service } = daemon(weflo(), {
      fail: { [`POST /containers/${hex(3)}/stop?t=20`]: { status: 500, body: { message: "stuck" } } },
    });
    expect(await fails(service.act({ kind: "stack", name: "weflo" }, "stop", { volumes: false }))).toEqual({
      status: 502,
      message: "could not stop supabase_rest_weflo: stuck",
    });
  });

  it("404s a stack with no containers", async () => {
    const { service } = daemon(weflo());
    expect(await fails(service.act({ kind: "stack", name: "nope" }, "stop", { volumes: false }))).toEqual({
      status: 404,
      message: "stack not found: nope",
    });
  });

  it("refuses to remove a stack with a live container", async () => {
    const { service } = daemon(weflo());
    expect(await fails(service.act({ kind: "stack", name: "weflo" }, "remove", { volumes: false }))).toEqual({
      status: 409,
      message: "stop weflo before deleting it",
    });
  });

  it("removes a stack's containers and its networks", async () => {
    const stopped = weflo().map((c) => ({ ...c, State: "exited" }));
    const { service, state } = daemon([...stopped, raw(4, "other", "running", "other")], {
      networks: [
        { Id: "n1", stack: "weflo" },
        { Id: "n2", stack: "other" },
      ],
    });
    expect(await service.act({ kind: "stack", name: "weflo" }, "remove", { volumes: false })).toEqual({ ok: true });
    expect(state.containers.map((c) => c.Names[0])).toEqual(["/other"]);
    expect(state.networks.map((n) => n.Id)).toEqual(["n2"]);
    expect(state.volumes.has("supabase_db_weflo")).toBe(true);
  });

  it("ignores a network that cannot be removed", async () => {
    const stopped = weflo().map((c) => ({ ...c, State: "exited" }));
    const { service } = daemon(stopped, {
      networks: [{ Id: "n1", stack: "weflo" }],
      fail: { "DELETE /networks/n1": { status: 403, body: { message: "in use" } } },
    });
    expect(await service.act({ kind: "stack", name: "weflo" }, "remove", { volumes: true })).toEqual({ ok: true, keptVolumes: [] });
  });
});
