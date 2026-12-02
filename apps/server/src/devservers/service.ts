import { execFile } from "node:child_process";
import { readlink } from "node:fs/promises";
import { basename } from "node:path";
import type { DevServer, DevServersAnswer, DevServerStopResult } from "@mojito/shared";
import { spawnEnv } from "../env/childEnv";
import { buildServers, parseCwds, parseListeners, parseLsofNames, parseProcesses, parseSsListeners } from "./scan";

/** What the service needs from the machine: injected, so tests never signal a real process. */
export interface DevSys {
  /** Runs a command without a shell; a non-zero exit resolves with its code, a missing binary rejects with `ENOENT`. */
  run(file: string, args: string[]): Promise<{ stdout: string; code: number | null }>;
  /** `process.kill`: throws `ESRCH` for a gone process, `EPERM` for another user's. */
  kill(pid: number, signal: NodeJS.Signals): void;
  alive(pid: number): boolean;
  sleep(ms: number): Promise<void>;
  /** A symlink's target (`/proc/<pid>/exe`, `/proc/<pid>/cwd`), null when it cannot be read. */
  readlink(path: string): Promise<string | null>;
  platform: NodeJS.Platform;
  selfPid: number;
  home: string;
  now(): number;
}

export class DevServerError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface DevServerService {
  list(): Promise<DevServersAnswer>;
  stop(pid: number): Promise<DevServerStopResult>;
}

const RUN_TIMEOUT_MS = 5000;
const MAX_BUFFER = 8 * 1024 * 1024;
/** SIGTERM's grace, then SIGKILL's: both well under the peer relay's 30 s. */
const TERM_GRACE_MS = 5000;
const KILL_GRACE_MS = 1000;
const POLL_MS = 200;

/** Every listening TCP socket of this user's processes: the runtime is decided afterwards, by executable. */
const LSOF_ARGS = ["-nP", "-a", "-iTCP", "-sTCP:LISTEN", "-Fpcn"];
const SS_ARGS = ["-Hltnp"];
const PS_ARGS = ["-A", "-o", "pid=,ppid=,pgid=,etime=,command="];

const codeOf = (err: unknown) => (err as { code?: unknown } | null)?.code;
const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

export function devServerService(sys: DevSys): DevServerService {
  class Unavailable extends Error {}
  const linux = sys.platform === "linux";

  /** The listing tools must answer; a failure makes the list unavailable, not a 500. */
  async function must(file: string, args: string[]): Promise<string> {
    try {
      // lsof exits 1 when nothing matches: an empty answer, not a failure.
      return (await sys.run(file, args)).stdout;
    } catch (err) {
      throw new Unavailable(codeOf(err) === "ENOENT" ? `${file} is not installed` : messageOf(err));
    }
  }

  /** A link's last segment, or null: `/usr/bin/node (deleted)` (upgraded under it) is still node. */
  async function linkName(path: string): Promise<string | null> {
    const target = await sys.readlink(path).catch(() => null);
    return target ? basename(target).replace(/ \(deleted\)$/, "") : null;
  }

  /** The working directories, best effort: a stale network mount can hang lsof, and it only names a row. */
  async function cwdsOf(pids: number[]): Promise<Map<number, string>> {
    if (linux) {
      const entries = await Promise.all(pids.map(async (pid) => [pid, await sys.readlink(`/proc/${pid}/cwd`).catch(() => null)] as const));
      return new Map(entries.filter((e): e is readonly [number, string] => e[1] !== null));
    }
    try {
      return parseCwds((await sys.run("lsof", ["-a", "-d", "cwd", "-p", pids.join(","), "-Fpn"])).stdout);
    } catch {
      return new Map();
    }
  }

  async function scan(): Promise<DevServer[]> {
    // Linux: ss, since lsof skips a process whose name holds a `)` (`next-server (v15…)`); the
    // executables from /proc, since such a process renames itself. macOS: lsof, whose `c` is the
    // kernel's name of the executable and survives a rename.
    const listenOut = await must(linux ? "ss" : "lsof", linux ? SS_ARGS : LSOF_ARGS);
    const listeners = linux ? parseSsListeners(listenOut) : parseListeners(listenOut);
    if (listeners.size === 0) return [];
    const procs = parseProcesses(await must("ps", PS_ARGS));

    let exes = new Map<number, string>();
    if (linux) {
      const pids = new Set<number>();
      for (const pid of listeners.keys()) {
        for (let p = procs.get(pid); p && p.pid > 1 && !pids.has(p.pid); p = procs.get(p.ppid)) pids.add(p.pid);
      }
      const names = await Promise.all([...pids].map(async (pid) => [pid, await linkName(`/proc/${pid}/exe`)] as const));
      exes = new Map(names.filter((e): e is readonly [number, string] => e[1] !== null));
    } else {
      exes = parseLsofNames(listenOut);
    }

    const input = { listeners, procs, exes, selfPid: sys.selfPid, home: sys.home, now: sys.now() };
    const servers = buildServers({ ...input, cwds: new Map() });
    if (servers.length === 0) return [];
    return buildServers({ ...input, cwds: await cwdsOf(servers.flatMap((s) => s.pids)) });
  }

  /** Waits until none of `pids` is alive, up to `ms`; answers the survivors. */
  async function waitGone(pids: number[], ms: number): Promise<number[]> {
    for (let waited = 0; ; waited += POLL_MS) {
      const left = pids.filter((pid) => sys.alive(pid));
      if (left.length === 0 || waited >= ms) return left;
      await sys.sleep(POLL_MS);
    }
  }

  function signal(pids: number[], sig: NodeJS.Signals) {
    for (const pid of pids) {
      try {
        sys.kill(pid, sig);
      } catch (err) {
        if (codeOf(err) === "ESRCH") continue;
        if (codeOf(err) === "EPERM") throw new DevServerError(409, `not allowed to stop process ${pid}`);
        throw err;
      }
    }
  }

  return {
    async list() {
      try {
        return { available: true, servers: await scan() };
      } catch (err) {
        if (err instanceof Unavailable) return { available: false, reason: err.message };
        throw err;
      }
    },

    async stop(pid) {
      let servers: DevServer[];
      try {
        servers = await scan();
      } catch (err) {
        if (err instanceof Unavailable) throw new DevServerError(503, err.message);
        throw err;
      }
      // A fresh scan: a pid that no longer tops a listening server may have been reused.
      const server = servers.find((s) => s.pid === pid);
      if (!server) throw new DevServerError(404, `no dev server with process ${pid}`);

      signal(server.pids, "SIGTERM");
      const survivors = await waitGone(server.pids, TERM_GRACE_MS);
      if (survivors.length === 0) return { ok: true, forced: false };
      signal(survivors, "SIGKILL");
      const stuck = await waitGone(survivors, KILL_GRACE_MS);
      if (stuck.length) throw new DevServerError(502, `process ${stuck[0]} did not stop`);
      return { ok: true, forced: true };
    },
  };
}

/** The real machine. */
export function systemDevSys(home: string): DevSys {
  const env = { ...spawnEnv(), LC_ALL: "C" };
  return {
    run: (file, args) =>
      new Promise((resolve, reject) => {
        execFile(file, args, { env, timeout: RUN_TIMEOUT_MS, maxBuffer: MAX_BUFFER }, (err, stdout) => {
          if (!err) return resolve({ stdout, code: 0 });
          // Node kills the child on an overflow too: tell it apart from a timeout.
          if (codeOf(err) === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") return reject(new Error(`${file} answered more than ${MAX_BUFFER / 1024 / 1024} MB`));
          if (err.killed) return reject(new Error(`${file} did not answer within ${RUN_TIMEOUT_MS / 1000} s`));
          if (typeof err.code === "number") return resolve({ stdout, code: err.code });
          reject(err);
        });
      }),
    kill: (pid, sig) => process.kill(pid, sig),
    alive: (pid) => {
      try {
        process.kill(pid, 0);
        return true;
      } catch (err) {
        return codeOf(err) === "EPERM";
      }
    },
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    readlink: (path) => readlink(path).catch(() => null),
    platform: process.platform,
    selfPid: process.pid,
    home,
    now: () => Date.now(),
  };
}
