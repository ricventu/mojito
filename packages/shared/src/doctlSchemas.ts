import { z } from "zod";
import { isNewDoctlAccountName } from "./doctl";

/* The DigitalOcean login's zod bodies, apart from `doctl.ts` for the same reason as `scheduleSchemas.ts`. */

/** `fresh` drops the login still waiting: its link may have expired. `new`: the account is to be created. */
export const DoctlLoginBody = z
  .object({
    account: z.string().min(1).max(200),
    fresh: z.boolean().optional(),
    new: z.boolean().optional(),
  })
  .refine((b) => !b.new || isNewDoctlAccountName(b.account), { path: ["account"], message: "not a name for a new account" });
export type DoctlLoginBody = z.infer<typeof DoctlLoginBody>;

/** The address the browser was sent to after the approval, as pasted: the server checks it against the link. */
export const DoctlCallbackBody = z.object({ address: z.string().min(1).max(8192) });
export type DoctlCallbackBody = z.infer<typeof DoctlCallbackBody>;
