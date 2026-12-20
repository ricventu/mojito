import { z } from "zod";
import { isAwsRegion, isNewAwsProfileName } from "./aws";

/* The AWS login's zod bodies, apart from `aws.ts` for the same reason as `scheduleSchemas.ts`. */

/**
 * `fresh` drops the login still waiting for its code: its link may have gone stale on AWS's side.
 * `region` says the profile is a new one, to be created with it.
 */
export const AwsLoginBody = z
  .object({
    profile: z.string().min(1).max(200),
    fresh: z.boolean().optional(),
    region: z.string().refine(isAwsRegion, "not an AWS region").optional(),
  })
  .refine((b) => b.region === undefined || isNewAwsProfileName(b.profile), { path: ["profile"], message: "not a name for a new profile" });
export type AwsLoginBody = z.infer<typeof AwsLoginBody>;

/** As pasted: the server drops the whitespace and checks it against the login's link. */
export const AwsCodeBody = z.object({ code: z.string().min(1).max(8192) });
export type AwsCodeBody = z.infer<typeof AwsCodeBody>;
