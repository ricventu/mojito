import { execFile } from "node:child_process";
import type { DevServer, DevServersAnswer, DevServerStopResult } from "@mojito/shared";
import { spawnEnv } from "../env/childEnv";
import { buildServers, parseCwds, parseListeners, parseProcesses } from "./scan";

/** What the service needs from the machine: injected, so tests never signal a real process. */
export interface DevSys {
  /** Runs a command without a shell; a non-zero exit resolves with its code, a missing binary rejects with `ENOENT`. */
  run(file: string, args: string[]): Promise<{ stdout: string; code: number | null }>;
  /** `process.kill`: throws `ESRCH` for a gone process, `EPERM` for another user's. */
  kill(pid: number, signal: NodeJS.Signals): void;
  alive(pid: number): boolean;
  sleep(ms: number): Promise<void>;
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
  stop(pgid: number): Promise<DevServerStopResult>;
}

const RUN_TIMEOUT_MS = 5000;
/** SIGTERM's grace, then SIGKILL's: both well under the peer relay's 30 s. */
const TERM_GRACE_MS = 5000;
const KILL_GRACE_MS = 1000;
const POLL_MS = 200;

const LISTEN_ARGS = ["-nP", "-a", "-iTCP", "-sTCP:LISTEN", "-c", "node", "-c", "php", "-Fpcn"];
const PS_ARGS = ["-A", "-o", "pid=,ppid=,pgid=,etime=,command="];

const codeOf = (err: unknown) => (err as { code?: unknown } | null)?.code;

export function devServerService(sys: DevSys): DevServerService {
  class Unavailable extends Error {}

  async function scan(): Promise<DevServer[]> {
    let listen: { stdout: string };
    try {
      // lsof exits 1 when nothing matches: an empty answer, not a failure.
      listen = await sys.run("lsof", LISTEN_ARGS);
    } catch (err) {
      throw new Unavailable(codeOf(err) === "ENOENT" ? "lsof is not installed" : err instanceof Error ? err.message : String(err));
    }
    const listeners = parseListeners(listen.stdout);
    if (listeners.size === 0) return [];

    const procs = parseProcesses((await sys.run("ps", PS_ARGS)).stdout);
    const input = { listeners, procs, selfPid: sys.selfPid, home: sys.home, now: sys.now() };
    const servers = buildServers({ ...input, cwds: new Map() });
    if (servers.length === 0) return [];
    const pids = servers.flatMap((s) => s.pids).join(",");
    const cwds = parseCwds((await sys.run("lsof", ["-a", "-d", "cwd", "-p", pids, "-Fpn"])).stdout);
    return buildServers({ ...input, cwds });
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

    async stop(pgid) {
      let servers: DevServer[];
      try {
        servers = await scan();
      } catch (err) {
        if (err instanceof Unavailable) throw new DevServerError(503, err.message);
        throw err;
      }
      // A fresh scan: a group that stopped listening since the list may hold a reused pid.
      const server = servers.find((s) => s.pgid === pgid);
      if (!server) throw new DevServerError(404, `no dev server in process group ${pgid}`);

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
        execFile(file, args, { env, timeout: RUN_TIMEOUT_MS, maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => {
          if (!err) return resolve({ stdout, code: 0 });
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
    selfPid: process.pid,
    home,
    now: () => Date.now(),
  };
}
