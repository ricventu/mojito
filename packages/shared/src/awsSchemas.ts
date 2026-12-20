import { z } from "zod";

/* The AWS login's zod bodies, apart from `aws.ts` for the same reason as `scheduleSchemas.ts`. */

/** `fresh` drops the login still waiting for its code: its link may have gone stale on AWS's side. */
export const AwsLoginBody = z.object({ profile: z.string().min(1).max(200), fresh: z.boolean().optional() });
export type AwsLoginBody = z.infer<typeof AwsLoginBody>;

/** As pasted: the server drops the whitespace and checks it against the login's link. */
export const AwsCodeBody = z.object({ code: z.string().min(1).max(8192) });
export type AwsCodeBody = z.infer<typeof AwsCodeBody>;
