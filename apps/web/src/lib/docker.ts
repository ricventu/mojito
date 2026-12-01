// The Docker panel (RIC-637): one host's containers grouped by stack, and what each can do.

import { isLive, type DockerAction, type DockerAnswer, type DockerContainer, type DockerPort, type DockerTarget } from "@mojito/shared";
import { ApiError } from "./api";
import { hostApi } from "./host";

export interface DockerStack {
  name: string;
  /** Live first, then by name. */
  containers: DockerContainer[];
  live: number;
  stopped: number;
  /** The first container's that has one. */
  workdir: string | null;
}

const byName = (a: string, b: string) => a.localeCompare(b, "en");

function byLiveThenName(a: DockerContainer, b: DockerContainer): number {
  return Number(isLive(b.state)) - Number(isLive(a.state)) || byName(a.name, b.name);
}

/** Stacks with something live first, then by name; containers with no stack in `loose`. */
export function groupContainers(cs: DockerContainer[]): { stacks: DockerStack[]; loose: DockerContainer[] } {
  const byStack = new Map<string, DockerContainer[]>();
  const loose: DockerContainer[] = [];
  for (const c of cs) {
    if (c.stack === null) loose.push(c);
    else byStack.set(c.stack, [...(byStack.get(c.stack) ?? []), c]);
  }
  const stacks = [...byStack].map(([name, members]): DockerStack => {
    const live = members.filter((c) => isLive(c.state)).length;
    return {
      name,
      containers: members.sort(byLiveThenName),
      live,
      stopped: members.length - live,
      workdir: members.find((c) => c.workdir !== null)?.workdir ?? null,
    };
  });
  stacks.sort((a, b) => Number(b.live > 0) - Number(a.live > 0) || byName(a.name, b.name));
  return { stacks, loose: loose.sort(byLiveThenName) };
}

export function containerActions(c: DockerContainer): DockerAction[] {
  return isLive(c.state) ? ["stop"] : ["start", "remove"];
}

export function stackActions(s: DockerStack): DockerAction[] {
  const actions: DockerAction[] = [];
  if (s.live > 0) actions.push("stop");
  if (s.stopped > 0) actions.push("start");
  if (s.live === 0) actions.push("remove");
  return actions;
}

/** "1 running · 2 stopped", a zero left out. */
export function stackSummary(s: DockerStack): string {
  return [s.live > 0 && `${s.live} running`, s.stopped > 0 && `${s.stopped} stopped`].filter(Boolean).join(" · ");
}

/** The name without its stack: a Compose prefix (`cerca-partner-app-1`) or a Supabase suffix (`supabase_db_weflo`). */
export function shortName(name: string, stack: string | null): string {
  if (!stack) return name;
  for (const sep of ["-", "_"]) {
    if (name.startsWith(stack + sep) && name.length > stack.length + 1) return name.slice(stack.length + 1);
    if (name.endsWith(sep + stack) && name.length > stack.length + 1) return name.slice(0, -(stack.length + 1));
  }
  return name;
}

export function portLabel(p: DockerPort): string {
  return `${p.public}→${p.private}${p.type === "tcp" ? "" : `/${p.type}`}`;
}

/** What a Delete with volumes would remove: the targets' volumes, each kept when another container mounts it. */
export function volumePlan(targets: DockerContainer[], all: DockerContainer[]): { name: string; kept: boolean }[] {
  const ids = new Set(targets.map((c) => c.id));
  const inUse = new Set(all.filter((c) => !ids.has(c.id)).flatMap((c) => c.volumes));
  return [...new Set(targets.flatMap((c) => c.volumes))].sort(byName).map((name) => ({ name, kept: inUse.has(name) }));
}

export function countLabel(n: number): string {
  return `${n} container${n === 1 ? "" : "s"}`;
}

export function dockerActionPath(host: string | null, target: DockerTarget, action: DockerAction): string {
  const path =
    target.kind === "container"
      ? `/api/docker/containers/${encodeURIComponent(target.id)}/${action}`
      : `/api/docker/stacks/${encodeURIComponent(target.name)}/${action}`;
  return hostApi(host, path);
}

export type HostListView =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "off"; reason: string }
  | { kind: "empty" }
  /** `stale`: the last poll failed, the rows are the previous answer's. */
  | { kind: "list"; containers: DockerContainer[]; stale: string | null };

/**
 * What a host's band shows. A failed poll keeps the rows it has: blanking them would unmount an
 * open Delete dialog, and a relay blip on a peer is common with a 5 s poll and no retry.
 */
export function hostListView(q: { data: DockerAnswer | undefined; error: unknown }, host: string | null): HostListView {
  if (!q.data) return q.error ? { kind: "error", message: dockerError(q.error, host) } : { kind: "loading" };
  if (!q.data.available) return { kind: "off", reason: q.data.reason };
  if (q.data.containers.length === 0) return { kind: "empty" };
  return { kind: "list", containers: q.data.containers, stale: q.error ? `Could not refresh: ${dockerError(q.error, host)}` : null };
}

/** A peer on an older Mojito answers the relay's catch-all 404. */
export function dockerError(err: unknown, host: string | null): string {
  if (host !== null && err instanceof ApiError && err.status === 404 && err.message === "not found") {
    return `${host} runs an older Mojito, update it to manage Docker there`;
  }
  return err instanceof Error ? err.message : "unknown error";
}
