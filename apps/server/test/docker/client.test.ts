import { createServer, type Server } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DockerUnavailableError, dockerSocketPath, socketDockerApi } from "../../src/docker/client";

describe("dockerSocketPath", () => {
  const none = () => false;

  it("takes a unix DOCKER_HOST", () => {
    expect(dockerSocketPath({ DOCKER_HOST: "unix:///x/d.sock" }, "/home/me", none)).toBe("/x/d.sock");
  });

  it("ignores a tcp DOCKER_HOST", () => {
    expect(dockerSocketPath({ DOCKER_HOST: "tcp://1.2.3.4:2375" }, "/home/me", none)).toBe("/var/run/docker.sock");
  });

  it("takes the first default that exists", () => {
    const desktop = "/home/me/.docker/run/docker.sock";
    expect(dockerSocketPath({}, "/home/me", (p) => p === desktop)).toBe(desktop);
    expect(dockerSocketPath({}, "/home/me", () => true)).toBe("/var/run/docker.sock");
  });

  it("falls back to the system socket when none exists", () => {
    expect(dockerSocketPath({}, "/home/me", none)).toBe("/var/run/docker.sock");
  });
});

describe("socketDockerApi", () => {
  let dir: string;
  let sock: string;
  let server: Server | null = null;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "mj-dk-"));
    sock = join(dir, "d.sock");
  });
  afterEach(async () => {
    if (server) await new Promise((done) => server!.close(done));
    server = null;
    rmSync(dir, { recursive: true, force: true });
  });

  function listen(handler: Parameters<typeof createServer>[1]): Promise<void> {
    server = createServer(handler);
    return new Promise((done) => server!.listen(sock, done));
  }

  it("answers the status and the parsed json", async () => {
    await listen((req, res) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ method: req.method, url: req.url }));
    });
    const api = socketDockerApi(() => sock);
    expect(await api("GET", "/containers/json?all=1")).toEqual({
      status: 200,
      body: { method: "GET", url: "/containers/json?all=1" },
    });
  });

  it("answers an empty body as undefined", async () => {
    await listen((_req, res) => {
      res.writeHead(204);
      res.end();
    });
    expect(await socketDockerApi(() => sock)("POST", "/containers/x/start")).toEqual({ status: 204, body: undefined });
  });

  it("reads a missing socket as Docker not running", async () => {
    const err = await socketDockerApi(() => join(dir, "none.sock"))("GET", "/x").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DockerUnavailableError);
    expect((err as Error).message).toBe("Docker is not running");
  });

  it("gives up on a daemon that does not answer", async () => {
    await listen(() => {});
    const err = await socketDockerApi(() => sock)("GET", "/x", { timeoutMs: 50 }).catch((e: unknown) => e);
    expect(err).not.toBeInstanceOf(DockerUnavailableError);
    expect((err as Error).message).toBe("Docker did not answer within 0.05 s");
  });
});
