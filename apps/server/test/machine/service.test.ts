import { describe, expect, it, vi } from "vitest";
import { machineService, type MachineSys } from "../../src/machine/service";

const NETSTAT = (received: number, sent: number) => `en0 1500 <Link#14> 02:00:00:00:00:00 1 0 ${received} 1 0 ${sent} 0\n`;
const VM_STAT = `(page size of 4096 bytes)
Pages wired down: 10.
Pages purgeable: 5.
Anonymous pages: 100.
Pages occupied by compressor: 20.
`;

/** A Mac whose clock only moves by `sleep` and `advance`: each ms, 1 of 4 cpu ticks is busy and the wire carries 10 in, 2 out. */
function mac(over: Partial<MachineSys> = {}) {
  let now = 1_000_000;
  const sys = {
    platform: "darwin" as NodeJS.Platform,
    home: "/Users/me",
    cpus: vi.fn(() => [{ times: { user: now, nice: 0, sys: 0, idle: now * 3, irq: 0 } }]),
    loadavg: () => [4.23, 4.96, 8.11],
    totalmem: () => 4096 * 1000,
    run: vi.fn(async (file: string) => ({ stdout: file === "netstat" ? NETSTAT(now * 10, now * 2) : VM_STAT, code: 0 })),
    readFile: vi.fn(async (): Promise<string> => {
      throw new Error("no /proc here");
    }),
    statfs: vi.fn(async () => ({ bsize: 4096, blocks: 1000, bfree: 100, bavail: 80 })),
    sleep: vi.fn(async (ms: number) => {
      now += ms;
    }),
    now: () => now,
    ...over,
  } satisfies MachineSys;
  return { sys, advance: (ms: number) => (now += ms) };
}

describe("machineService", () => {
  it("measures a rate over a short wait the first time", async () => {
    const { sys } = mac();
    expect(await machineService(sys).read()).toEqual({
      at: 1_000_500,
      cpu: { percent: 25, cores: 1, load: [4.23, 4.96, 8.11] },
      memory: { used: 125 * 4096, total: 1000 * 4096 },
      disk: { used: 900 * 4096, free: 80 * 4096, total: 1000 * 4096 },
      network: { received: 10_000, sent: 2_000 },
    });
    expect(sys.sleep).toHaveBeenCalledTimes(1);
  });

  it("measures since the previous reading while someone keeps asking", async () => {
    const { sys, advance } = mac();
    const machine = machineService(sys);
    await machine.read();
    advance(5000);
    expect((await machine.read()).network).toEqual({ received: 10_000, sent: 2_000 });
    expect(sys.sleep).toHaveBeenCalledTimes(1);
  });

  it("starts over when the previous reading is old", async () => {
    const { sys, advance } = mac();
    const machine = machineService(sys);
    await machine.read();
    advance(60_000);
    await machine.read();
    expect(sys.sleep).toHaveBeenCalledTimes(2);
  });

  it("gives two clients asking together one reading", async () => {
    const { sys } = mac();
    const machine = machineService(sys);
    const [a, b] = await Promise.all([machine.read(), machine.read()]);
    expect(b).toBe(a);
    expect(await machine.read()).toBe(a);
    expect(sys.sleep).toHaveBeenCalledTimes(1);
  });

  it("leaves out only the part it cannot read", async () => {
    const { sys } = mac({
      run: async () => {
        throw new Error("ENOENT");
      },
      statfs: async () => {
        throw new Error("EIO");
      },
    });
    expect(await machineService(sys).read()).toEqual({
      at: 1_000_500,
      cpu: { percent: 25, cores: 1, load: [4.23, 4.96, 8.11] },
      memory: null,
      disk: null,
      network: null,
    });
  });

  it("never shows a negative rate when a counter starts over", async () => {
    let bytes = 1000;
    const { sys } = mac({ run: async () => ({ stdout: NETSTAT((bytes -= 100), bytes), code: 0 }) });
    expect((await machineService(sys).read()).network).toEqual({ received: 0, sent: 0 });
  });

  it("counts only an interface both readings have", async () => {
    let reads = 0;
    const { sys } = mac({
      run: async (file) => {
        if (file !== "netstat") return { stdout: VM_STAT, code: 0 };
        return { stdout: reads++ === 0 ? NETSTAT(1000, 1000) : NETSTAT(1500, 1000) + NETSTAT(9e9, 9e9).replace("en0", "en7"), code: 0 };
      },
    });
    expect((await machineService(sys).read()).network).toEqual({ received: 1000, sent: 0 });
  });

  it("reads /proc on Linux", async () => {
    const files = (now: number): Record<string, string> => ({
      "/proc/meminfo": "MemTotal: 1000 kB\nMemAvailable: 400 kB\n",
      "/proc/net/route": "Iface\tDestination\neth0\t00000000\t0101A8C0\n",
      "/proc/net/dev": `eth0: ${now * 3} 0 0 0 0 0 0 0 ${now} 0 0 0 0 0 0 0\n`,
    });
    const { sys } = mac();
    const status = await machineService({ ...sys, platform: "linux", readFile: async (path) => files(sys.now())[path] }).read();
    expect(status.memory).toEqual({ used: 600 * 1024, total: 1000 * 1024 });
    expect(status.network).toEqual({ received: 3000, sent: 1000 });
    expect(sys.run).not.toHaveBeenCalled();
  });
});
