import { basename } from "node:path";
import type { DevRuntime, DevServer, DevServerPort } from "@mojito/shared";

/** One `ps` row. */
export interface Proc {
  pid: number;
  ppid: number;
  pgid: number;
  /** Seconds since it started. */
  elapsed: number;
  command: string;
}

/** `node`, `php`, optionally followed by a version (`php8.4`, `node22`); `php-fpm` is no dev server. */
const RUNTIME = /^(node|php)(\d+(\.\d+)*)?$/;

/** The runtime of an executable's name (`node`, `php84`). */
export function runtimeOfName(name: string): DevRuntime | null {
  const match = RUNTIME.exec(basename(name.trim()));
  return match ? (match[1] as DevRuntime) : null;
}

/** The runtime of a command line, by its first word: the fallback when the executable is unknown. */
export function runtimeOf(command: string): DevRuntime | null {
  return runtimeOfName(command.trimStart().split(/\s/, 1)[0] ?? "");
}

/**
 * A process's runtime: by its executable's name when known (`exes`), since a node may rename
 * itself (`next dev`'s server reads `next-server (v15…)` in ps), else by its command line.
 */
function runtimeOfProc(p: Proc, exes: Map<number, string>): DevRuntime | null {
  const exe = exes.get(p.pid);
  return exe === undefined ? runtimeOf(p.command) : runtimeOfName(exe);
}

/** lsof's `-F` output as `pid → [field letter, value][]`, the fields in order. */
function lsofFields(out: string): Map<number, [string, string][]> {
  const byPid = new Map<number, [string, string][]>();
  let current: [string, string][] | null = null;
  for (const line of out.split("\n")) {
    if (!line) continue;
    const field = line[0];
    const value = line.slice(1);
    if (field === "p") {
      const pid = Number(value);
      current = byPid.get(pid) ?? [];
      byPid.set(pid, current);
    } else if (current) {
      current.push([field, value]);
    }
  }
  return byPid;
}

/** `*:8010`, `127.0.0.1:8700`, `[::1]:5173`. */
function parseAddress(name: string): DevServerPort | null {
  const colon = name.lastIndexOf(":");
  if (colon < 0) return null;
  const port = Number(name.slice(colon + 1));
  if (!Number.isInteger(port) || port <= 0) return null;
  const address = name.slice(0, colon).replace(/^\[(.*)\]$/, "$1");
  return { address, port };
}

/** `lsof -nP -a -iTCP -sTCP:LISTEN … -Fpcn`: each pid's listening sockets, deduped. */
export function parseListeners(out: string): Map<number, DevServerPort[]> {
  const result = new Map<number, DevServerPort[]>();
  for (const [pid, fields] of lsofFields(out)) {
    const ports: DevServerPort[] = [];
    for (const [field, value] of fields) {
      if (field !== "n") continue;
      const port = parseAddress(value);
      if (port && !ports.some((p) => p.address === port.address && p.port === port.port)) ports.push(port);
    }
    if (ports.length) result.set(pid, ports);
  }
  return result;
}

/** lsof's `c` field per pid: on macOS the kernel's name of the executable, which a renamed process keeps. */
export function parseLsofNames(out: string): Map<number, string> {
  const result = new Map<number, string>();
  for (const [pid, fields] of lsofFields(out)) {
    const name = fields.find(([field]) => field === "c");
    if (name) result.set(pid, name[1]);
  }
  return result;
}

/**
 * `ss -Hltnp` (Linux): each pid's listening sockets. lsof is no use there: it skips a process whose
 * name holds a `)`, as `next-server (v15…)` does. Another user's sockets carry no pid and are left out.
 */
export function parseSsListeners(out: string): Map<number, DevServerPort[]> {
  const result = new Map<number, DevServerPort[]>();
  for (const line of out.split("\n")) {
    const fields = line.trim().split(/\s+/);
    if (fields.length < 5) continue;
    // `127.0.0.53%lo:53`, `[fe80::1%eth0]:9000`: the interface is no part of the address.
    const port = parseAddress(fields[3].replace(/%[^\]:]+(?=\]?:\d+$)/, ""));
    if (!port) continue;
    for (const match of fields.slice(5).join(" ").matchAll(/pid=(\d+)/g)) {
      const pid = Number(match[1]);
      const ports = result.get(pid) ?? [];
      if (!ports.some((p) => p.address === port.address && p.port === port.port)) ports.push(port);
      result.set(pid, ports);
    }
  }
  return result;
}

/** `lsof -a -d cwd -p … -Fpn`: each pid's working directory. */
export function parseCwds(out: string): Map<number, string> {
  const result = new Map<number, string>();
  for (const [pid, fields] of lsofFields(out)) {
    const name = fields.find(([field]) => field === "n");
    if (name) result.set(pid, name[1]);
  }
  return result;
}

/** ps's `etime`: `[[dd-]hh:]mm:ss`. */
export function parseEtime(raw: string): number {
  const [days, clock] = raw.includes("-") ? raw.split("-", 2) : ["0", raw];
  const parts = clock.split(":").map(Number);
  while (parts.length < 3) parts.unshift(0);
  const [h, m, s] = parts;
  return Number(days) * 86400 + h * 3600 + m * 60 + s;
}

/** `ps -A -o pid=,ppid=,pgid=,etime=,command=`. */
export function parseProcesses(out: string): Map<number, Proc> {
  const result = new Map<number, Proc>();
  for (const line of out.split("\n")) {
    const match = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(line);
    if (!match) continue;
    const pid = Number(match[1]);
    result.set(pid, { pid, ppid: Number(match[2]), pgid: Number(match[3]), elapsed: parseEtime(match[4]), command: match[5] });
  }
  return result;
}

/**
 * What Stop signals in a group: each listener and its php/node ancestors in the same group. The
 * chain stops at any other executable, another group or Mojito itself — a server started without
 * job control shares the group of the shell or the claude that started it, and those must live.
 */
export function signalSet(
  pgid: number,
  listenerPids: number[],
  procs: Map<number, Proc>,
  selfPid?: number,
  exes: Map<number, string> = new Map(),
): number[] {
  const set = new Set<number>();
  for (const pid of listenerPids) {
    let p = procs.get(pid);
    while (p && p.pid > 1 && p.pid !== selfPid && p.pgid === pgid && runtimeOfProc(p, exes) && !set.has(p.pid)) {
      set.add(p.pid);
      p = procs.get(p.ppid);
    }
  }
  return [...set].sort((a, b) => a - b);
}

const tilde = (text: string, home: string) => text.split(`${home}/`).join("~/");

/** The command line with its executable by basename and HOME as `~`. */
function shortCommand(command: string, home: string, exe?: string): string {
  const trimmed = command.trim();
  // A known executable cuts a path with spaces (`…/Application Support/Herd/bin/php84 -S …`) right.
  if (exe) {
    const at = trimmed.indexOf(`/${exe}`);
    const end = at + exe.length + 1;
    if (at >= 0 && !trimmed.slice(0, at).includes(" -") && (end === trimmed.length || /\s/.test(trimmed[end]))) {
      return tilde(exe + trimmed.slice(end), home);
    }
  }
  const space = trimmed.search(/\s/);
  const first = space < 0 ? trimmed : trimmed.slice(0, space);
  const rest = space < 0 ? "" : trimmed.slice(space);
  return tilde(basename(first) + rest, home);
}

export interface BuildInput {
  listeners: Map<number, DevServerPort[]>;
  procs: Map<number, Proc>;
  /** Executable names where known (lsof's `c` on macOS, `/proc/<pid>/exe` on Linux). */
  exes?: Map<number, string>;
  cwds: Map<number, string>;
  selfPid: number;
  home: string;
  now: number;
}

/** The pid whose command and cwd name a server: the oldest of its topmost processes. */
export function representative(pids: number[], procs: Map<number, Proc>): number {
  const inSet = new Set(pids);
  const tops = pids.filter((pid) => !inSet.has(procs.get(pid)?.ppid ?? -1));
  const pool = tops.length ? tops : pids;
  return pool.reduce((best, pid) => ((procs.get(pid)?.elapsed ?? 0) > (procs.get(best)?.elapsed ?? 0) ? pid : best));
}

/**
 * The listening php/node processes as servers, Mojito's own group left out, sorted by first port.
 * A server is one process group and one top command: `php -S`'s workers (orphans, each its own
 * top, same command) are one; a php and a node one shell started without job control (same group,
 * different commands) are two.
 */
export function buildServers({ listeners, procs, exes = new Map(), cwds, selfPid, home, now }: BuildInput): DevServer[] {
  const selfPgid = procs.get(selfPid)?.pgid;
  const groups = new Map<string, { pgid: number; listenerPids: number[] }>();
  for (const pid of listeners.keys()) {
    const p = procs.get(pid);
    if (!p || !runtimeOfProc(p, exes) || pid === selfPid || p.pgid === selfPgid) continue;
    const chain = signalSet(p.pgid, [pid], procs, selfPid, exes);
    const top = procs.get(representative(chain, procs))!;
    const key = `${p.pgid}\0${top.command}`;
    const group = groups.get(key) ?? { pgid: p.pgid, listenerPids: [] };
    group.listenerPids.push(pid);
    groups.set(key, group);
  }

  const servers: DevServer[] = [];
  for (const { pgid, listenerPids } of groups.values()) {
    const pids = signalSet(pgid, listenerPids, procs, selfPid, exes);
    const top = procs.get(representative(pids, procs))!;
    const ports: DevServerPort[] = [];
    for (const pid of listenerPids) {
      for (const port of listeners.get(pid) ?? []) {
        if (!ports.some((p) => p.address === port.address && p.port === port.port)) ports.push(port);
      }
    }
    ports.sort((a, b) => a.port - b.port || a.address.localeCompare(b.address, "en"));
    const cwd = cwds.get(top.pid);
    servers.push({
      pid: top.pid,
      runtime: runtimeOfProc(top, exes)!,
      command: shortCommand(top.command, home, exes.get(top.pid)),
      cwd: cwd ? (cwd === home ? "~" : tilde(cwd, home)) : null,
      ports,
      pids,
      startedAt: now - Math.max(...pids.map((pid) => procs.get(pid)?.elapsed ?? 0)) * 1000,
    });
  }
  return servers.sort((a, b) => a.ports[0].port - b.ports[0].port);
}
