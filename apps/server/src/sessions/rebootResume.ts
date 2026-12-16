import type { SessionMeta } from "@mojito/shared";
import type { SessionsRepo } from "../db/sessions";
import type { LastRun, SettingsRepo } from "../db/settings";
import type { LaunchResult } from "./launch";

/**
 * How long before Mojito stopped an end nobody asked for still counts as the shutdown's: systemd
 * stops the panes and Mojito together, so a claude's SessionEnd may arrive first.
 */
export const STOP_WINDOW_MS = 60_000;
/** The longest one session holds up the next. */
export const START_WAIT_MS = 30_000;
export const START_POLL_MS = 500;

type RunStore = Pick<SettingsRepo, "lastRun" | "setLastRun">;

/**
 * The sessions a reboot cut off, oldest `createdAt` first (a resume sets a new one, and Home sorts
 * by it). `cutOff` holds the ids the boot reconcile ended: still live when the machine went down.
 * Never one the human quit or the OOM killer took, nor one Resume could not reopen.
 */
export function sessionsToResume(rows: SessionMeta[], cutOff: ReadonlySet<string>, stoppedAt: number | null): SessionMeta[] {
  const endedByShutdown = (s: SessionMeta) =>
    stoppedAt !== null && (s.endReason === "other" || s.endReason === "gone") && s.lastEventAt >= stoppedAt - STOP_WINDOW_MS;
  return rows
    .filter((s) => s.state === "ended" && s.kind !== "shell" && !!s.claudeSessionId && s.cwd !== "")
    .filter((s) => cutOff.has(s.id) || endedByShutdown(s))
    .sort((a, b) => a.createdAt - b.createdAt);
}

/**
 * Opens this run and answers the previous one, but only when the machine rebooted in between: null
 * on a plain restart, on the first start ever, and when the boot id cannot be read (the stored one
 * is then kept, for the next start to compare).
 */
export function openRun(settings: RunStore, bootId: string | null): LastRun | null {
  const previous = settings.lastRun();
  const current = bootId ?? previous?.bootId;
  if (current !== undefined) settings.setLastRun({ bootId: current, stoppedAt: null });
  return previous && previous.bootId !== current ? previous : null;
}

/** Notes when Mojito stopped; with no run stored there is nothing to note it on. */
export function closeRun(settings: RunStore, now: number): void {
  const run = settings.lastRun();
  if (run) settings.setLastRun({ ...run, stoppedAt: now });
}

export interface RebootResumeDeps {
  settings: RunStore & Pick<SettingsRepo, "get">;
  sessions: Pick<SessionsRepo, "list" | "get">;
  /** `resumeSession` (launch.ts): the conversation reopens and waits, nothing is sent to it. */
  resume(id: string): Promise<LaunchResult>;
  /** Mojito is shutting down: the database may be closed, so nothing is read any more. */
  stopped(): boolean;
  sleep(ms: number): Promise<void>;
  log(line: string): void;
}

async function resumeOne({ id, createdAt }: SessionMeta, deps: RebootResumeDeps): Promise<string> {
  // The round takes a while: one the human resumed (and maybe quit), relaunched or removed since it
  // was picked is theirs. Every new start sets a new `createdAt`.
  const current = deps.sessions.get(id);
  if (current?.state !== "ended" || current.createdAt !== createdAt) return "skipped: it changed meanwhile";
  try {
    const result = await deps.resume(id);
    if (result.ok) return "resumed";
    // Tapped meanwhile, or started by a schedule.
    return result.sessionId ? "already live" : `failed: ${result.error}`;
  } catch (err) {
    return `failed: ${err instanceof Error ? err.message : String(err)}`;
  }
}

/** Waits for claude to come up (its first hook moves the row on), so that they do not all boot at once. */
async function waitStarted(id: string, deps: RebootResumeDeps): Promise<void> {
  for (let waited = 0; waited < START_WAIT_MS; waited += START_POLL_MS) {
    if (deps.sessions.get(id)?.state !== "starting") return;
    await deps.sleep(START_POLL_MS);
    if (deps.stopped()) return;
  }
}

/**
 * After a reboot of the machine (which, unlike a restart of Mojito, kills tmux and every claude in
 * it), reopens the sessions it cut off, one at a time. The new boot id is stored first, whatever
 * the setting says: a crash halfway never repeats the round, and turning the setting on later never
 * brings back an old reboot's sessions.
 */
export async function resumeAfterReboot(deps: RebootResumeDeps, bootId: string | null, cutOff: ReadonlySet<string>): Promise<void> {
  const previous = openRun(deps.settings, bootId);
  if (!previous || !deps.settings.get().resumeAfterReboot) return;
  for (const row of sessionsToResume(deps.sessions.list(), cutOff, previous.stoppedAt)) {
    if (deps.stopped()) return;
    const outcome = await resumeOne(row, deps);
    deps.log(`resume after reboot: ${row.id} ${outcome}`);
    if (deps.stopped()) return;
    if (outcome === "resumed") await waitStarted(row.id, deps);
  }
}
