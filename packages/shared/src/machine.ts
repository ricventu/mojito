// A machine's load on the Services page: CPU, memory, disk and network, read on demand. Spec
// `2026-12-16-machine-status-design.md`. No zod here (the board imports the barrel).

/** A part the machine could not read is null, the others stand. All sizes are bytes. */
export interface MachineStatus {
  /** Epoch ms of the reading. */
  at: number;
  /** Busy share of all cores (0-100), averaged since the previous reading; the load averages over 1, 5 and 15 minutes. */
  cpu: { percent: number; cores: number; load: [number, number, number] } | null;
  /** `used` leaves out what the system can reclaim at once (caches): what programs really hold. */
  memory: { used: number; total: number } | null;
  /** The volume HOME is on. `free` is what a program may still write, so `used + free` can be under `total`. */
  disk: { used: number; free: number; total: number } | null;
  /** Bytes per second over the machine's own interfaces, averaged since the previous reading. */
  network: { received: number; sent: number } | null;
}
