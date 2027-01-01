import { z } from "zod";
import { EFFORTS, MODELS } from "./models";
import { CommandsSettingBody } from "./commandSchemas";
import { PromptsBody } from "./prompts";
import { TOUCH_KEY_IDS } from "./touchKeys";

export const LaunchTicketBody = z.object({
  kind: z.literal("ticket"),
  ticket: z.string().regex(/^[A-Z][A-Z0-9]*-\d+$/),
  model: z.enum(MODELS),
  effort: z.enum(EFFORTS),
  /** Ask the session to work in a git worktree of its own rather than in the shared checkout. */
  worktree: z.boolean().optional(),
});
export type LaunchTicketBody = z.infer<typeof LaunchTicketBody>;

export const LaunchFreeBody = z
  .object({
    kind: z.enum(["claude", "shell"]),
    project: z.string().nullable(),
    model: z.enum(MODELS).optional(),
    effort: z.enum(EFFORTS).optional(),
  })
  .superRefine((body, ctx) => {
    if (body.kind !== "claude") return;
    for (const field of ["model", "effort"] as const) {
      if (body[field] === undefined) {
        ctx.addIssue({ code: "custom", path: [field], message: `${field} is required for a claude session` });
      }
    }
  });
export type LaunchFreeBody = z.infer<typeof LaunchFreeBody>;

export const LaunchBody = z.discriminatedUnion("kind", [LaunchTicketBody, LaunchFreeBody]);
export type LaunchBody = z.infer<typeof LaunchBody>;

export const ProjectBody = z.object({
  name: z.string().min(1),
  /** Absolute, or under the server's home: `~` or `~/…` (expanded by the server, stored as typed). */
  path: z.string().regex(/^(\/|~(\/|$))/),
  teamKey: z.string().regex(/^[A-Z][A-Z0-9]*$/),
});
export type ProjectBody = z.infer<typeof ProjectBody>;

/** Names are unique ignoring case, so a favourite is told apart by what the chip shows. */
export const FavoritesBody = z
  .array(z.object({ name: z.string().trim().min(1).max(60), search: z.string().max(2000) }))
  .max(50)
  .superRefine((list, ctx) => {
    const seen = new Set<string>();
    for (const { name } of list) {
      const key = name.toLowerCase();
      if (seen.has(key)) ctx.addIssue({ code: "custom", message: `duplicate favourite name: ${name}` });
      seen.add(key);
    }
  });

/** The touch keys' order (RIC-659): every key once. A reset sends the shipped order. */
export const TouchKeysBody = z.object({
  order: z
    .array(z.enum(TOUCH_KEY_IDS))
    .refine((order) => order.length === TOUCH_KEY_IDS.length && new Set(order).size === order.length, "order must list every key once"),
});

/** A partial update: each key sent replaces that part of the settings, a key left out keeps it. */
export const SettingsBody = z.object({
  statusDefaults: z.record(z.string(), z.object({ model: z.enum(MODELS), effort: z.enum(EFFORTS) })).optional(),
  prompts: PromptsBody.optional(),
  favorites: FavoritesBody.optional(),
  commands: CommandsSettingBody.optional(),
  resumeAfterReboot: z.boolean().optional(),
  /** Stamped by the server, which keeps it only when the order changed. */
  touchKeys: TouchKeysBody.optional(),
});
export type SettingsBody = z.infer<typeof SettingsBody>;

export const StatusBody = z.object({ status: z.string().min(1) });
export type StatusBody = z.infer<typeof StatusBody>;

/** `POST /api/tickets/:id/priority` (RIC-610): Linear's 0 none, 1 urgent … 4 low. */
export const PriorityBody = z.object({ priority: z.number().int().min(0).max(4) });
export type PriorityBody = z.infer<typeof PriorityBody>;

/** A reply is a prompt: as long as a quick prompt may be. */
export const REPLY_MAX_CHARS = 4000;

/**
 * `POST /api/sessions/:id/reply`: text typed into claude's prompt from the work list. Line breaks and tabs are
 * the only control characters taken: an escape sequence could end the paste early and press keys.
 */
export const ReplyBody = z.object({
  text: z
    .string()
    .transform((s) => s.replace(/\r\n?/g, "\n").trim())
    .pipe(
      z
        .string()
        .min(1)
        .max(REPLY_MAX_CHARS)
        .refine((s) => !/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/.test(s), "no control characters"),
    ),
});
export type ReplyBody = z.infer<typeof ReplyBody>;

/** `POST /api/docker/…/remove` (RIC-637): `volumes` also deletes the volumes no other container mounts. */
export const RemoveBody = z.object({ volumes: z.boolean().optional() });
export type RemoveBody = z.infer<typeof RemoveBody>;
