import type { DevServer } from "@mojito/shared";
import { describe, expect, it } from "vitest";
import { ApiError } from "../../src/lib/api";
import { devServerError, devServerStopPath, devServersView, openTargets, portText, stopTap } from "../../src/lib/devServers";

const server = (ports: DevServer["ports"]): DevServer => ({
  pid: 75966,
  runtime: "php",
  command: "php -S 0.0.0.0:8010 server.php",
  cwd: "~/code/fb",
  ports,
  pids: [1, 2],
  startedAt: 0,
});

describe("openTargets", () => {
  const self = (browserHost: string) => ({ peerUrl: null, browserHost });
  const peer = { peerUrl: "https://ai-tonic.tail1234.ts.net", browserHost: "localhost" };

  it("opens a wildcard listener at the browser's host for this instance", () => {
    expect(openTargets(server([{ address: "*", port: 8010 }]), self("mac.tail1234.ts.net"))).toEqual(["http://mac.tail1234.ts.net:8010"]);
    expect(openTargets(server([{ address: "::", port: 3000 }]), self("localhost"))).toEqual(["http://localhost:3000"]);
  });

  it("opens a peer's wildcard listener at the peer's hostname", () => {
    expect(openTargets(server([{ address: "0.0.0.0", port: 8010 }]), peer)).toEqual(["http://ai-tonic.tail1234.ts.net:8010"]);
  });

  it("opens a loopback listener only from a browser on this machine", () => {
    const loop = server([
      { address: "127.0.0.1", port: 5173 },
      { address: "::1", port: 5173 },
    ]);
    expect(openTargets(loop, self("localhost"))).toEqual(["http://localhost:5173"]);
    expect(openTargets(loop, self("mac.tail1234.ts.net"))).toEqual([]);
    expect(openTargets(loop, peer)).toEqual([]);
  });

  it("opens a loopback listener at its own address from a browser on a loopback ip", () => {
    // Vite on macOS binds ::1 only: from http://127.0.0.1:8700 a link to 127.0.0.1:5173 is refused.
    const v6 = server([{ address: "::1", port: 5173 }]);
    expect(openTargets(v6, self("127.0.0.1"))).toEqual(["http://[::1]:5173"]);
    const v4 = server([{ address: "127.0.0.1", port: 8000 }]);
    expect(openTargets(v4, self("[::1]"))).toEqual(["http://127.0.0.1:8000"]);
  });

  it("opens a listener bound to one address at that address", () => {
    expect(openTargets(server([{ address: "100.64.0.7", port: 4000 }]), self("localhost"))).toEqual(["http://100.64.0.7:4000"]);
    expect(openTargets(server([{ address: "fd7a::7", port: 4000 }]), peer)).toEqual(["http://[fd7a::7]:4000"]);
  });

  it("gives one link per url, in port order", () => {
    const s = server([
      { address: "*", port: 3000 },
      { address: "::", port: 3000 },
      { address: "*", port: 3001 },
    ]);
    expect(openTargets(s, self("localhost"))).toEqual(["http://localhost:3000", "http://localhost:3001"]);
  });

  it("gives nothing for a peer url it cannot read", () => {
    expect(openTargets(server([{ address: "*", port: 1 }]), { peerUrl: "not a url", browserHost: "localhost" })).toEqual([]);
  });
});

describe("portText", () => {
  it.each([
    [{ address: "*", port: 8010 }, ":8010"],
    [{ address: "0.0.0.0", port: 8010 }, ":8010"],
    [{ address: "::", port: 8010 }, ":8010"],
    [{ address: "127.0.0.1", port: 8700 }, "127.0.0.1:8700"],
    [{ address: "::1", port: 5173 }, "[::1]:5173"],
  ])("%o", (port, text) => {
    expect(portText(port)).toBe(text);
  });
});

describe("devServersView", () => {
  it("keeps the rows of a failed poll", () => {
    const s = server([{ address: "*", port: 1 }]);
    expect(devServersView({ data: { available: true, servers: [s] }, error: new Error("boom") }, null)).toEqual({
      kind: "list",
      servers: [s],
      stale: "Could not refresh: boom",
    });
  });

  it("reads the states", () => {
    expect(devServersView({ data: undefined, error: null }, null)).toEqual({ kind: "loading" });
    expect(devServersView({ data: { available: false, reason: "lsof is not installed" }, error: null }, null)).toEqual({
      kind: "off",
      reason: "lsof is not installed",
    });
    expect(devServersView({ data: { available: true, servers: [] }, error: null }, null)).toEqual({ kind: "empty" });
  });
});

describe("devServerError", () => {
  it("names an older peer", () => {
    expect(devServerError(new ApiError(404, "not found", {}), "ai-tonic")).toBe("ai-tonic runs an older Mojito, update it to see its dev servers");
    expect(devServerError(new ApiError(404, "no dev server in process group 7", {}), "ai-tonic")).toBe("no dev server in process group 7");
  });
});

describe("stopTap", () => {
  it("arms on the first tap, ignores a double-click's second, confirms a later one", () => {
    expect(stopTap(null, 1000)).toBe("arm");
    expect(stopTap(1000, 1150)).toBe("ignore");
    expect(stopTap(1000, 1400)).toBe("confirm");
  });
});

describe("devServerStopPath", () => {
  it("addresses a host", () => {
    expect(devServerStopPath(null, 75921)).toBe("/api/devservers/75921/stop");
    expect(devServerStopPath("ai-tonic", 75921)).toBe("/api/peers/ai-tonic/devservers/75921/stop");
  });
});
