import type { DevServer, DevServerPort, DevServersAnswer } from "@mojito/shared";
import { ApiError } from "./api";
import { hostApi } from "./host";

const WILDCARDS = new Set(["*", "0.0.0.0", "::"]);

const isLoopback = (address: string) => address === "::1" || address === "localhost" || address.startsWith("127.");

/** An IPv6 literal goes in brackets in a url; `location.hostname` already brings its own. */
const urlHost = (host: string) => (host.includes(":") && !host.startsWith("[") ? `[${host}]` : host);

/** `:8010` for a wildcard listener, else its address too (`127.0.0.1:8700`, `[::1]:5173`). */
export function portText(p: DevServerPort): string {
  return WILDCARDS.has(p.address) ? `:${p.port}` : `${urlHost(p.address)}:${p.port}`;
}

export interface OpenContext {
  /** The peer's configured url; null for this instance. */
  peerUrl: string | null;
  /** `location.hostname` of this client. */
  browserHost: string;
}

/**
 * The urls a server's Open offers, one per distinct url in port order. A wildcard listener opens
 * at the host this client reached the machine by (the browser's for this instance, the peer url's
 * for a peer); a loopback one only from a browser on that same machine; one bound to a single
 * address at that address.
 */
export function openTargets(server: DevServer, ctx: OpenContext): string[] {
  const urls: string[] = [];
  for (const p of server.ports) {
    const url = portUrl(p, ctx);
    if (url && !urls.includes(url)) urls.push(url);
  }
  return urls;
}

/** One listener's url, by `openTargets`' rule; null when this client cannot reach it. */
export function portUrl(p: DevServerPort, ctx: OpenContext): string | null {
  let host: string | null;
  if (WILDCARDS.has(p.address)) {
    if (ctx.peerUrl === null) {
      host = ctx.browserHost;
    } else {
      try {
        host = new URL(ctx.peerUrl).hostname;
      } catch {
        return null;
      }
    }
  } else if (isLoopback(p.address)) {
    const browserLocal = ctx.peerUrl === null && isLoopback(ctx.browserHost.replace(/^\[(.*)\]$/, "$1"));
    // `localhost` reaches either family; a loopback ip only its own, so the listener's address.
    host = !browserLocal ? null : ctx.browserHost === "localhost" ? "localhost" : p.address;
  } else {
    host = p.address;
  }
  return host ? `http://${urlHost(host)}:${p.port}` : null;
}

/** A tap on Stop within this of arming it is a double-click's second half, not a confirmation. */
export const STOP_CONFIRM_MIN_MS = 300;

/** What a tap on Stop does: arm it, confirm it, or nothing (a double-click must not stop a server). */
export function stopTap(armedAt: number | null, now: number): "arm" | "confirm" | "ignore" {
  if (armedAt === null) return "arm";
  return now - armedAt < STOP_CONFIRM_MIN_MS ? "ignore" : "confirm";
}

export function devServerStopPath(host: string | null, pid: number): string {
  return hostApi(host, `/api/devservers/${pid}/stop`);
}

/** A peer on an older Mojito answers the relay's catch-all 404. */
export function devServerError(err: unknown, host: string | null): string {
  if (host !== null && err instanceof ApiError && err.status === 404 && err.message === "not found") {
    return `${host} runs an older Mojito, update it to see its dev servers`;
  }
  return err instanceof Error ? err.message : "unknown error";
}

export type DevServersView =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "off"; reason: string }
  | { kind: "empty" }
  /** `stale`: the last poll failed, the rows are the previous answer's. */
  | { kind: "list"; servers: DevServer[]; stale: string | null };

/** As `hostListView`: a failed poll keeps the rows it has (a Stop waiting for its second tap stays). */
export function devServersView(q: { data: DevServersAnswer | undefined; error: unknown }, host: string | null): DevServersView {
  if (!q.data) return q.error ? { kind: "error", message: devServerError(q.error, host) } : { kind: "loading" };
  if (!q.data.available) return { kind: "off", reason: q.data.reason };
  if (q.data.servers.length === 0) return { kind: "empty" };
  return { kind: "list", servers: q.data.servers, stale: q.error ? `Could not refresh: ${devServerError(q.error, host)}` : null };
}
