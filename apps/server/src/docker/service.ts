import { isLive, type DockerAction, type DockerActionResult, type DockerAnswer, type DockerContainer, type DockerTarget } from "@mojito/shared";
import { DockerUnavailableError, type DockerApi, type DockerResponse } from "./client";
import { toContainer } from "./containers";

const LIST_TIMEOUT_MS = 5_000;
// Under the peer relay's 30 s (`RELAY_TIMEOUT_MS`): a peer's slow success must not read as a 504.
const ACTION_TIMEOUT_MS = 25_000;
// Stop's grace before Docker kills: a container that ignores SIGTERM still answers in time.
const STOP_GRACE_S = 20;

/** A failure with the status the route answers. */
export class DockerError extends Error {
  constructor(
    readonly status: 400 | 404 | 409 | 502,
    message: string,
  ) {
    super(message);
    this.name = "DockerError";
  }
}

export interface DockerService {
  list(): Promise<DockerAnswer>;
  act(target: DockerTarget, action: DockerAction, opts: { volumes: boolean }): Promise<DockerActionResult>;
}

function dockerMessage(res: DockerResponse): string {
  const body = res.body;
  if (body && typeof body === "object" && "message" in body && typeof body.message === "string") return body.message;
  return `Docker answered ${res.status}`;
}

/**
 * The panel's operations on one daemon. A stack is every container carrying its Compose project
 * label (the Supabase CLI's stacks have no compose file to drive). Never forced: a live container
 * is never removed, and volumes go only when asked — those another container still mounts are kept.
 */
export function dockerService(api: DockerApi, home: string): DockerService {
  async function read(): Promise<DockerContainer[]> {
    const res = await api("GET", "/containers/json?all=1", { timeoutMs: LIST_TIMEOUT_MS });
    if (res.status !== 200 || !Array.isArray(res.body)) throw new DockerError(502, dockerMessage(res));
    return res.body.map((raw) => toContainer(raw, home)).filter((c): c is DockerContainer => c !== null);
  }

  async function call(method: string, path: string): Promise<DockerResponse> {
    return api(method, path, { timeoutMs: ACTION_TIMEOUT_MS });
  }

  /** start/stop/remove one container; 304 (already so) and, for a remove, 404 (already gone) are done. */
  async function one(c: DockerContainer, action: DockerAction): Promise<void> {
    const res =
      action === "remove"
        ? await call("DELETE", `/containers/${c.id}`)
        : await call("POST", `/containers/${c.id}/${action}${action === "stop" ? `?t=${STOP_GRACE_S}` : ""}`);
    if (res.status < 300 || res.status === 304) return;
    if (res.status === 404 && action === "remove") return;
    if (res.status === 404) throw new DockerError(404, `container not found: ${c.name}`);
    throw new DockerError(502, dockerMessage(res));
  }

  /** Each in parallel; failures name the containers. */
  async function each(cs: DockerContainer[], action: DockerAction): Promise<void> {
    const results = await Promise.allSettled(cs.map((c) => one(c, action)));
    const failed = results.flatMap((r, i) => (r.status === "rejected" ? [{ c: cs[i], err: r.reason as Error }] : []));
    if (failed.length === 0) return;
    const verb = action === "remove" ? "delete" : action;
    throw new DockerError(502, `could not ${verb} ${failed.map((f) => f.c.name).join(", ")}: ${failed[0].err.message}`);
  }

  async function removeNetworks(stack: string): Promise<void> {
    const filters = encodeURIComponent(JSON.stringify({ label: [`com.docker.compose.project=${stack}`] }));
    try {
      const res = await call("GET", `/networks?filters=${filters}`);
      if (res.status !== 200 || !Array.isArray(res.body)) return;
      for (const n of res.body) {
        const id = n && typeof n === "object" && "Id" in n && typeof n.Id === "string" ? n.Id : null;
        if (id) await call("DELETE", `/networks/${id}`).catch(() => undefined);
      }
    } catch {
      // Best effort: a network left behind costs nothing.
    }
  }

  /** Returns the volumes kept because they are in use. */
  async function removeVolumes(removed: DockerContainer[]): Promise<string[]> {
    const names = [...new Set(removed.flatMap((c) => c.volumes))].sort();
    if (names.length === 0) return [];
    const inUse = new Set((await read()).flatMap((c) => c.volumes));
    const kept: string[] = [];
    for (const name of names) {
      if (inUse.has(name)) {
        kept.push(name);
        continue;
      }
      const res = await call("DELETE", `/volumes/${encodeURIComponent(name)}`);
      if (res.status < 300 || res.status === 404) continue;
      if (res.status === 409) kept.push(name);
      else throw new DockerError(502, `could not delete volume ${name}: ${dockerMessage(res)}`);
    }
    return kept;
  }

  async function act(target: DockerTarget, action: DockerAction, opts: { volumes: boolean }): Promise<DockerActionResult> {
    const all = await read();
    const targets =
      target.kind === "container" ? all.filter((c) => c.id.startsWith(target.id)).slice(0, 1) : all.filter((c) => c.stack === target.name);
    if (targets.length === 0) {
      throw new DockerError(404, target.kind === "container" ? `container not found: ${target.id}` : `stack not found: ${target.name}`);
    }
    const label = target.kind === "container" ? targets[0].name : target.name;

    if (action === "start") await each(targets.filter((c) => !isLive(c.state)), "start");
    if (action === "stop") await each(targets.filter((c) => isLive(c.state)), "stop");
    if (action !== "remove") return { ok: true };

    if (targets.some((c) => isLive(c.state))) throw new DockerError(409, `stop ${label} before deleting it`);
    await each(targets, "remove");
    if (target.kind === "stack") await removeNetworks(target.name);
    if (!opts.volumes) return { ok: true };
    return { ok: true, keptVolumes: await removeVolumes(targets) };
  }

  return {
    async list() {
      try {
        return { available: true, containers: await read() };
      } catch (err) {
        if (err instanceof DockerUnavailableError) return { available: false, reason: err.message };
        throw err;
      }
    },
    async act(target, action, opts) {
      try {
        return await act(target, action, opts);
      } catch (err) {
        if (err instanceof DockerUnavailableError) throw new DockerError(502, err.message);
        throw err;
      }
    },
  };
}
