// Dev servers on the Docker page: every php or node process listening on a TCP port, grouped into
// servers (one process group and one top command), with Stop and Open. Spec `2026-12-02-dev-servers-design.md`. No zod here (the
// board imports the barrel).

export type DevRuntime = "node" | "php";

/** One listening socket: `*`, `0.0.0.0`, `::`, `127.0.0.1`, `::1` or an interface's address. */
export interface DevServerPort {
  address: string;
  port: number;
}

export interface DevServer {
  /** Its oldest topmost process: what Stop addresses, and what keys a row. */
  pid: number;
  runtime: DevRuntime;
  /** Its topmost php/node process's command line: the executable by basename, HOME as `~`. */
  command: string;
  /** That process's working directory, HOME as `~`; null when it could not be read. */
  cwd: string | null;
  /** Sorted by port, then address. */
  ports: DevServerPort[];
  /** What Stop signals: the listeners and their php/node ancestors in the group. */
  pids: number[];
  /** Epoch ms of its oldest process. */
  startedAt: number;
}

export type DevServersAnswer = { available: true; servers: DevServer[] } | { available: false; reason: string };

export interface DevServerStopResult {
  ok: true;
  /** Something outlived the SIGTERM grace and got a SIGKILL. */
  forced: boolean;
}

/** A process id as a path segment. */
export function isPid(value: string): boolean {
  return /^[1-9]\d{0,9}$/.test(value);
}
