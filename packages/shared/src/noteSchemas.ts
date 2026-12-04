import { z } from "zod";
import { isImagePath } from "./images";
import { NOTE_KINDS, NOTE_MAX_CHARS, isHttpUrl } from "./notes";

/* The note's zod body, apart from `notes.ts` for the same reason as `scheduleSchemas.ts`. */

export const NoteBody = z
  .object({
    kind: z.enum(NOTE_KINDS),
    text: z
      .string()
      .trim()
      .min(1)
      .max(NOTE_MAX_CHARS)
      .refine((s) => !s.includes("\u0000"), "no NUL"),
  })
  .superRefine((b, ctx) => {
    const valid =
      b.kind === "url"
        ? isHttpUrl(b.text)
        : b.kind === "doc"
          ? /\.md$/i.test(b.text)
          : b.kind === "image"
            ? isImagePath(b.text)
            : true;
    if (!valid) ctx.addIssue({ code: "custom", path: ["text"], message: `not a ${b.kind}` });
  });
export type NoteBody = z.infer<typeof NoteBody>;
