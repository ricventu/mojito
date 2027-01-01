import { serveStatic } from "@hono/node-server/serve-static";
import type { AssistAnswer, AssistBody } from "@mojito/shared";
import { Hono } from "hono";
import type { ServerConfig } from "../config";
import type { Db } from "../db/db";
import type { ProjectsRepo } from "../db/projects";
import type { NotesRepo } from "../db/notes";
import type { SchedulesRepo } from "../db/schedules";
import type { SessionsRepo } from "../db/sessions";
import type { SettingsRepo } from "../db/settings";
import type { TasksRepo } from "../db/tasks";
import type { EventBus } from "../events/bus";
import type { DirListResult } from "../fs/dirs";
import type { LinearClient } from "../linear/client";
import type { PeerRegistry } from "../peers/registry";
import type { LaunchDeps } from "../sessions/launch";
import type { TaskQueue } from "../tasks/runner";
import type { TicketCache } from "../tickets/cache";
import { tokenMatches } from "../token";
import { errorMessage } from "./body";
import { gitRoutes, type GitSync } from "./routes/git";
import { commandRoutes } from "./routes/commands";
import { docsRoutes, type DocsReader } from "./routes/docs";
import { dockerRoutes } from "./routes/docker";
import type { DockerService } from "../docker/service";
import { devServerRoutes } from "./routes/devServers";
import type { DevServerService } from "../devservers/service";
import { machineRoutes } from "./routes/machine";
import type { MachineService } from "../machine/service";
import { awsRoutes } from "./routes/aws";
import { doctlRoutes } from "./routes/doctl";
import type { AwsService } from "../aws/service";
import type { DoctlService } from "../doctl/service";
import { fsRoutes } from "./routes/fs";
import { gitGraphRoutes, type GitReader } from "./routes/gitGraph";
import { healthRoutes } from "./routes/health";
import { hookRoutes } from "./routes/hook";
import { peerRoutes } from "./routes/peers";
import { projectRoutes } from "./routes/projects";
import { noteRoutes } from "./routes/notes";
import { quickPromptRoutes } from "./routes/quickPrompts";
import { scheduleRoutes } from "./routes/schedules";
import type { ReplyTmux } from "../sessions/reply";
import { sessionRoutes } from "./routes/sessions";
import { settingsRoutes } from "./routes/settings";
import { taskRoutes } from "./routes/tasks";
import { ticketRoutes } from "./routes/tickets";

export interface AppDeps {
  /** How a reply reaches a session's pane; tmux itself unless a test says otherwise. */
  replyTmux?: ReplyTmux;
  cfg: ServerConfig;
  db: Db;
  projects: ProjectsRepo;
  settings: SettingsRepo;
  sessions: SessionsRepo;
  tasks: TasksRepo;
  schedules: SchedulesRepo;
  notes: NotesRepo;
  bus: EventBus;
  linear: Pick<LinearClient, "listTeamStates" | "setStatus" | "setPriority" | "uploadImage" | "issueDescription" | "issueBlockers">;
  tickets: TicketCache;
  launch: LaunchDeps;
  taskQueue: Pick<TaskQueue, "enqueue" | "retry">;
  /** A project's Pull and Push. Default: real git (`defaultGitSync`). */
  git?: GitSync;
  /** A project's linked worktree count, for its Clean badge. Default: real git (`countWorktrees`). */
  worktrees?(cwd: string): Promise<number>;
  /** A project's git graph, commit details and diffs (read-only). Default: real git (`defaultGitReader`). */
  gitRead?: GitReader;
  /** A project's markdown list and documents (read-only). Default: real git and disk (`docsReader`). */
  docsRead?: DocsReader;
  /** A folder's subfolders, for the project folder picker. Default: the real disk (`listDirs`). */
  listDirs?(path: string): Promise<DirListResult>;
  /** The command form's AI help. Default: the Agent SDK (`assistCommand`). */
  assist?(body: AssistBody): Promise<AssistAnswer>;
  /** The Docker panel's daemon. Default: the local socket (`dockerService`). */
  docker?: DockerService;
  /** The Docker page's dev servers. Default: this machine (`lsof` + `ps`). */
  devServers?: DevServerService;
  /** This machine's load, on the same page. Default: read from the system (`machineService`). */
  machine?: MachineService;
  /** The AWS CLI's login (Settings). Default: this machine's `aws` (`awsService`). */
  aws?: AwsService;
  /** The DigitalOcean CLI's login (Settings). Default: this machine's `doctl` (`doctlService`). */
  doctl?: DoctlService;
  /** The other instances (`MOJITO_PEERS`); none when absent. */
  peers?: PeerRegistry;
  /** The fetch a launch on a peer goes through. Default: the global one. */
  peerFetch?: typeof fetch;
  /** The built web client; with none, only `/api` is served. */
  staticDir?: string;
  /** Project path validation. Default `fs.existsSync`. */
  exists?(path: string): boolean;
  /** Deletes a session's hook settings file or images dir. Default `fs.rmSync`, recursive. */
  removeFile?(path: string): void;
  now?(): number;
}

export function createApp(deps: AppDeps): Hono {
  const app = new Hono();

  app.onError((err, c) => {
    console.error(`${c.req.method} ${c.req.path} failed:`, err);
    return c.json({ error: errorMessage(err) }, 500);
  });

  // Every /api route but health wants the token in a header — /api/hook included, whose curl
  // carries the one written into the session's hook settings. Never from the query string:
  // that is the first-visit handoff the client strips, not a credential the API accepts.
  app.use("/api/*", async (c, next) => {
    if (c.req.path === "/api/health") return next();
    if (!tokenMatches(c.req.header("x-mojito-token"), deps.cfg.token)) return c.json({ error: "unauthorized" }, 401);
    return next();
  });

  app.route("/api", healthRoutes());
  app.route("/api", hookRoutes(deps));
  app.route("/api", projectRoutes(deps));
  app.route("/api", fsRoutes(deps));
  app.route("/api", gitRoutes(deps));
  app.route("/api", commandRoutes(deps));
  app.route("/api", gitGraphRoutes(deps));
  app.route("/api", docsRoutes(deps));
  app.route("/api", scheduleRoutes(deps));
  app.route("/api", noteRoutes(deps));
  app.route("/api", dockerRoutes(deps));
  app.route("/api", devServerRoutes(deps));
  app.route("/api", machineRoutes(deps));
  app.route("/api", awsRoutes(deps));
  app.route("/api", doctlRoutes(deps));
  app.route("/api", settingsRoutes(deps));
  app.route("/api", quickPromptRoutes(deps));
  app.route("/api", ticketRoutes(deps));
  app.route("/api", sessionRoutes(deps));
  app.route("/api", taskRoutes(deps));
  app.route("/api", peerRoutes(deps));

  // Neither falls through to the web client: an unknown API path is an error the caller must
  // see as one, and a plain GET on /ws/* is a WebSocket that failed to upgrade.
  app.all("/api/*", (c) => c.json({ error: "not found" }, 404));
  app.all("/ws/*", (c) => c.json({ error: "not found" }, 404));

  if (deps.staticDir) {
    const root = deps.staticDir;
    // The page names the build's hashed assets. Without this a browser may reuse it for a while
    // on its own judgement, and an installed app then reopens on the build before a deploy.
    app.use("*", async (c, next) => {
      await next();
      if (c.res.headers.get("content-type")?.startsWith("text/html")) c.header("cache-control", "no-cache");
    });
    app.use("*", serveStatic({ root }));
    // Client-side routes (/session/<id>, …) are the app's own: every other GET gets index.html.
    app.get("*", serveStatic({ root, path: "index.html" }));
  }

  return app;
}

/** The moment a write is stamped with, as the ISO string a command's `editedAt` holds. */
export function stampTime(deps: Pick<AppDeps, "now">): string {
  return new Date((deps.now ?? Date.now)()).toISOString();
}
