import { describe, expect, it, vi } from "vitest";
import { matchRelay, relayRequest, RELAY_TIMEOUT_MS } from "../../src/peers/relay";

describe("matchRelay", () => {
  it("maps every allowlisted shape to its peer path", () => {
    expect(matchRelay("GET", ["sessions", "mj-a", "image"])).toBe("/api/sessions/mj-a/image");
    expect(matchRelay("POST", ["sessions", "mj-a", "images"])).toBe("/api/sessions/mj-a/images");
    expect(matchRelay("GET", ["projects", "Web", "git", "graph"])).toBe("/api/projects/Web/git/graph");
    expect(matchRelay("POST", ["projects", "Web", "git", "fetch"])).toBe("/api/projects/Web/git/fetch");
    expect(matchRelay("GET", ["projects", "Web", "git", "commits", "abc123"])).toBe("/api/projects/Web/git/commits/abc123");
    expect(matchRelay("GET", ["projects", "Web", "git", "commits", "abc123", "diff"])).toBe(
      "/api/projects/Web/git/commits/abc123/diff",
    );
    expect(matchRelay("GET", ["projects", "Web", "git", "compare"])).toBe("/api/projects/Web/git/compare");
    expect(matchRelay("GET", ["projects", "Web", "git", "compare", "diff"])).toBe("/api/projects/Web/git/compare/diff");
    expect(matchRelay("GET", ["projects", "Web", "docs"])).toBe("/api/projects/Web/docs");
    expect(matchRelay("GET", ["projects", "Web", "docs", "file"])).toBe("/api/projects/Web/docs/file");
    expect(matchRelay("GET", ["commands"])).toBe("/api/commands");
    expect(matchRelay("GET", ["schedules"])).toBe("/api/schedules");
    expect(matchRelay("POST", ["schedules"])).toBe("/api/schedules");
    expect(matchRelay("POST", ["schedules", "sch-0a1b2c3d"])).toBe("/api/schedules/sch-0a1b2c3d");
    expect(matchRelay("POST", ["schedules", "sch-0a1b2c3d", "remove"])).toBe("/api/schedules/sch-0a1b2c3d/remove");
    expect(matchRelay("POST", ["projects", "Web", "commands", "cmd-a1b2c3", "run"])).toBe("/api/projects/Web/commands/cmd-a1b2c3/run");
  });

  it("relays a session's notes: list, add, remove — and nothing else under them", () => {
    expect(matchRelay("GET", ["sessions", "mj-a", "notes"])).toBe("/api/sessions/mj-a/notes");
    expect(matchRelay("POST", ["sessions", "mj-a", "notes"])).toBe("/api/sessions/mj-a/notes");
    expect(matchRelay("POST", ["sessions", "mj-a", "notes", "note-0a1b2c3d", "remove"])).toBe(
      "/api/sessions/mj-a/notes/note-0a1b2c3d/remove",
    );
    expect(matchRelay("GET", ["sessions", "mj-a", "notes", "note-0a1b2c3d", "remove"])).toBeNull();
    expect(matchRelay("POST", ["sessions", "mj-a", "notes", "x", "remove", "y"])).toBeNull();
  });

  it("relays a reply to a session", () => {
    expect(matchRelay("POST", ["sessions", "mj-a", "reply"])).toBe("/api/sessions/mj-a/reply");
    expect(matchRelay("GET", ["sessions", "mj-a", "reply"])).toBeNull();
  });

  it("relays a session's messages, to read only", () => {
    expect(matchRelay("GET", ["sessions", "mj-a", "messages"])).toBe("/api/sessions/mj-a/messages");
    expect(matchRelay("POST", ["sessions", "mj-a", "messages"])).toBeNull();
  });

  it("relays an ended session's Resume and Remove, as POSTs only", () => {
    expect(matchRelay("POST", ["sessions", "mj-a", "resume"])).toBe("/api/sessions/mj-a/resume");
    expect(matchRelay("POST", ["sessions", "mj-a", "remove"])).toBe("/api/sessions/mj-a/remove");
    expect(matchRelay("GET", ["sessions", "mj-a", "remove"])).toBeNull();
    expect(matchRelay("DELETE", ["sessions", "mj-a"])).toBeNull();
  });

  it("relays a command sync", () => {
    expect(matchRelay("POST", ["commands", "sync"])).toBe("/api/commands/sync");
    expect(matchRelay("PUT", ["settings"])).toBeNull();
  });

  it("relays a command's run, never the stored-command route or a settings write", () => {
    expect(matchRelay("POST", ["projects", "Web", "commands", "clean"])).toBeNull();
    expect(matchRelay("POST", ["commands", "assist"])).toBeNull();
  });

  it("decodes a param and encodes it again", () => {
    expect(matchRelay("GET", ["projects", "my%20proj", "docs"])).toBe("/api/projects/my%20proj/docs");
    expect(matchRelay("GET", ["projects", "caf%C3%A9", "docs"])).toBe("/api/projects/caf%C3%A9/docs");
  });

  it("refuses a param that could reach another route", () => {
    expect(matchRelay("GET", ["sessions", "..%2F..%2Fsettings", "image"])).toBeNull();
    expect(matchRelay("GET", ["sessions", "a%2Fb", "image"])).toBeNull();
    expect(matchRelay("GET", ["sessions", "..", "image"])).toBeNull();
    expect(matchRelay("GET", ["sessions", ".", "image"])).toBeNull();
    expect(matchRelay("GET", ["sessions", "", "image"])).toBeNull();
    expect(matchRelay("GET", ["sessions", "%E0%A4%A", "image"])).toBeNull();
  });

  it("relays the Docker panel's list and actions (RIC-637)", () => {
    expect(matchRelay("GET", ["docker"])).toBe("/api/docker");
    expect(matchRelay("POST", ["docker", "containers", "6500db1228e6", "stop"])).toBe("/api/docker/containers/6500db1228e6/stop");
    expect(matchRelay("POST", ["docker", "stacks", "weflo", "remove"])).toBe("/api/docker/stacks/weflo/remove");
    expect(matchRelay("DELETE", ["docker", "containers", "6500db1228e6"])).toBeNull();
    expect(matchRelay("GET", ["docker", "containers", "6500db1228e6", "stop"])).toBeNull();
  });

  it("relays the AWS login: the profiles, a start and its code", () => {
    expect(matchRelay("GET", ["aws"])).toBe("/api/aws");
    expect(matchRelay("POST", ["aws", "logins"])).toBe("/api/aws/logins");
    expect(matchRelay("POST", ["aws", "logins", "0123456789abcdef", "code"])).toBe("/api/aws/logins/0123456789abcdef/code");
    expect(matchRelay("POST", ["aws"])).toBeNull();
    expect(matchRelay("GET", ["aws", "logins"])).toBeNull();
    expect(matchRelay("DELETE", ["aws", "logins", "0123456789abcdef"])).toBeNull();
  });

  it("relays the DigitalOcean login: the accounts, a start, its status and its address", () => {
    expect(matchRelay("GET", ["doctl"])).toBe("/api/doctl");
    expect(matchRelay("POST", ["doctl", "logins"])).toBe("/api/doctl/logins");
    expect(matchRelay("GET", ["doctl", "logins", "0123456789abcdef"])).toBe("/api/doctl/logins/0123456789abcdef");
    expect(matchRelay("POST", ["doctl", "logins", "0123456789abcdef", "callback"])).toBe("/api/doctl/logins/0123456789abcdef/callback");
    expect(matchRelay("POST", ["doctl"])).toBeNull();
    expect(matchRelay("GET", ["doctl", "logins"])).toBeNull();
    expect(matchRelay("POST", ["doctl", "logins", "0123456789abcdef"])).toBeNull();
  });

  it("relays the machine's load, read only", () => {
    expect(matchRelay("GET", ["machine"])).toBe("/api/machine");
    expect(matchRelay("POST", ["machine"])).toBeNull();
  });

  it("relays the dev servers' list and Stop, nothing else of theirs", () => {
    expect(matchRelay("GET", ["devservers"])).toBe("/api/devservers");
    expect(matchRelay("POST", ["devservers", "75921", "stop"])).toBe("/api/devservers/75921/stop");
    expect(matchRelay("POST", ["devservers", "75921", "kill"])).toBeNull();
    expect(matchRelay("GET", ["devservers", "75921", "stop"])).toBeNull();
  });

  it("refuses anything off the allowlist", () => {
    // No Kill: a peer's sessions are quit in their terminal. Forgetting an ended one is a POST.
    expect(matchRelay("DELETE", ["sessions", "mj-a"])).toBeNull();
    expect(matchRelay("PUT", ["settings"])).toBeNull();
    expect(matchRelay("POST", ["hook"])).toBeNull();
    expect(matchRelay("GET", ["sessions", "mj-a"])).toBeNull();
    expect(matchRelay("POST", ["sessions", "mj-a", "image"])).toBeNull();
    expect(matchRelay("GET", ["projects", "Web", "git", "graph", "extra"])).toBeNull();
    expect(matchRelay("POST", ["projects", "Web", "docs"])).toBeNull();
    expect(matchRelay("GET", [])).toBeNull();
  });
});

const PEER = { name: "mac", url: "https://mac.t.ts.net" };
const REQ = { method: "GET", peerPath: "/api/sessions/mj-a/image", search: "?path=a.png", contentType: null, body: null };
const answering = (res: () => Response | Promise<Response>) =>
  vi.fn(async (_input: string | URL | Request, _init?: RequestInit) => res()) as unknown as typeof fetch & ReturnType<typeof vi.fn>;

describe("relayRequest", () => {
  it("sends only the token (and the content type) to the peer's url", async () => {
    const fetch = answering(() => new Response("x"));
    await relayRequest(PEER, "tok", { ...REQ, method: "DELETE", peerPath: "/api/sessions/mj-a", search: "", contentType: "text/plain" }, { fetch });
    const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://mac.t.ts.net/api/sessions/mj-a");
    expect(init.method).toBe("DELETE");
    expect(Object.fromEntries(new Headers(init.headers))).toEqual({ "x-mojito-token": "tok", "content-type": "text/plain" });
  });

  it("streams a body with duplex half", async () => {
    const fetch = answering(() => new Response("{}", { headers: { "content-type": "application/json" } }));
    const body = new Response("abc").body;
    await relayRequest(PEER, "tok", { ...REQ, method: "POST", body }, { fetch });
    const init = (fetch.mock.calls[0] as [string, RequestInit & { duplex?: string }])[1];
    expect(init.body).toBe(body);
    expect(init.duplex).toBe("half");
  });

  it("answers the status, the five headers and the bytes", async () => {
    const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 1, 2]);
    const fetch = answering(
      () =>
        new Response(bytes, {
          status: 200,
          headers: {
            "content-type": "image/png",
            "content-length": "7",
            "x-content-type-options": "nosniff",
            "content-security-policy": "sandbox",
            "cache-control": "no-store",
            "set-cookie": "a=b",
            "x-other": "1",
          },
        }),
    );
    const res = await relayRequest(PEER, "tok", REQ, { fetch });
    expect(res.status).toBe(200);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(bytes);
    expect(Object.fromEntries(res.headers)).toEqual({
      "content-type": "image/png",
      "content-length": "7",
      "x-content-type-options": "nosniff",
      "content-security-policy": "sandbox",
      "cache-control": "no-store",
    });
  });

  it("passes a json error through", async () => {
    const fetch = answering(() => Response.json({ error: "claude did not exit" }, { status: 409 }));
    const res = await relayRequest(PEER, "tok", REQ, { fetch });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "claude did not exit" });
  });

  it("an error that is not json is a 502", async () => {
    const res = await relayRequest(PEER, "tok", REQ, { fetch: answering(() => new Response("Bad Gateway", { status: 500 })) });
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "mac is not reachable" });
  });

  it("a failed fetch is a 502", async () => {
    const res = await relayRequest(PEER, "tok", REQ, {
      fetch: answering(() => {
        throw new TypeError("fetch failed");
      }),
    });
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "mac is not reachable" });
  });

  it("a peer that never answers is a 504", async () => {
    const neverAnswers = vi.fn(
      (_input: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason ?? new DOMException("aborted", "AbortError")));
        }),
    ) as unknown as typeof fetch;
    const res = await relayRequest(PEER, "tok", REQ, { fetch: neverAnswers, timeoutMs: 20 });
    expect(res.status).toBe(504);
    expect(await res.json()).toEqual({ error: "mac did not answer within 30 s" });
    expect(RELAY_TIMEOUT_MS).toBe(30_000);
  });

  // The limit is the peer's answer (its headers), not the transfer: a big image still arriving
  // after it must come through whole.
  it("does not cut a body that is still streaming after the limit", async () => {
    let signal: AbortSignal | undefined;
    const slowBody = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      signal = init?.signal ?? undefined;
      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          controller.enqueue(new TextEncoder().encode("first,"));
          await new Promise((resolve) => setTimeout(resolve, 100));
          if (signal?.aborted) return controller.error(signal.reason);
          controller.enqueue(new TextEncoder().encode("second"));
          controller.close();
        },
      });
      return new Response(stream, { headers: { "content-type": "text/plain" } });
    }) as unknown as typeof fetch;
    const res = await relayRequest(PEER, "tok", REQ, { fetch: slowBody, timeoutMs: 30 });
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("first,second");
    expect(signal?.aborted).toBe(false);
  });
});
