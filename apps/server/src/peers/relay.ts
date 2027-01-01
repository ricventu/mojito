import type { PeerConfig } from "../config";

export const RELAY_TIMEOUT_MS = 30_000;

/**
 * What a client may ask a peer through this instance (`/api/peers/<name>/…`): the HTTP side of
 * opening a peer's session in place — image upload and view, what claude said in it, a reply to it, an ended one's Resume and Remove, the git graph, the docs, the commands list (for sync), the command sync (the only settings
 * write on the table: commands only, through this endpoint), the schedules (list, create, edit, remove: a move between instances is a create on one and a remove on the other), a command's run (the run sheet's Run on), and the Docker panel's list and actions, its dev servers' and the machine's load too, and the AWS and DigitalOcean CLIs' logins. A
 * `:slot` is one path segment; anything not listed is not relayed (settings, hooks, launch,
 * projects…: those are the peer's own client's).
 */
const ALLOWED: { method: string; pattern: string[] }[] = [
  { method: "GET", pattern: ["commands"] },
  { method: "POST", pattern: ["commands", "sync"] },
  // The schedules; the peer validates ids and bodies. Edit and remove are POSTs: the relay has no PUT or DELETE.
  { method: "GET", pattern: ["schedules"] },
  { method: "POST", pattern: ["schedules"] },
  { method: "POST", pattern: ["schedules", ":id"] },
  { method: "POST", pattern: ["schedules", ":id", "remove"] },
  // An ended session's Resume, and Remove: the peer refuses a live one (409), there is no Kill.
  { method: "POST", pattern: ["sessions", ":id", "resume"] },
  { method: "POST", pattern: ["sessions", ":id", "remove"] },
  // A reply typed into a session from the work list; the peer refuses one not at its empty prompt.
  { method: "POST", pattern: ["sessions", ":id", "reply"] },
  // What claude said last in a session, for the terminal's Copy.
  { method: "GET", pattern: ["sessions", ":id", "messages"] },
  // A session's notes: list, add, remove (a POST, as the schedules'); the peer validates ids and bodies.
  { method: "GET", pattern: ["sessions", ":id", "notes"] },
  { method: "POST", pattern: ["sessions", ":id", "notes"] },
  { method: "POST", pattern: ["sessions", ":id", "notes", ":noteId", "remove"] },
  // A command run from this client's sheet (RIC-622): the body carries the command itself.
  { method: "POST", pattern: ["projects", ":project", "commands", ":id", "run"] },
  { method: "POST", pattern: ["sessions", ":id", "images"] },
  { method: "GET", pattern: ["sessions", ":id", "image"] },
  // Reload's fetch: it moves only the peer's remote-tracking refs.
  { method: "POST", pattern: ["projects", ":project", "git", "fetch"] },
  { method: "GET", pattern: ["projects", ":project", "git", "graph"] },
  { method: "GET", pattern: ["projects", ":project", "git", "commits", ":hash"] },
  { method: "GET", pattern: ["projects", ":project", "git", "commits", ":hash", "diff"] },
  { method: "GET", pattern: ["projects", ":project", "git", "compare"] },
  { method: "GET", pattern: ["projects", ":project", "git", "compare", "diff"] },
  { method: "GET", pattern: ["projects", ":project", "docs"] },
  { method: "GET", pattern: ["projects", ":project", "docs", "file"] },
  // The Docker panel (RIC-637). The first destructive entries (a Delete, volumes included when
  // asked): the panel exists to clean up a peer's containers from any client. The peer validates
  // the id, stack and action itself.
  { method: "GET", pattern: ["docker"] },
  { method: "POST", pattern: ["docker", "containers", ":id", ":action"] },
  { method: "POST", pattern: ["docker", "stacks", ":stack", ":action"] },
  // Its dev servers: the listening php/node processes, and Stop on one (no Start, no Delete).
  { method: "GET", pattern: ["devservers"] },
  { method: "POST", pattern: ["devservers", ":pid", "stop"] },
  // Its load (CPU, memory, disk, network), read only.
  { method: "GET", pattern: ["machine"] },
  // The AWS CLI's login on the peer: its profiles, a login's link, the code typed back into it.
  { method: "GET", pattern: ["aws"] },
  { method: "POST", pattern: ["aws", "logins"] },
  { method: "POST", pattern: ["aws", "logins", ":id", "code"] },
  // The DigitalOcean CLI's login on the peer: its accounts, a login's link, its state, the address handed back.
  { method: "GET", pattern: ["doctl"] },
  { method: "POST", pattern: ["doctl", "logins"] },
  { method: "GET", pattern: ["doctl", "logins", ":id"] },
  { method: "POST", pattern: ["doctl", "logins", ":id", "callback"] },
];

/**
 * The peer path (`/api/…`) a request may be relayed to, or null. `segments` are the **raw** ones
 * after `/api/peers/<name>/`: each is decoded and must be one plain name — an empty, `.`/`..` or
 * `/`-carrying one (`..%2F..%2Fsettings`) is refused — and every param is encoded again, so it can
 * never reach another route on the peer. The query string is the caller's to pass verbatim.
 */
export function matchRelay(method: string, segments: string[]): string | null {
  const decoded: string[] = [];
  for (const raw of segments) {
    let seg: string;
    try {
      seg = decodeURIComponent(raw);
    } catch {
      return null;
    }
    if (seg === "" || seg === "." || seg === ".." || seg.includes("/")) return null;
    decoded.push(seg);
  }
  for (const { method: m, pattern } of ALLOWED) {
    if (m !== method || pattern.length !== decoded.length) continue;
    if (!pattern.every((p, i) => (p.startsWith(":") ? true : p === decoded[i]))) continue;
    return "/api/" + decoded.map((seg, i) => (pattern[i].startsWith(":") ? encodeURIComponent(seg) : seg)).join("/");
  }
  return null;
}

/** The only response headers that come back: the ones that make a body safe to show and to cache. */
const PASSED_HEADERS = ["content-type", "content-length", "x-content-type-options", "content-security-policy", "cache-control"];

export type RelayRequest = {
  method: string;
  peerPath: string;
  /** `?a=b` or empty, as the client sent it. */
  search: string;
  contentType: string | null;
  body: ReadableStream<Uint8Array> | null;
};

/**
 * Replays a request on a peer with the shared token and nothing else of the browser's (no cookie,
 * no origin). Status and body come back untouched — the body is a stream, never read here, so image
 * bytes are not re-encoded — with only `PASSED_HEADERS`. Unreachable: 502; no answer within the
 * limit for its headers: 504 (the body, once the answer is in, may take as long as it takes). A peer error whose body is not json (a proxy's page) is a 502 too, so the client
 * always reads `{ error }` from a failure.
 */
export async function relayRequest(
  peer: PeerConfig,
  token: string,
  req: RelayRequest,
  opts: { fetch?: typeof fetch; timeoutMs?: number } = {},
): Promise<Response> {
  const headers: Record<string, string> = { "x-mojito-token": token };
  if (req.contentType) headers["content-type"] = req.contentType;
  // The limit is the peer's *answer* (its headers), not the transfer: the timer is cleared once
  // fetch resolves, so a slow upload or download is never cut mid-stream.
  const abort = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    abort.abort();
  }, opts.timeoutMs ?? RELAY_TIMEOUT_MS);
  let res: Response;
  try {
    res = await (opts.fetch ?? fetch)(`${peer.url}${req.peerPath}${req.search}`, {
      method: req.method,
      headers,
      signal: abort.signal,
      ...(req.body ? { body: req.body, duplex: "half" } : {}),
    } as RequestInit);
  } catch {
    return timedOut
      ? Response.json({ error: `${peer.name} did not answer within ${RELAY_TIMEOUT_MS / 1000} s` }, { status: 504 })
      : unreachable(peer);
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok && !(res.headers.get("content-type") ?? "").includes("json")) {
    await res.body?.cancel().catch(() => {});
    return unreachable(peer);
  }
  const out = new Headers();
  for (const name of PASSED_HEADERS) {
    const value = res.headers.get(name);
    if (value !== null) out.set(name, value);
  }
  // fetch has already undone a content-encoding: the length on the wire is no longer the body's.
  if (res.headers.has("content-encoding")) out.delete("content-length");
  return new Response(res.body, { status: res.status, headers: out });
}

const unreachable = (peer: PeerConfig): Response => Response.json({ error: `${peer.name} is not reachable` }, { status: 502 });
