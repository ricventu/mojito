import { describe, expect, it } from "vitest";
import { DevServerError, devServerService, type DevSys } from "../../src/devservers/service";

const LISTEN = ["p100", "cphp", "f7", "n*:8010", "p101", "cphp", "f7", "n*:8010", ""].join("\n");
const PS = ["  1 0 1 9-00:00:00 /sbin/launchd", "100 1 99 01:00 php -S 0.0.0.0:8010 server.php", "101 1 99 00:59 php -S 0.0.0.0:8010 server.php", "500 1 500 05:00 node dist/main.js", ""].join("\n");
const CWD = ["p100", "fcwd", "n/home/me/code/fb/public", ""].join("\n");

type Fail = Error & { code?: string };
const errno = (code: string): Fail => Object.assign(new Error(code), { code });

const SS = 'LISTEN 0 511 *:8010 *:* users:(("php",pid=100,fd=7),("php",pid=101,fd=7))\n';

/** A fake system: the lsof/ss/ps answers, the processes alive, and every signal sent. */
function fakeSys(
  opts: {
    listen?: string | Fail;
    listenCode?: number;
    ps?: string;
    survive?: number[];
    deny?: number[];
    cwdFail?: Fail;
    platform?: NodeJS.Platform;
    links?: Record<string, string>;
  } = {},
) {
  const alive = new Set([1, 100, 101, 500]);
  const signals: [number, string][] = [];
  const runs: string[][] = [];
  const sys: DevSys = {
    async run(file, args) {
      runs.push([file, ...args]);
      if (file === "ps") return { stdout: opts.ps ?? PS, code: 0 };
      if (args.includes("cwd")) {
        if (opts.cwdFail) throw opts.cwdFail;
        return { stdout: CWD, code: 0 };
      }
      if (opts.listen instanceof Error) throw opts.listen;
      return { stdout: opts.listen ?? (file === "ss" ? SS : LISTEN), code: opts.listenCode ?? 0 };
    },
    readlink: async (path) => opts.links?.[path] ?? null,
    platform: opts.platform ?? "darwin",
    kill(pid, signal) {
      if (opts.deny?.includes(pid)) throw errno("EPERM");
      if (!alive.has(pid)) throw errno("ESRCH");
      signals.push([pid, signal]);
      if (signal === "SIGKILL" || !opts.survive?.includes(pid)) alive.delete(pid);
    },
    alive: (pid) => alive.has(pid),
    sleep: async () => {},
    selfPid: 500,
    home: "/home/me",
    now: () => 1_000_000,
  };
  return { sys, signals, runs, alive };
}

describe("list", () => {
  it("lists the servers with their cwd", async () => {
    const { sys } = fakeSys();
    expect(await devServerService(sys).list()).toEqual({
      available: true,
      servers: [
        {
          pid: 100,
          runtime: "php",
          command: "php -S 0.0.0.0:8010 server.php",
          cwd: "~/code/fb/public",
          ports: [{ address: "*", port: 8010 }],
          pids: [100, 101],
          startedAt: 1_000_000 - 60_000,
        },
      ],
    });
  });

  it("reads lsof's exit 1 with nothing listening as an empty list, without asking ps", async () => {
    const { sys, runs } = fakeSys({ listen: "", listenCode: 1 });
    expect(await devServerService(sys).list()).toEqual({ available: true, servers: [] });
    expect(runs.some(([file]) => file === "ps")).toBe(false);
  });

  it("answers a missing lsof as unavailable", async () => {
    const { sys } = fakeSys({ listen: errno("ENOENT") });
    expect(await devServerService(sys).list()).toEqual({ available: false, reason: "lsof is not installed" });
  });

  it("answers another lsof failure as unavailable with its message", async () => {
    const { sys } = fakeSys({ listen: new Error("lsof did not answer within 5 s") });
    expect(await devServerService(sys).list()).toEqual({ available: false, reason: "lsof did not answer within 5 s" });
  });

  it("lists without a cwd when its lookup fails (a stale network mount hangs lsof)", async () => {
    const { sys } = fakeSys({ cwdFail: new Error("lsof did not answer within 5 s") });
    const answer = await devServerService(sys).list();
    expect(answer.available && answer.servers.map((s) => [s.pid, s.cwd])).toEqual([[100, null]]);
  });

  it("answers a ps failure as unavailable", async () => {
    const { sys } = fakeSys();
    const failing: DevSys = { ...sys, run: (file, args) => (file === "ps" ? Promise.reject(new Error("ps did not answer within 5 s")) : sys.run(file, args)) };
    expect(await devServerService(failing).list()).toEqual({ available: false, reason: "ps did not answer within 5 s" });
  });
});

describe("list on Linux", () => {
  const links = {
    "/proc/100/exe": "/usr/bin/php8.3",
    "/proc/101/exe": "/usr/bin/php8.3",
    "/proc/100/cwd": "/home/me/code/fb/public",
  };

  it("reads ss, the executables and the cwd from /proc, never lsof", async () => {
    const ps = ["100 1 99 01:00 php-renamed-by-title", "101 1 99 00:59 php-renamed-by-title", "500 1 500 05:00 node dist/main.js", ""].join("\n");
    const { sys, runs } = fakeSys({ platform: "linux", links, ps });
    expect(await devServerService(sys).list()).toEqual({
      available: true,
      servers: [
        {
          pid: 100,
          runtime: "php",
          command: "php-renamed-by-title",
          cwd: "~/code/fb/public",
          ports: [{ address: "*", port: 8010 }],
          pids: [100, 101],
          startedAt: 1_000_000 - 60_000,
        },
      ],
    });
    expect(runs.map(([file]) => file)).toEqual(["ss", "ps"]);
  });

  it("answers a missing ss as unavailable", async () => {
    const { sys } = fakeSys({ platform: "linux", links, listen: errno("ENOENT") });
    expect(await devServerService(sys).list()).toEqual({ available: false, reason: "ss is not installed" });
  });
});

describe("stop", () => {
  it("sends SIGTERM to the group's processes", async () => {
    const { sys, signals } = fakeSys();
    expect(await devServerService(sys).stop(100)).toEqual({ ok: true, forced: false });
    expect(signals).toEqual([
      [100, "SIGTERM"],
      [101, "SIGTERM"],
    ]);
  });

  it("sends SIGKILL to a survivor of the grace", async () => {
    const { sys, signals } = fakeSys({ survive: [101] });
    expect(await devServerService(sys).stop(100)).toEqual({ ok: true, forced: true });
    expect(signals).toContainEqual([101, "SIGKILL"]);
    expect(signals).not.toContainEqual([100, "SIGKILL"]);
  });

  it("answers a pid that names no listed server with a 404 and signals nothing", async () => {
    const { sys, signals } = fakeSys();
    await expect(devServerService(sys).stop(500)).rejects.toMatchObject({ status: 404 });
    await expect(devServerService(sys).stop(101)).rejects.toMatchObject({ status: 404, message: "no dev server with process 101" });
    await expect(devServerService(sys).stop(4242)).rejects.toBeInstanceOf(DevServerError);
    expect(signals).toEqual([]);
  });

  it("answers a refused signal with a 409", async () => {
    const { sys } = fakeSys({ deny: [100] });
    await expect(devServerService(sys).stop(100)).rejects.toMatchObject({ status: 409, message: "not allowed to stop process 100" });
  });

  it("answers an unavailable scan with a 503", async () => {
    const { sys } = fakeSys({ listen: errno("ENOENT") });
    await expect(devServerService(sys).stop(100)).rejects.toMatchObject({ status: 503, message: "lsof is not installed" });
  });
});
