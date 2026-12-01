import { request } from "node:http";

/**
 * The Docker Engine API over its unix socket (RIC-637): plain HTTP with `socketPath`, no
 * dependency, unversioned paths (the daemon answers with its own API version).
 */
export type DockerResponse = { status: number; body: unknown };
export type DockerApi = (method: string, path: string, opts?: { timeoutMs?: number }) => Promise<DockerResponse>;

/** The daemon is off, missing or forbidden: a normal state, shown as its reason. */
export class DockerUnavailableError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = "DockerUnavailableError";
  }
}

const SYSTEM_SOCKET = "/var/run/docker.sock";
const DEFAULT_TIMEOUT_MS = 30_000;

/**
 * `DOCKER_HOST` when it names a unix socket, else the first of the system socket and Docker
 * Desktop's own (macOS, when its default-socket symlink is off) that exists, else the system one
 * (whose absence then reads as Docker not running).
 */
export function dockerSocketPath(env: Record<string, string | undefined>, home: string, exists: (p: string) => boolean): string {
  const host = env.DOCKER_HOST;
  if (host?.startsWith("unix://")) return host.slice("unix://".length);
  return [SYSTEM_SOCKET, `${home}/.docker/run/docker.sock`].find(exists) ?? SYSTEM_SOCKET;
}

/** `socketPath` is asked on every request: Docker Desktop may start after Mojito. */
export function socketDockerApi(socketPath: () => string): DockerApi {
  return (method, path, opts = {}) =>
    new Promise((resolve, reject) => {
      const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
      const req = request({ socketPath: socketPath(), method, path, headers: { host: "docker" } }, (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("error", reject);
        res.on("end", () => {
          clearTimeout(timer);
          const text = Buffer.concat(chunks).toString("utf8");
          let body: unknown;
          try {
            body = text ? JSON.parse(text) : undefined;
          } catch {
            body = { message: text.trim() };
          }
          resolve({ status: res.statusCode ?? 0, body });
        });
      });
      const timer = setTimeout(() => {
        req.destroy(new Error(`Docker did not answer within ${timeoutMs / 1000} s`));
      }, timeoutMs);
      req.on("error", (err: NodeJS.ErrnoException) => {
        clearTimeout(timer);
        if (err.code === "ENOENT" || err.code === "ECONNREFUSED") reject(new DockerUnavailableError("Docker is not running"));
        else if (err.code === "EACCES" || err.code === "EPERM") reject(new DockerUnavailableError("no permission on the Docker socket"));
        else reject(err);
      });
      req.end();
    });
}
