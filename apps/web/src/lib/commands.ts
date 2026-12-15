import { commandsFor, type Command } from "@mojito/shared";
import { ApiError } from "@/lib/api";
import { hostApi } from "@/lib/host";

/** How much there is to clean, beside Clean: nothing at 0 or before the count is known. */
export function worktreeLabel(count: number | undefined): string | null {
  if (!count) return null;
  return `${count} worktree${count === 1 ? "" : "s"}`;
}

/** The toast as a command's terminal opens; `host` names the peer it ran on. */
export function commandMessage(name: string, alreadyOpen: boolean, host: string | null = null): string {
  const on = host === null ? "" : ` on ${host}`;
  return alreadyOpen ? `${name} is already open${on}` : `Started ${name}${on}`;
}

/** The run sheet's route (RIC-622) on this instance, or on a peer through the relay. */
export function commandRunPath(host: string | null, project: string, id: string): string {
  return hostApi(host, `/api/projects/${encodeURIComponent(project)}/commands/${encodeURIComponent(id)}/run`);
}

/**
 * A failed run's toast. A peer without the run route answers the catch-all 404 (`not found`):
 * it runs an older Mojito, which a bare "not found" would not tell.
 */
export function commandRunError(name: string, err: unknown, host: string | null): string {
  if (host !== null && err instanceof ApiError && err.status === 404 && err.message === "not found") {
    return `${name} failed: ${host} runs an older Mojito, update it to run commands there`;
  }
  return `${name} failed: ${err instanceof Error ? err.message : "unknown error"}`;
}

/** A project's quick commands (RIC-581): Clean, which has a button of its own, apart from those behind a menu. */
export function splitCommands(effective: Command[], project: string): { clean: Command | null; others: Command[] } {
  const offered = commandsFor(effective, project);
  return { clean: offered.find((c) => c.id === "clean") ?? null, others: offered.filter((c) => c.id !== "clean") };
}
