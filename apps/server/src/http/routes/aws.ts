import { AwsCodeBody, AwsLoginBody, isAwsLoginId } from "@mojito/shared";
import { Hono, type Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { AwsError, awsService, systemAwsSys } from "../../aws/service";
import type { AppDeps } from "../app";
import { errorMessage, parseBody } from "../body";

/**
 * The AWS CLI's login from Settings (RIC-661): the profiles that use `aws login`, and a login's two
 * steps. Relayed to peers (`peers/relay.ts`). Nothing here is logged: the link and the code are secrets.
 */
export function awsRoutes(deps: AppDeps): Hono {
  const aws = deps.aws ?? awsService(systemAwsSys(deps.cfg.home));

  const answer = async (c: Context, work: () => Promise<object>) => {
    try {
      return c.json(await work());
    } catch (err) {
      if (err instanceof AwsError) return c.json({ error: err.message }, err.status as ContentfulStatusCode);
      return c.json({ error: errorMessage(err) }, 500);
    }
  };

  return new Hono()
    .get("/aws", (c) => answer(c, () => aws.list()))
    .post("/aws/logins", async (c) => {
      const body = await parseBody(c, AwsLoginBody);
      if (!body.ok) return c.json({ error: body.error }, 400);
      return answer(c, () => aws.start(body.data.profile, { fresh: body.data.fresh, region: body.data.region }));
    })
    .post("/aws/logins/:id/code", async (c) => {
      const id = c.req.param("id");
      if (!isAwsLoginId(id)) return c.json({ error: "invalid login id" }, 400);
      const body = await parseBody(c, AwsCodeBody);
      if (!body.ok) return c.json({ error: body.error }, 400);
      return answer(c, () => aws.finish(id, body.data.code));
    });
}
