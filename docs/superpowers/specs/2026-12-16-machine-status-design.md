# The machine's load on the Services page

## Why

The Services page lists what runs on each machine, not how the machine copes with it. CPU, memory,
disk and network belong above the containers and the dev servers, for this instance and its peers.

## Decided with the human

- The figures are the **whole machine's**, not each container's or dev server's.

## Approaches

1. **Read on demand from the system's own sources** (chosen): `os.cpus()`, `statfs`, and `vm_stat` /
   `netstat` on macOS, `/proc` on Linux. No dependency, nothing running while nobody looks.
2. A background sampler with a history: charts, but a timer on every machine for a page rarely open.
3. A library (`systeminformation`): the same commands behind a dependency.

## Design

- `GET /api/machine` → `MachineStatus`, on the peer relay's table (read only). Always a 200: a part
  that cannot be read is null, the others stand.
- **Rates** (CPU, network) are averages since the previous reading, which the page's 5 s poll keeps
  fresh. With none, or one older than 15 s, the request takes two readings 500 ms apart. Requests
  together, or within 1 s, get the same answer.
- **Load averages** (1, 5, 15 minutes, `os.loadavg()`) stand under the CPU bar, the cores beside its
  percentage: a load is read against them.
- **Memory** is what programs hold. macOS: anonymous less purgeable, wired, compressed (Activity
  Monitor's figure; "free" is always near zero there). Linux: total less `MemAvailable`.
- **Disk** is HOME's volume; its percentage is `used / (used + writable)`, as `df`.
- **Network** is `en*` on macOS, the interfaces with a default route on Linux: loopback, bridges,
  containers and tunnels are local traffic or cross one of those as well. Diffed per interface.
- **Web** (`MachineLoad`): four readings under each host's band, in a row from `@2xl`, else two by two.
  Disk leads with what is free. Bars are neutral; memory or disk from 90% takes the warning tone and
  icon, a busy CPU never. A peer that keeps failing keeps its message between polls (`heldError`). Network has no maximum, so no bar.

## Left out

History and charts, swap, temperature, per-service figures, notifications.
