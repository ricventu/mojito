import { isPgid } from "@mojito/shared";
import { Hono, type Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { DevServerError, devServerService, systemDevSys } from "../../devservers/service";
import type { AppDeps } from "../app";
import { errorMessage } from "../body";

/**
 * The Docker page's dev servers (spec `2026-12-02-dev-servers-design.md`): this instance's listening
 * php/node processes, and Stop on one. Relayed to peers (`peers/relay.ts`). No lsof is a 200 with
 * `available: false`.
 */
export function devServerRoutes(deps: AppDeps): Hono {
  const servers = deps.devServers ?? devServerService(systemDevSys(deps.cfg.home));

  const failure = (c: Context, err: unknown) =>
    err instanceof DevServerError
      ? c.json({ error: err.message }, err.status as ContentfulStatusCode)
      : c.json({ error: errorMessage(err) }, 500);

  return new Hono()
    .get("/devservers", async (c) => {
      try {
        return c.json(await servers.list());
      } catch (err) {
        return failure(c, err);
      }
    })
    .post("/devservers/:pgid/:action", async (c) => {
      if (c.req.param("action") !== "stop") return c.json({ error: "not found" }, 404);
      const pgid = c.req.param("pgid");
      if (!isPgid(pgid)) return c.json({ error: "invalid process group" }, 400);
      try {
        return c.json(await servers.stop(Number(pgid)));
      } catch (err) {
        return failure(c, err);
      }
    });
}
