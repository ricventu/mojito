import { z } from "zod";
import { canonicalExcluded } from "./commands";
import { QUICK_PROMPT_MAX, type QuickPromptDraft } from "./quickPrompts";

/* The quick prompts' request bodies, apart from `quickPrompts.ts`, which Home's chunk imports. */

/** A prompt to add, or the new version of one. */
export const QuickPromptBody = z
  .object({
    text: z
      .string()
      .trim()
      .min(1)
      .max(QUICK_PROMPT_MAX)
      .refine((t) => !t.includes("\0"), "a quick prompt cannot hold a NUL"),
    project: z.string().min(1).nullable(),
    excluded: z.array(z.string().min(1)).max(100).default([]),
  })
  .transform((b): QuickPromptDraft => ({ ...b, excluded: b.project === null ? canonicalExcluded(b.excluded) : [] }));

export const QuickPromptMoveBody = z.object({ delta: z.union([z.literal(-1), z.literal(1)]) });
