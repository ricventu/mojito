import { existsSync } from "node:fs";
import { isDockerAction, isDockerId, isStackName, RemoveBody, type DockerAction, type DockerTarget } from "@mojito/shared";
import { Hono, type Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { dockerSocketPath, socketDockerApi } from "../../docker/client";
import { DockerError, dockerService } from "../../docker/service";
import type { AppDeps } from "../app";
import { errorMessage, zodMessage } from "../body";

/**
 * The Docker panel (RIC-637): this instance's containers, and Start/Stop/Delete on one or on a
 * stack. Relayed to peers (`peers/relay.ts`). A daemon that is off is a 200 with `available: false`.
 */
export function dockerRoutes(deps: AppDeps): Hono {
  const docker =
    deps.docker ?? dockerService(socketDockerApi(() => dockerSocketPath(process.env, deps.cfg.home, existsSync)), deps.cfg.home);

  const failure = (c: Context, err: unknown) =>
    err instanceof DockerError
      ? c.json({ error: err.message }, err.status as ContentfulStatusCode)
      : c.json({ error: errorMessage(err) }, 500);

  /** Only a remove reads its body: none or empty keeps the volumes. */
  async function volumesOf(c: Context, action: DockerAction): Promise<{ ok: true; volumes: boolean } | { ok: false; error: string }> {
    if (action !== "remove") return { ok: true, volumes: false };
    const text = await c.req.text();
    if (!text.trim()) return { ok: true, volumes: false };
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      return { ok: false, error: "invalid JSON body" };
    }
    const body = RemoveBody.safeParse(raw);
    return body.success ? { ok: true, volumes: body.data.volumes ?? false } : { ok: false, error: zodMessage(body.error) };
  }

  async function act(c: Context, target: DockerTarget, action: string) {
    if (!isDockerAction(action)) return c.json({ error: "not found" }, 404);
    const opts = await volumesOf(c, action);
    if (!opts.ok) return c.json({ error: opts.error }, 400);
    try {
      return c.json(await docker.act(target, action, { volumes: opts.volumes }));
    } catch (err) {
      return failure(c, err);
    }
  }

  return new Hono()
    .get("/docker", async (c) => {
      try {
        return c.json(await docker.list());
      } catch (err) {
        return failure(c, err);
      }
    })
    .post("/docker/containers/:id/:action", (c) => {
      const id = c.req.param("id");
      if (!isDockerId(id)) return c.json({ error: "invalid container id" }, 400);
      return act(c, { kind: "container", id }, c.req.param("action"));
    })
    .post("/docker/stacks/:stack/:action", (c) => {
      const name = c.req.param("stack");
      if (!isStackName(name)) return c.json({ error: "invalid stack name" }, 400);
      return act(c, { kind: "stack", name }, c.req.param("action"));
    });
}
