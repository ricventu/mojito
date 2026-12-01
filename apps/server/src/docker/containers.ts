import type { DockerContainer, DockerPort } from "@mojito/shared";

const STACK_LABEL = "com.docker.compose.project";
// The Supabase CLI labels its containers with the project but no Compose working dir.
const WORKDIR_LABELS = ["com.docker.compose.project.working_dir", "com.supabase.cli.workdir"];

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null;
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function homeShort(path: string, home: string): string {
  if (path === home) return "~";
  return path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path;
}

/** One entry of `GET /containers/json`, or null when it is not one (no id or name). */
export function toContainer(raw: unknown, home: string): DockerContainer | null {
  if (!isObj(raw)) return null;
  const id = str(raw.Id);
  const name = str(arr(raw.Names)[0]).replace(/^\//, "");
  if (!id || !name) return null;
  const labels: Obj = isObj(raw.Labels) ? raw.Labels : {};
  const workdir = WORKDIR_LABELS.map((l) => str(labels[l])).find(Boolean);

  const ports = new Map<string, DockerPort>();
  for (const p of arr(raw.Ports)) {
    if (!isObj(p) || typeof p.PublicPort !== "number" || typeof p.PrivatePort !== "number") continue;
    const port = { public: p.PublicPort, private: p.PrivatePort, type: str(p.Type) || "tcp" };
    ports.set(`${port.public}/${port.private}/${port.type}`, port);
  }

  const volumes = new Set<string>();
  for (const m of arr(raw.Mounts)) {
    if (isObj(m) && m.Type === "volume" && str(m.Name)) volumes.add(str(m.Name));
  }

  return {
    id,
    name,
    image: str(raw.Image),
    state: str(raw.State),
    status: str(raw.Status),
    created: typeof raw.Created === "number" ? raw.Created : 0,
    stack: str(labels[STACK_LABEL]) || null,
    workdir: workdir ? homeShort(workdir, home) : null,
    ports: [...ports.values()].sort((a, b) => a.public - b.public || a.private - b.private),
    volumes: [...volumes],
  };
}
