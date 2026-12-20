import { DoctlCallbackBody, DoctlLoginBody, isDoctlLoginId } from "@mojito/shared";
import { Hono, type Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { DoctlError, doctlService, systemDoctlSys } from "../../doctl/service";
import type { AppDeps } from "../app";
import { errorMessage, parseBody } from "../body";

/**
 * The DigitalOcean CLI's login from Settings (spec `2026-12-20-doctl-login-design.md`): doctl's accounts, and a
 * login's two steps. Relayed to peers (`peers/relay.ts`). Nothing here is logged: the link and the address are secrets.
 */
export function doctlRoutes(deps: AppDeps): Hono {
  const doctl = deps.doctl ?? doctlService(systemDoctlSys(deps.cfg.home));

  const answer = async (c: Context, work: () => Promise<object> | object) => {
    try {
      return c.json(await work());
    } catch (err) {
      if (err instanceof DoctlError) return c.json({ error: err.message }, err.status as ContentfulStatusCode);
      return c.json({ error: errorMessage(err) }, 500);
    }
  };

  return new Hono()
    .get("/doctl", (c) => answer(c, () => doctl.list()))
    .post("/doctl/logins", async (c) => {
      const body = await parseBody(c, DoctlLoginBody);
      if (!body.ok) return c.json({ error: body.error }, 400);
      return answer(c, () => doctl.start(body.data.account, { fresh: body.data.fresh, isNew: body.data.new }));
    })
    .get("/doctl/logins/:id", (c) => {
      const id = c.req.param("id");
      if (!isDoctlLoginId(id)) return c.json({ error: "invalid login id" }, 400);
      return answer(c, () => doctl.status(id));
    })
    .post("/doctl/logins/:id/callback", async (c) => {
      const id = c.req.param("id");
      if (!isDoctlLoginId(id)) return c.json({ error: "invalid login id" }, 400);
      const body = await parseBody(c, DoctlCallbackBody);
      if (!body.ok) return c.json({ error: body.error }, 400);
      return answer(c, () => doctl.finish(id, body.data.address));
    });
}
