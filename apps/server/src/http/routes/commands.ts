import { existsSync } from "node:fs";
import { query } from "@anthropic-ai/claude-agent-sdk";
import {
  applyCommandSync,
  AssistBody,
  CommandRunBody,
  CommandsSettingBody,
  CommandSyncBody,
  commandsFor,
  effectiveCommands,
  isRunnableCommandId,
  syncConflict,
  type CommandResult,
} from "@mojito/shared";
import { Hono, type Context } from "hono";
import { AssistError, assistCommand } from "../../commands/assist";
import { expandHome } from "../../homePath";
import { launchCommand, type ProjectSessionResult } from "../../sessions/launch";
import { parseBody } from "../body";
import type { AppDeps } from "../app";

/**
 * Quick commands (RIC-581): the list in force, and a command run in a project: a Claude session
 * under `mj-<slug>-<command id>`, answered like the project's git session (`alreadyOpen`). The
 * bodyless run of a stored command stays for a client on an older build. `POST /commands/sync`
 * is the one write a peer may make to this instance's settings: commands only, by id, refused when
 * the command is no longer what the sender last read (`expected`).
 */
export function commandRoutes(deps: AppDeps): Hono {
  const exists = deps.exists ?? existsSync;
  const assist = deps.assist ?? ((b: AssistBody) => assistCommand(b, { query }));
  return new Hono()
    .get("/commands", (c) => c.json({ commands: effectiveCommands(deps.settings.get().commands) }))
    .post("/commands/sync", async (c) => {
      const body = await parseBody(c, CommandSyncBody);
      if (!body.ok) return c.json({ error: body.error }, 400);
      const stored = deps.settings.get().commands;
      const conflict = syncConflict(effectiveCommands(stored), body.data.expected);
      if (conflict !== null) {
        const what = typeof conflict === "string" ? conflict : conflict.name;
        return c.json({ error: `${what} changed on ${deps.cfg.name}, check again` }, 409);
      }
      const next = applyCommandSync(stored, body.data, deps.projects.list().map((p) => p.name));
      // The result goes through the write schema: a name clash surfaces here.
      const valid = CommandsSettingBody.safeParse(next);
      if (!valid.success) return c.json({ error: valid.error.issues[0]?.message ?? "invalid commands" }, 409);
      deps.settings.setCommands(next);
      deps.bus.emit({ type: "settings.updated" });
      return c.json({ commands: effectiveCommands(deps.settings.get().commands) });
    })
    .post("/commands/assist", async (c) => {
      const body = await parseBody(c, AssistBody);
      if (!body.ok) return c.json({ error: body.error }, 400);
      try {
        return c.json(await assist(body.data));
      } catch (err) {
        if (err instanceof AssistError) return c.json({ error: err.message }, 502);
        throw err;
      }
    })
    .post("/projects/:name/commands/:id", async (c) => {
      const name = c.req.param("name");
      const project = deps.projects.get(name);
      if (!project) return c.json({ error: `project not found: ${name}` }, 404);
      const cwd = expandHome(project.path, deps.cfg.home);
      if (!exists(cwd)) return c.json({ error: `project path not found: ${cwd}` }, 400);
      const id = c.req.param("id");
      const command = commandsFor(effectiveCommands(deps.settings.get().commands), name).find((x) => x.id === id);
      if (!command) return c.json({ error: `command not found: ${id}` }, 404);
      return answer(c, await launchCommand(name, command, deps.launch));
    })
    // The run sheet's (RIC-622): the command as the sender has it, with the sheet's picks. Nothing
    // is looked up by id — on a peer it is the sender's command — the id only names the session.
    .post("/projects/:name/commands/:id/run", async (c) => {
      const name = c.req.param("name");
      const project = deps.projects.get(name);
      if (!project) return c.json({ error: `project not found: ${name}` }, 404);
      const id = c.req.param("id");
      if (!isRunnableCommandId(id)) return c.json({ error: `invalid command id: ${id}` }, 400);
      const body = await parseBody(c, CommandRunBody);
      if (!body.ok) return c.json({ error: body.error }, 400);
      const cwd = expandHome(project.path, deps.cfg.home);
      if (!exists(cwd)) return c.json({ error: `project path not found: ${cwd}` }, 400);
      return answer(c, await launchCommand(name, { id, ...body.data }, deps.launch));
    });
}

function answer(c: Context, launched: ProjectSessionResult) {
  if (!launched.ok) return c.json({ error: launched.error, ...(launched.sessionId ? { sessionId: launched.sessionId } : {}) }, launched.status);
  return c.json({ session: launched.session, alreadyOpen: launched.alreadyOpen } satisfies CommandResult);
}
