import { existsSync } from "node:fs";
import { isAbsolute } from "node:path";
import { ProjectBody, removeCommandsProject, renameCommandsProject, renameQuickPromptsProject, stampEdits, unskipProject, type CommandsSetting, type QuickPromptsState } from "@mojito/shared";
import { Hono } from "hono";
import { expandHome } from "../../homePath";
import { stampTime, type AppDeps } from "../app";
import { parseBody } from "../body";

/**
 * The projects map. A path must be absolute (`~` counts, expanded to the server's home) and
 * exist on disk: a session is spawned there, and a relative path resolves against whatever cwd
 * tmux happens to have. The path is stored as typed. Every change refreshes the board, whose
 * Linear query is scoped to the project names.
 */
export function projectRoutes(deps: AppDeps): Hono {
  const exists = deps.exists ?? existsSync;
  const pathError = (typed: string): string | null => {
    const path = expandHome(typed, deps.cfg.home);
    if (!isAbsolute(path)) return `project path must be absolute: ${path}`;
    if (!exists(path)) return `project path not found: ${path}`;
    return null;
  };
  // Every client (and every peer that lists this instance) re-reads the projects.
  const changed = () => {
    void deps.tickets.refresh();
    deps.bus.emit({ type: "projects.changed" });
  };

  // A project's own commands follow its rename and go with its deletion.
  const updateCommands = (next: (s: CommandsSetting) => CommandsSetting) => {
    const before = deps.settings.get().commands;
    // Stamped like a settings write: a rename is an edit the sync must see, a removal's `excluded` cleanup is not.
    const after = stampEdits(before, next(before), stampTime(deps));
    if (JSON.stringify(after) === JSON.stringify(before)) return;
    deps.settings.setCommands(after);
    deps.bus.emit({ type: "settings.updated" });
  };

  // Its quick prompts follow its rename too, but outlive its removal: a delete would reach the nodes
  // that still have the project (`unskipProject`).
  const updateQuickPrompts = (next: (s: QuickPromptsState) => QuickPromptsState) => {
    const before = deps.settings.quickPrompts();
    const after = next(before);
    if (after === before) return;
    deps.settings.setQuickPrompts(after);
    deps.bus.emit({ type: "quickPrompts.changed" });
  };

  return new Hono()
    .get("/projects", (c) => c.json(deps.projects.list()))
    .post("/projects", async (c) => {
      const body = await parseBody(c, ProjectBody);
      if (!body.ok) return c.json({ error: body.error }, 400);
      const p = body.data;
      const invalid = pathError(p.path);
      if (invalid) return c.json({ error: invalid }, 400);
      if (deps.projects.get(p.name)) return c.json({ error: `project already exists: ${p.name}` }, 409);
      deps.projects.upsert(p);
      changed();
      return c.json(p, 201);
    })
    .put("/projects/:name", async (c) => {
      const name = c.req.param("name");
      if (!deps.projects.get(name)) return c.json({ error: `project not found: ${name}` }, 404);
      const body = await parseBody(c, ProjectBody);
      if (!body.ok) return c.json({ error: body.error }, 400);
      const p = body.data;
      const invalid = pathError(p.path);
      if (invalid) return c.json({ error: invalid }, 400);
      if (p.name !== name) {
        if (deps.projects.get(p.name)) return c.json({ error: `project already exists: ${p.name}` }, 409);
        deps.projects.rename(name, p);
        updateCommands((s) => renameCommandsProject(s, name, p.name));
        updateQuickPrompts((s) => renameQuickPromptsProject(s, name, p.name, stampTime(deps)));
        if (deps.schedules.renameProject(name, p.name) > 0) deps.bus.emit({ type: "schedules.changed" });
      } else {
        deps.projects.upsert(p);
      }
      changed();
      return c.json(p);
    })
    .delete("/projects/:name", (c) => {
      const name = c.req.param("name");
      if (!deps.projects.get(name)) return c.json({ error: `project not found: ${name}` }, 404);
      deps.projects.remove(name);
      updateCommands((s) => removeCommandsProject(s, name));
      updateQuickPrompts((s) => unskipProject(s, name));
      changed();
      return c.json({ ok: true });
    });
}
