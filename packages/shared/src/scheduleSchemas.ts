import { z } from "zod";
import { isRunnableCommandId } from "./commands";
import { canonicalDays } from "./schedules";

/* The schedule's zod body, apart from `schedules.ts` for the same reason as `commandSchemas.ts`. */

export const ScheduleBody = z.object({
  project: z.string().trim().min(1),
  commandId: z.string().refine(isRunnableCommandId, "not a command id"),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  days: z.array(z.int().min(0).max(6)).max(7).transform(canonicalDays),
  enabled: z.boolean(),
});
export type ScheduleBody = z.infer<typeof ScheduleBody>;
