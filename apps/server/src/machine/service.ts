import { readFile, statfs } from "node:fs/promises";
import { cpus, loadavg, totalmem, type CpuInfo } from "node:os";
import type { MachineStatus } from "@mojito/shared";
import { systemRunTool, type RunTool } from "../env/runTool";
import { cpuTimes, parseDefaultInterfaces, parseMeminfo, parseNetDev, parseNetstat, parseVmStat, type CpuTimes, type Traffic } from "./parse";

/** What the service needs from the machine: injected, so tests bring their own clock and counters. */
export interface MachineSys {
  platform: NodeJS.Platform;
  home: string;
  cpus(): Pick<CpuInfo, "times">[];
  /** Over 1, 5 and 15 minutes. */
  loadavg(): number[];
  totalmem(): number;
  run: RunTool;
  readFile(path: string): Promise<string>;
  statfs(path: string): Promise<{ bsize: number; blocks: number; bfree: number; bavail: number }>;
  sleep(ms: number): Promise<void>;
  now(): number;
}

export interface MachineService {
  read(): Promise<MachineStatus>;
}

/** The counters a rate is the difference of. */
interface Counters {
  at: number;
  cpu: CpuTimes | null;
  network: Map<string, Traffic> | null;
}

/** With no recent reading to measure from, how long the first one waits for its second look. */
const FIRST_WINDOW_MS = 500;
/** A reading this fresh is answered again: two clients polling must not shorten each other's window. */
const FRESH_MS = 1000;
/** A reading older than three of the page's polls is no base: its average would hide what happens now. */
const BASE_MAX_AGE_MS = 15_000;

/**
 * This machine's CPU, memory, disk and network. Nothing runs between requests: CPU and network are
 * averages since the previous reading, which the page's poll keeps a few seconds old. A part that
 * cannot be read is null, never an error.
 */
export function machineService(sys: MachineSys): MachineService {
  const linux = sys.platform === "linux";
  const orNull = <T>(read: () => Promise<T | null>) => read().catch(() => null);

  async function network(): Promise<Map<string, Traffic> | null> {
    const found = linux
      ? parseNetDev(await sys.readFile("/proc/net/dev"), parseDefaultInterfaces(await sys.readFile("/proc/net/route")))
      : parseNetstat((await sys.run("netstat", ["-ibn"])).stdout);
    return found.size > 0 ? found : null;
  }

  async function memory(): Promise<MachineStatus["memory"]> {
    if (linux) return parseMeminfo(await sys.readFile("/proc/meminfo"));
    const used = parseVmStat((await sys.run("vm_stat", [])).stdout);
    return used === null ? null : { used, total: sys.totalmem() };
  }

  async function disk(): Promise<MachineStatus["disk"]> {
    const fs = await sys.statfs(sys.home);
    return { used: (fs.blocks - fs.bfree) * fs.bsize, free: fs.bavail * fs.bsize, total: fs.blocks * fs.bsize };
  }

  async function counters(): Promise<Counters> {
    const net = await orNull(network);
    // Dated once the slow read is in, beside the CPU's own.
    return { at: sys.now(), cpu: cpuTimes(sys.cpus()), network: net };
  }

  let last: { counters: Counters; status: MachineStatus } | null = null;
  let running: Promise<MachineStatus> | null = null;

  /** The age of the last reading; a clock set back makes it no reading at all. */
  const age = () => {
    const ms = last ? sys.now() - last.counters.at : Infinity;
    return ms >= 0 ? ms : Infinity;
  };

  async function measure(): Promise<MachineStatus> {
    let base = age() <= BASE_MAX_AGE_MS ? last!.counters : null;
    if (!base) {
      base = await counters();
      await sys.sleep(FIRST_WINDOW_MS);
    }
    const [next, mem, dsk] = await Promise.all([counters(), orNull(memory), orNull(disk)]);
    const status: MachineStatus = { at: next.at, cpu: cpuLoad(base, next, sys.loadavg()), memory: mem, disk: dsk, network: rates(base, next) };
    last = { counters: next, status };
    return status;
  }

  return {
    read() {
      if (running) return running;
      if (last && age() < FRESH_MS) return Promise.resolve(last.status);
      running = measure().finally(() => {
        running = null;
      });
      return running;
    },
  };
}

function cpuLoad(from: Counters, to: Counters, [one, five, fifteen]: number[]): MachineStatus["cpu"] {
  if (!from.cpu || !to.cpu) return null;
  const total = to.cpu.total - from.cpu.total;
  if (total <= 0) return null;
  const share = ((to.cpu.busy - from.cpu.busy) / total) * 100;
  return { percent: Math.min(100, Math.max(0, share)), cores: to.cpu.cores, load: [one, five, fifteen] };
}

/** Per interface, then summed: one that just came up brings its whole history, not a rate. */
function rates(from: Counters, to: Counters): MachineStatus["network"] {
  const seconds = (to.at - from.at) / 1000;
  if (!from.network || !to.network || seconds <= 0) return null;
  let received = 0;
  let sent = 0;
  for (const [name, now] of to.network) {
    const before = from.network.get(name);
    if (!before) continue;
    // A counter that went back started over with its interface.
    received += Math.max(0, now.received - before.received);
    sent += Math.max(0, now.sent - before.sent);
  }
  return { received: received / seconds, sent: sent / seconds };
}

/** The real machine. */
export function systemMachineSys(home: string): MachineSys {
  return {
    platform: process.platform,
    home,
    cpus,
    loadavg,
    totalmem,
    run: systemRunTool(),
    readFile: (path) => readFile(path, "utf8"),
    statfs: (path) => statfs(path),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => Date.now(),
  };
}
