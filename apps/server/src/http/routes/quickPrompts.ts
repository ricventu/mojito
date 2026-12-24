import { randomBytes } from "node:crypto";
import {
  addQuickPrompt,
  editQuickPrompt,
  isQuickPromptId,
  listedQuickPrompts,
  moveQuickPrompt,
  QUICK_PROMPTS_MAX,
  QuickPromptBody,
  QuickPromptMoveBody,
  quickPromptRefusal,
  removeQuickPrompt,
  type QuickPromptsAnswer,
  type QuickPromptsState,
} from "@mojito/shared";
import { Hono } from "hono";
import { stampTime, type AppDeps } from "../app";
import { parseBody } from "../body";

/**
 * The quick prompts (spec `2026-12-24-quick-prompts-projects-sync-design.md`), written one at a time:
 * a page's stale list must not delete a prompt that has just arrived from a peer. Every success answers
 * the whole state, deletes included, which is also what a peer link reads. Between reading the state
 * and storing it nothing may `await`: a peer's merge would be lost.
 */
export function quickPromptRoutes(deps: AppDeps): Hono {
  const badId = { error: "invalid quick prompt id" };
  const gone = { error: "quick prompt not found: it may have been deleted on another machine" };
  const has = (state: QuickPromptsState, id: string) => state.items.some((i) => i.id === id);
  /** Stores a change and tells the pages and the peers; the same object is no change. */
  const store = (before: QuickPromptsState, after: QuickPromptsState): QuickPromptsAnswer => {
    if (after !== before) {
      deps.settings.setQuickPrompts(after);
      deps.bus.emit({ type: "quickPrompts.changed" });
    }
    return after;
  };

  return new Hono()
    .get("/quick-prompts", (c) => c.json<QuickPromptsAnswer>(deps.settings.quickPrompts()))
    .post("/quick-prompts", async (c) => {
      const body = await parseBody(c, QuickPromptBody);
      if (!body.ok) return c.json({ error: body.error }, 400);
      const state = deps.settings.quickPrompts();
      const refusal = quickPromptRefusal(state.items, body.data);
      if (refusal) return c.json({ error: refusal }, 409);
      if (listedQuickPrompts(state.items).length >= QUICK_PROMPTS_MAX) return c.json({ error: `at most ${QUICK_PROMPTS_MAX} quick prompts` }, 409);
      const id = `qp-${randomBytes(8).toString("hex")}`;
      return c.json(store(state, addQuickPrompt(state, body.data, id, stampTime(deps))), 201);
    })
    .post("/quick-prompts/:id", async (c) => {
      const id = c.req.param("id");
      if (!isQuickPromptId(id)) return c.json(badId, 400);
      const body = await parseBody(c, QuickPromptBody);
      if (!body.ok) return c.json({ error: body.error }, 400);
      const state = deps.settings.quickPrompts();
      if (!has(state, id)) return c.json(gone, 404);
      const refusal = quickPromptRefusal(state.items, body.data, id);
      if (refusal) return c.json({ error: refusal }, 409);
      return c.json(store(state, editQuickPrompt(state, id, body.data, stampTime(deps))));
    })
    .post("/quick-prompts/:id/move", async (c) => {
      const id = c.req.param("id");
      if (!isQuickPromptId(id)) return c.json(badId, 400);
      const body = await parseBody(c, QuickPromptMoveBody);
      if (!body.ok) return c.json({ error: body.error }, 400);
      const state = deps.settings.quickPrompts();
      if (!has(state, id)) return c.json(gone, 404);
      return c.json(store(state, moveQuickPrompt(state, id, body.data.delta)));
    })
    .post("/quick-prompts/:id/remove", (c) => {
      const id = c.req.param("id");
      if (!isQuickPromptId(id)) return c.json(badId, 400);
      // One already gone is still ok: a retried remove must not fail.
      const state = deps.settings.quickPrompts();
      return c.json(store(state, removeQuickPrompt(state, id, stampTime(deps))));
    });
}
