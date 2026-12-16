import type { MachineStatus } from "@mojito/shared";
import { ApiError } from "./api";

const UNITS = ["KB", "MB", "GB", "TB"];

/** Two figures at most before the unit's own step: `0.3 KB`, `340 KB`, `1.3 MB`, `32 GB` (1024-based, as `df -h`). */
export function sizeText(bytes: number): string {
  let n = bytes / 1024;
  let unit = 0;
  while (Math.round(n) >= 1024 && unit < UNITS.length - 1) {
    n /= 1024;
    unit++;
  }
  return `${n < 9.95 ? Number(n.toFixed(1)) : Math.round(n)} ${UNITS[unit]}`;
}

/** Memory or disk this full is worth a warning; a busy CPU is only a machine at work. */
const TIGHT_PERCENT = 90;

/** One bar: `percent` is its fill, `tight` its warning. */
export interface Gauge {
  value: string;
  /** Said after the value, quieter. */
  beside?: string;
  detail: string;
  percent: number;
  tight: boolean;
}

export interface MachineView {
  cpu: Gauge | null;
  memory: Gauge | null;
  disk: Gauge | null;
  network: { received: string; sent: string } | null;
}

/** What the strip says. A part the machine could not read stays null. */
export function machineView({ cpu, memory, disk, network }: MachineStatus): MachineView {
  const memoryPercent = memory ? Math.round((memory.used / memory.total) * 100) : 0;
  // As df: on what a program may write, so a disk with nothing left reads 100%, reserved blocks or not.
  const diskPercent = disk ? Math.round((disk.used / (disk.used + disk.free)) * 100) : 0;
  return {
    cpu: cpu && {
      value: `${Math.round(cpu.percent)}%`,
      beside: cpu.cores === 1 ? "of 1 core" : `of ${cpu.cores} cores`,
      // Two decimals, as `uptime`: over 1, 5 and 15 minutes, to read against the cores.
      detail: `Load ${cpu.load.map((n) => n.toFixed(2)).join(" ")}`,
      percent: Math.round(cpu.percent),
      tight: false,
    },
    memory: memory && {
      value: `${memoryPercent}%`,
      detail: `${sizeText(memory.used)} of ${sizeText(memory.total)}`,
      percent: memoryPercent,
      tight: memoryPercent >= TIGHT_PERCENT,
    },
    // What is left is what one decides on, so it leads.
    disk: disk && {
      value: `${sizeText(disk.free)} free`,
      detail: `${diskPercent}% of ${sizeText(disk.total)} used`,
      percent: diskPercent,
      tight: diskPercent >= TIGHT_PERCENT,
    },
    network: network && { received: `${sizeText(network.received)}/s`, sent: `${sizeText(network.sent)}/s` },
  };
}

/** A peer on an older Mojito answers the relay's catch-all 404. */
export function machineError(err: unknown, host: string | null): string {
  if (host !== null && err instanceof ApiError && err.status === 404 && err.message === "not found") {
    return `${host} runs an older Mojito, update it to see how loaded it is`;
  }
  return err instanceof Error ? err.message : "unknown error";
}

/**
 * The failure to show, given the one shown before. A query that never got an answer drops its error
 * each time it asks again; without holding it, a peer that always fails (an older Mojito) would swap its
 * message for the empty readings at every poll.
 */
export function heldError(held: unknown, q: { data: MachineStatus | undefined; error: unknown }): unknown {
  return q.error ?? (q.data ? null : held);
}
