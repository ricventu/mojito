import { describe, expect, it } from "vitest";
import { cpuTimes, parseDefaultInterfaces, parseMeminfo, parseNetDev, parseNetstat, parseVmStat } from "../../src/machine/parse";

describe("parseVmStat", () => {
  const out = `Mach Virtual Memory Statistics: (page size of 16384 bytes)
Pages free:                                    19087.
Pages active:                                 804555.
Pages wired down:                             177923.
Pages purgeable:                               43933.
"Translation faults":                     1882633042.
File-backed pages:                            808055.
Anonymous pages:                              836063.
Pages stored in compressor:                   493982.
Pages occupied by compressor:                 214933.
`;

  it("counts what programs hold, not the file cache", () => {
    expect(parseVmStat(out)).toBe((836063 - 43933 + 177923 + 214933) * 16384);
  });

  it("is null when a figure is missing", () => {
    expect(parseVmStat(out.replace(/Anonymous.*\n/, ""))).toBeNull();
    expect(parseVmStat("")).toBeNull();
  });
});

describe("parseMeminfo", () => {
  it("counts all but what is available", () => {
    expect(parseMeminfo("MemTotal:       16000 kB\nMemFree:          500 kB\nMemAvailable:   10000 kB\n")).toEqual({
      used: 6000 * 1024,
      total: 16000 * 1024,
    });
  });

  it("is null without MemAvailable", () => {
    expect(parseMeminfo("MemTotal: 16000 kB\nMemFree: 500 kB\n")).toBeNull();
  });
});

describe("parseNetstat", () => {
  const out = `Name       Mtu   Network       Address            Ipkts Ierrs     Ibytes    Opkts Oerrs     Obytes  Coll
lo0        16384 <Link#1>                      143442215     0 24822824863 143442215     0 24822824863     0
en5*       1500  <Link#7>    02:00:00:00:00:00        0     0          0        0     0          0     0
bridge0    1500  <Link#15>   02:00:00:00:00:00        5     0        500        5     0        500     0
en0        1500  <Link#14>   02:00:00:00:00:00 18612960     0 15819742875 11200482     0 4728418851     0
en0        1500  fe80::188b: fe80:e::188b:db6e 18612960     - 15819742875 11200482     - 4728418851     -
utun4      1280  <Link#20>                          100     0       9000      100     0       9000     0
`;

  it("keeps each physical interface once: no loopback, bridge or tunnel", () => {
    expect(parseNetstat(out)).toEqual(
      new Map([
        ["en5", { received: 0, sent: 0 }],
        ["en0", { received: 15819742875, sent: 4728418851 }],
      ]),
    );
  });
});

describe("parseDefaultInterfaces", () => {
  it("names the interfaces with a default route, once each", () => {
    const out = `Iface\tDestination\tGateway \tFlags\tRefCnt\tUse\tMetric\tMask\t\tMTU\tWindow\tIRTT
eth0\t00000000\t0101A8C0\t0003\t0\t0\t100\t00000000\t0\t0\t0
eth0\t00000000\t0201A8C0\t0003\t0\t0\t200\t00000000\t0\t0\t0
docker0\t000011AC\t00000000\t0001\t0\t0\t0\t0000FFFF\t0\t0\t0
`;
    expect(parseDefaultInterfaces(out)).toEqual(["eth0"]);
  });
});

describe("parseNetDev", () => {
  const out = `Inter-|   Receive                                                |  Transmit
 face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed
    lo: 900 1 0 0 0 0 0 0 900 1 0 0 0 0 0 0
  eth0:1500 2 0 0 0 0 0 0 700 3 0 0 0 0 0 0
docker0: 50 1 0 0 0 0 0 0 60 1 0 0 0 0 0 0
`;

  it("reads the named interfaces, also with no space after the colon", () => {
    expect(parseNetDev(out, ["eth0"])).toEqual(new Map([["eth0", { received: 1500, sent: 700 }]]));
  });
});

describe("cpuTimes", () => {
  it("sums the cores", () => {
    const core = { times: { user: 10, nice: 1, sys: 4, idle: 80, irq: 5 } };
    expect(cpuTimes([core, core])).toEqual({ busy: 40, total: 200, cores: 2 });
  });

  it("is null with no core listed", () => {
    expect(cpuTimes([])).toBeNull();
  });
});
