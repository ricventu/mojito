import type { CpuInfo } from "node:os";

/** Bytes an interface has carried since it came up. */
export interface Traffic {
  received: number;
  sent: number;
}

/** Ticks since boot, over all cores. */
export interface CpuTimes {
  busy: number;
  total: number;
  cores: number;
}

export function cpuTimes(cpus: Pick<CpuInfo, "times">[]): CpuTimes | null {
  if (cpus.length === 0) return null;
  let idle = 0;
  let total = 0;
  for (const { times: t } of cpus) {
    idle += t.idle;
    total += t.user + t.nice + t.sys + t.idle + t.irq;
  }
  return { busy: total - idle, total, cores: cpus.length };
}

/**
 * macOS `vm_stat`: the bytes programs hold, as Activity Monitor's "Memory Used" — app memory
 * (anonymous less purgeable), wired and compressed. "Pages free" is always near zero there: the
 * rest is file cache, given back on demand.
 */
export function parseVmStat(out: string): number | null {
  const pageSize = Number(/page size of (\d+) bytes/.exec(out)?.[1]);
  const pages = (label: string) => Number(new RegExp(`^${label}:\\s+(\\d+)\\.`, "m").exec(out)?.[1]);
  const used =
    (pages("Anonymous pages") - pages("Pages purgeable") + pages("Pages wired down") + pages("Pages occupied by compressor")) * pageSize;
  return Number.isFinite(used) ? used : null;
}

/** Linux `/proc/meminfo`: all but what the kernel says a new program could get. */
export function parseMeminfo(text: string): { used: number; total: number } | null {
  const bytes = (key: string) => Number(new RegExp(`^${key}:\\s+(\\d+) kB`, "m").exec(text)?.[1]) * 1024;
  const total = bytes("MemTotal");
  const used = total - bytes("MemAvailable");
  return Number.isFinite(used) ? { used, total } : null;
}

/**
 * macOS `netstat -ibn`: the `en*` interfaces (Wi-Fi, Ethernet), from their `<Link#…>` row — the
 * others of the same interface repeat its counters. Loopback, bridges and tunnels carry traffic that is
 * local or crosses an `en*` as well. Columns are read from the end: the address may be missing.
 */
export function parseNetstat(out: string): Map<string, Traffic> {
  const found = new Map<string, Traffic>();
  for (const line of out.split("\n")) {
    const cols = line.trim().split(/\s+/);
    const name = /^(en\d+)\*?$/.exec(cols[0])?.[1];
    if (!name || !cols[2]?.startsWith("<Link#")) continue;
    const received = Number(cols.at(-5));
    const sent = Number(cols.at(-2));
    if (Number.isFinite(received) && Number.isFinite(sent)) found.set(name, { received, sent });
  }
  return found;
}

/**
 * Linux `/proc/net/route`: the interfaces with a default route. What containers (`docker0`, `veth…`)
 * and Tailscale carry is local or crosses one of these as well.
 */
export function parseDefaultInterfaces(text: string): string[] {
  const names = text
    .split("\n")
    .map((line) => line.trim().split(/\s+/))
    .filter((cols) => cols[1] === "00000000")
    .map((cols) => cols[0]);
  return [...new Set(names)];
}

/** Linux `/proc/net/dev`, the named interfaces only. */
export function parseNetDev(text: string, names: string[]): Map<string, Traffic> {
  const found = new Map<string, Traffic>();
  for (const line of text.split("\n")) {
    const m = /^\s*([^\s:]+):\s*(.*)$/.exec(line);
    if (!m || !names.includes(m[1])) continue;
    const cols = m[2].trim().split(/\s+/).map(Number);
    if (Number.isFinite(cols[0]) && Number.isFinite(cols[8])) found.set(m[1], { received: cols[0], sent: cols[8] });
  }
  return found;
}
