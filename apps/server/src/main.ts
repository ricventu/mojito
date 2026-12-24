import { existsSync, mkdirSync } from "node:fs";
import type { Server } from "node:http";
import { join } from "node:path";
import { query } from "@anthropic-ai/claude-agent-sdk";
import { serve } from "@hono/node-server";
import { WebSocketServer } from "ws";
import { REPO_ROOT, loadConfig, loadEnvFile } from "./config";
import { openDb } from "./db/db";
import { ProjectsRepo } from "./db/projects";
import { NotesRepo } from "./db/notes";
import { SchedulesRepo } from "./db/schedules";
import { SessionsRepo } from "./db/sessions";
import { SettingsRepo } from "./db/settings";
import { TasksRepo } from "./db/tasks";
import { readBootId } from "./env/bootId";
import { registerEnvKeysAddedSince, snapshotEnvKeys } from "./env/childEnv";
import { EventBus } from "./events/bus";
import { createApp } from "./http/app";
import { LinearClient } from "./linear/client";
import { PeerLink } from "./peers/link";
import { PeerRegistry } from "./peers/registry";
import { defaultLaunchIo, resumeSession, type LaunchDeps } from "./sessions/launch";
import { closeRun, resumeAfterReboot } from "./sessions/rebootResume";
import { reconcileSessions } from "./sessions/reconcile";
import { EndWatch } from "./sessions/ends";
import { oomKilledSince, paneScope } from "./sessions/oom";
import { claudeConfigDir } from "./sessions/conversation";
import { LiveMessages } from "./sessions/liveMessages";
import { startPaneWatch } from "./sessions/paneWatch";
import { startScheduler } from "./schedules/scheduler";
import { linearImageFetcher } from "./tasks/images";
import { assistCommand } from "./commands/assist";
import { TaskQueue } from "./tasks/runner";
import { TicketCache } from "./tickets/cache";
import { PREFIX, listSessions, livePanes } from "./tmux/tmux";
import { startHeartbeat } from "./ws/heartbeat";
import { handleUpgrade } from "./ws/upgrade";

// Last-resort backstops: a stray async error (a ws frame, a hook) is logged, not fatal.
process.on("uncaughtException", (e) => console.error("uncaughtException:", e));
process.on("unhandledRejection", (e) => console.error("unhandledRejection:", e));

async function main(): Promise<void> {
  // Whatever .env.local adds (the token, the Linear key, anything it grows later) is Mojito's
  // own and is scrubbed from every child's environment. The diff must close before the first
  // spawn.
  const beforeEnv = snapshotEnvKeys();
  loadEnvFile(join(REPO_ROOT, ".env.local"));
  registerEnvKeysAddedSince(beforeEnv);

  const cfg = loadConfig();
  mkdirSync(cfg.stateDir, { recursive: true });
  const db = openDb(join(cfg.stateDir, "mojito.db"));
  const projects = new ProjectsRepo(db);
  const settings = new SettingsRepo(db);
  const sessions = new SessionsRepo(db);
  const tasks = new TasksRepo(db);
  const schedules = new SchedulesRepo(db);
  const notes = new NotesRepo(db);

  tasks.failInterrupted(Date.now());

  const bus = new EventBus();
  const linear = new LinearClient(cfg.linearApiKey);
  const tickets = new TicketCache({ linear, projects: () => projects.list().map((p) => p.name), bus });
  const prompts = () => settings.get().prompts;
  const launch: LaunchDeps = { cfg, sessions, notes, projects, bus, linear, tickets, prompts, ...defaultLaunchIo() };
  // Nothing is re-enqueued at boot: `failInterrupted` above already failed whatever was in
  // flight, and those are retried from the UI.
  const taskQueue = new TaskQueue({
    tasks,
    projects,
    linear,
    bus,
    tickets,
    query,
    fetchImage: linearImageFetcher(cfg.linearApiKey),
    now: Date.now,
    prompts,
  });

  // Why each session ends, logged one line each (ends.ts). Subscribed before the reconcile, so
  // the rows it ends are logged too.
  const ends = new EndWatch({ sessions, bus, now: Date.now, paneScope, oomKilledSince });
  const bootId = await readBootId();
  const { ended, adopted, revived } = await reconcileSessions({
    sessions,
    listTmux: () => listSessions(PREFIX),
    projectNames: () => projects.list().map((p) => p.name),
    bus,
    now: Date.now,
  });
  if (ended.length + adopted.length + revived.length > 0) {
    console.log(`reconciled sessions: ${ended.length} ended, ${adopted.length} adopted, ${revived.length} revived`);
  }
  tickets.start();
  // Every 5 s from tmux: session names (`/rename` fires no hook, the pane title has it), and
  // the sessions whose tmux is gone with no SessionEnd (paneWatch.ts); with them, what the working ones say.
  const messages = new LiveMessages({ sessions, bus, configDir: claudeConfigDir(cfg.home) });
  const stopPanes = startPaneWatch({ sessions, bus, ends, messages, livePanes: () => livePanes(PREFIX) });

  // The other instances: one event socket each, never awaited — a peer that is down only means
  // its sidebar section says offline.
  const peers = new PeerRegistry(
    cfg.name,
    cfg.peers.map((peer) => new PeerLink({ peer, token: cfg.token, bus, settings, projects: () => projects.list().map((p) => p.name) })),
  );
  if (cfg.peers.length > 0) console.log(`peers: ${cfg.peers.map((p) => `${p.name} (${p.url})`).join(", ")}`);

  // Every 15 s it fires the schedules due in the current minute, each once (schedules/scheduler.ts).
  const stopScheduler = startScheduler({ schedules, settings, launch, bus, now: () => new Date() });

  const webDist = join(cfg.repoRoot, "apps", "web", "dist");
  const staticDir = existsSync(webDist) ? webDist : undefined;
  const app = createApp({
    cfg,
    db,
    projects,
    settings,
    sessions,
    tasks,
    schedules,
    notes,
    bus,
    linear,
    tickets,
    launch,
    taskQueue,
    assist: (body) => assistCommand(body, { query }),
    peers,
    staticDir,
  });

  let stopping = false;
  // After a reboot, the sessions it cut off (sessions/rebootResume.ts). Started once the server
  // listens: claude's first hook needs it, and a start that cannot listen must not use up the reboot.
  const resumeCutOff = () =>
    resumeAfterReboot(
      {
        settings,
        sessions,
        resume: (id) => resumeSession(id, launch),
        stopped: () => stopping,
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        log: (line) => console.log(line),
      },
      bootId,
      new Set(ended),
    ).catch((err) => console.error("resuming the sessions after a reboot failed:", err));

  const server = serve({ fetch: app.fetch, port: cfg.port, hostname: cfg.host }, () => {
    console.log(`Mojito on http://${cfg.host}:${cfg.port}${staticDir ? "" : " (API only: no apps/web/dist)"}`);
    void resumeCutOff();
  }) as Server;
  // A listen failure (EADDRINUSE: the port is taken, e.g. by the old app) would otherwise leave
  // a process that serves nothing yet keeps polling Linear and holding the database. Exit, so
  // systemd's Restart= (or the human) sees the failure.
  server.on("error", (err) => {
    console.error(`cannot listen on ${cfg.host}:${cfg.port}:`, err);
    process.exit(1);
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
  // A socket severed by a NAT/Tailscale idle timeout or a phone in a pocket emits no close, so
  // its pty (a `tmux attach`) would never be released: ping every client, reap the silent ones.
  const stopHeartbeat = startHeartbeat(wss);
  server.on("close", stopHeartbeat);
  server.on("upgrade", (req, socket, head) => handleUpgrade(req, socket, head, { token: cfg.token, wss, sessions, bus, peers }));
  peers.start();

  // Stop serving and let go of the database; the tmux sessions are deliberately left alone —
  // they outlive the server, and the next boot reconciles with them. Dropping the sockets
  // only detaches the browser terminals (each pty is a `tmux attach` client).
  const shutdown = (signal: string) => {
    if (stopping) return;
    stopping = true;
    try {
      closeRun(settings, Date.now());
    } catch (err) {
      // A full disk must not leave the server half stopped.
      console.error("noting when Mojito stopped failed:", err);
    }
    console.log(`${signal}: shutting down`);
    peers.stop();
    tickets.stop();
    stopPanes();
    stopScheduler();
    ends.stop();
    messages.stop();
    for (const ws of wss.clients) ws.terminate();
    server.close(() => {
      db.close();
      process.exit(0);
    });
    server.closeAllConnections();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
