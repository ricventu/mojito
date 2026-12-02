import { describe, expect, it } from "vitest";
import {
  buildServers,
  parseCwds,
  parseEtime,
  parseListeners,
  parseProcesses,
  runtimeOf,
  signalSet,
} from "../../src/devservers/scan";

const home = "/Users/me";
const PHP = "/opt/homebrew/Cellar/php@8.4/8.4.25/bin/php";
const SERVER = `${PHP} -S 0.0.0.0:8010 /Users/me/code/fb/backend/vendor/laravel/framework/src/Illuminate/Foundation/Console/../resources/server.php`;

describe("parseListeners", () => {
  it("reads lsof's -F fields, one port per address", () => {
    const out = ["p100", "cphp", "f7", "n*:8010", "p200", "cnode", "f21", "n127.0.0.1:5173", "f22", "n[::1]:5173", "f23", "n[::1]:5173", ""].join("\n");
    expect(parseListeners(out)).toEqual(
      new Map([
        [100, [{ address: "*", port: 8010 }]],
        [200, [{ address: "127.0.0.1", port: 5173 }, { address: "::1", port: 5173 }]],
      ]),
    );
  });

  it("reads an empty answer", () => {
    expect(parseListeners("")).toEqual(new Map());
  });
});

describe("parseCwds", () => {
  it("reads lsof's cwd fields", () => {
    expect(parseCwds(["p100", "fcwd", "n/Users/me/code/fb/backend/public", "p200", "fcwd", "n/srv/a b", ""].join("\n"))).toEqual(
      new Map([
        [100, "/Users/me/code/fb/backend/public"],
        [200, "/srv/a b"],
      ]),
    );
  });
});

describe("parseEtime", () => {
  it.each([
    ["03:33", 213],
    ["17:06:30", 17 * 3600 + 6 * 60 + 30],
    ["2-01:02:03", 2 * 86400 + 3600 + 123],
  ])("%s", (raw, seconds) => {
    expect(parseEtime(raw)).toBe(seconds);
  });
});

describe("parseProcesses", () => {
  it("keeps the command's spaces", () => {
    const out = `  75966     1 75921    17:06:30 ${SERVER}\n83781 1 83781 12:43:29 node dist/main.js\n`;
    expect(parseProcesses(out).get(75966)).toEqual({ pid: 75966, ppid: 1, pgid: 75921, elapsed: 61590, command: SERVER });
    expect(parseProcesses(out).get(83781)?.command).toBe("node dist/main.js");
  });
});

describe("runtimeOf", () => {
  it.each([
    [SERVER, "php"],
    ["php8.4 artisan serve", "php"],
    ["node /x/vite.js", "node"],
    ["/usr/local/bin/node22 x", "node"],
    ["php-fpm: master process", null],
    ["nodemon x", null],
    ["bash -c node x", null],
  ])("%s", (command, runtime) => {
    expect(runtimeOf(command)).toBe(runtime);
  });
});

const proc = (pid: number, ppid: number, pgid: number, command: string, elapsed = 10) => ({ pid, ppid, pgid, elapsed, command });
const table = (...rows: ReturnType<typeof proc>[]) => new Map(rows.map((r) => [r.pid, r]));

describe("signalSet", () => {
  it("takes the listener's php/node ancestors in its group, and stops at anything else", () => {
    const procs = table(
      proc(10, 1, 10, "claude"),
      proc(11, 10, 10, "/bin/bash -c pnpm dev"),
      proc(12, 11, 10, "node /x/pnpm dev"),
      proc(13, 12, 10, "node /x/vite.js"),
    );
    expect(signalSet(10, [13], procs)).toEqual([12, 13]);
  });

  it("stops at another group and at the self pid", () => {
    const procs = table(proc(20, 1, 20, "node a"), proc(21, 20, 21, "node b"), proc(30, 1, 30, "node mojito"), proc(31, 30, 30, "node c"));
    expect(signalSet(21, [21], procs)).toEqual([21]);
    expect(signalSet(30, [31], procs, 30)).toEqual([31]);
  });
});

describe("buildServers", () => {
  const now = 1_800_000_000_000;

  it("groups the workers of one php -S into one server", () => {
    const procs = table(
      ...[75966, 75967, 75968].map((pid, i) => proc(pid, 1, 75921, SERVER, 1000 - i)),
      proc(83781, 1, 83781, "node dist/main.js"),
    );
    const listeners = new Map([
      [75966, [{ address: "*", port: 8010 }]],
      [75967, [{ address: "*", port: 8010 }]],
      [75968, [{ address: "*", port: 8010 }]],
      [83781, [{ address: "*", port: 8700 }]],
    ]);
    const servers = buildServers({
      listeners,
      procs,
      cwds: new Map([[75966, "/Users/me/code/fb/backend/public"]]),
      selfPid: 83781,
      home,
      now,
    });
    expect(servers).toEqual([
      {
        pid: 75966,
        runtime: "php",
        command:
          "php -S 0.0.0.0:8010 ~/code/fb/backend/vendor/laravel/framework/src/Illuminate/Foundation/Console/../resources/server.php",
        cwd: "~/code/fb/backend/public",
        ports: [{ address: "*", port: 8010 }],
        pids: [75966, 75967, 75968],
        startedAt: now - 1000_000,
      },
    ]);
  });

  it("never lists Mojito's own group, its dev Vite included", () => {
    const procs = table(proc(40, 1, 40, "node pnpm dev"), proc(41, 40, 40, "node tsx main.ts"), proc(42, 40, 40, "node vite.js"));
    const listeners = new Map([
      [41, [{ address: "127.0.0.1", port: 3700 }]],
      [42, [{ address: "::1", port: 5173 }]],
    ]);
    expect(buildServers({ listeners, procs, cwds: new Map(), selfPid: 41, home, now })).toEqual([]);
  });

  it("skips listeners that are not php or node, or that ps no longer shows", () => {
    const procs = table(proc(50, 1, 50, "php-fpm: master process"));
    const listeners = new Map([
      [50, [{ address: "127.0.0.1", port: 9000 }]],
      [51, [{ address: "*", port: 3000 }]],
    ]);
    expect(buildServers({ listeners, procs, cwds: new Map(), selfPid: 1, home, now })).toEqual([]);
  });

  it("names the topmost process, sorts ports and servers by port", () => {
    const procs = table(
      proc(60, 1, 60, "/bin/zsh"),
      proc(61, 60, 61, "node /Users/me/.pnpm/pnpm.cjs dev", 50),
      proc(62, 61, 61, "node /Users/me/code/app/node_modules/.bin/next dev", 40),
      proc(70, 1, 70, "php artisan serve", 5),
    );
    const listeners = new Map([
      [62, [{ address: "::", port: 3001 }, { address: "*", port: 3000 }]],
      [70, [{ address: "127.0.0.1", port: 2000 }]],
    ]);
    const servers = buildServers({ listeners, procs, cwds: new Map([[61, "/Users/me/code/app"]]), selfPid: 1, home, now });
    expect(servers.map((s) => s.pid)).toEqual([70, 61]);
    expect(servers[1]).toMatchObject({
      runtime: "node",
      command: "node ~/.pnpm/pnpm.cjs dev",
      cwd: "~/code/app",
      ports: [
        { address: "*", port: 3000 },
        { address: "::", port: 3001 },
      ],
      pids: [61, 62],
      startedAt: now - 50_000,
    });
    expect(servers[0].cwd).toBeNull();
  });

  it("keeps apart two servers one shell started without job control", () => {
    const procs = table(
      proc(80, 1, 80, "claude"),
      proc(81, 80, 80, "/bin/bash -c php -S … & node …", 30),
      proc(82, 81, 80, "php -S 127.0.0.1:8799", 20),
      proc(83, 81, 80, "node -e server", 25),
    );
    const listeners = new Map([
      [82, [{ address: "127.0.0.1", port: 8799 }]],
      [83, [{ address: "*", port: 8798 }]],
    ]);
    const servers = buildServers({ listeners, procs, cwds: new Map(), selfPid: 1, home, now });
    expect(servers.map((s) => [s.pid, s.runtime, s.pids])).toEqual([
      [83, "node", [83]],
      [82, "php", [82]],
    ]);
  });
});
