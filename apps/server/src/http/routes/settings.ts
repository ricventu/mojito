import { SettingsBody, stampEdits } from "@mojito/shared";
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
      const { commands } = body.data;
      const stamped = commands ? { ...body.data, commands: stampEdits(deps.settings.get().commands, commands, stampTime(deps)) } : body.data;
      deps.settings.set(stamped);
      deps.bus.emit({ type: "settings.updated" });
      return c.json(deps.settings.get());
    });
}
