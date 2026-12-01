// The Docker panel (RIC-637): every instance's containers, grouped by stack (the Compose project
// label), with Start, Stop and Delete. No zod here: the board imports the barrel, and a schema
// built at load keeps zod in its bundle (`RemoveBody` lives in api.ts).

/** A published port; one entry even when Docker binds it on both IPv4 and IPv6. */
export interface DockerPort {
  public: number;
  private: number;
  type: string;
}

export interface DockerContainer {
  /** The full 64-hex id. */
  id: string;
  name: string;
  image: string;
  /** Docker's State: running, exited, created, paused, restarting, dead… */
  state: string;
  /** Docker's Status text ("Up 22 minutes (healthy)"), shown as is. */
  status: string;
  /** Unix seconds. */
  created: number;
  /** The `com.docker.compose.project` label, which the Supabase CLI sets too. */
  stack: string | null;
  /** The folder the stack was started from, a HOME prefix shown as `~`. */
  workdir: string | null;
  /** Published ports only. */
  ports: DockerPort[];
  /** Names of its mounted volumes (named or anonymous); never a bind. */
  volumes: string[];
}

/** A daemon that is off, missing or forbidden is a normal state, not an error. */
export type DockerAnswer = { available: false; reason: string } | { available: true; containers: DockerContainer[] };

export const DOCKER_ACTIONS = ["start", "stop", "remove"] as const;
export type DockerAction = (typeof DOCKER_ACTIONS)[number];

/** What an action is applied to: one container, or every container of a stack. */
export type DockerTarget = { kind: "container"; id: string } | { kind: "stack"; name: string };

/** `keptVolumes` (a remove that asked for volumes): the ones left because another container mounts them. */
export interface DockerActionResult {
  ok: true;
  keptVolumes?: string[];
}

export function isDockerId(s: string): boolean {
  return /^[0-9a-f]{12,64}$/.test(s);
}

/** The Compose project name rule. */
export function isStackName(s: string): boolean {
  return /^[a-z0-9][a-z0-9_-]*$/.test(s);
}

export function isDockerAction(s: string): s is DockerAction {
  return (DOCKER_ACTIONS as readonly string[]).includes(s);
}

/** Stop applies to these, and Docker refuses to remove them without force. */
export function isLive(state: string): boolean {
  return state === "running" || state === "restarting" || state === "paused";
}
