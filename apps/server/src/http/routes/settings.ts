import { SettingsBody, sameOrder, stampEdits, TOUCH_KEY_IDS } from "@mojito/shared";
import { Hono } from "hono";
import { stampTime, type AppDeps } from "../app";
import { parseBody } from "../body";

export function settingsRoutes(deps: AppDeps): Hono {
  return new Hono()
    .get("/settings", (c) => c.json(deps.settings.get()))
    .put("/settings", async (c) => {
      const body = await parseBody(c, SettingsBody);
      if (!body.ok) return c.json({ error: body.error }, 400);
      // The server owns a command's edit date (the sync compares them): one a client sends is dropped.
      const { commands, touchKeys, ...rest } = body.data;
      const before = deps.settings.get();
      deps.settings.set(commands ? { ...rest, commands: stampEdits(before.commands, commands, stampTime(deps)) } : rest);
      // The touch keys' order is dated only when it changes: a save of the order in force must not
      // win over a real edit made on another node (the peer links adopt the newest date).
      if (touchKeys && !sameOrder(touchKeys.order, before.touchKeys?.order ?? TOUCH_KEY_IDS)) {
        deps.settings.setTouchKeys({ order: touchKeys.order, editedAt: stampTime(deps) });
      }
      deps.bus.emit({ type: "settings.updated" });
      return c.json(deps.settings.get());
    });
}
