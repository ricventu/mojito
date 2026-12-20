import { isNewDoctlAccountName, type DoctlAccount, type DoctlLoginResult, type DoctlLoginStatus } from "@mojito/shared";
import { ApiError } from "./api";

/** A peer on an older Mojito answers the relay's catch-all 404. */
export function doctlError(err: unknown, host: string | null): string {
  if (host !== null && err instanceof ApiError && err.status === 404 && err.message === "not found") {
    return `${host} runs an older Mojito, update it to log in to DigitalOcean there`;
  }
  return err instanceof Error ? err.message : "unknown error";
}

const STATE_LABELS = { active: "Signed in", expired: "Expired", "signed-out": "Not signed in", unknown: "Could not check" } as const;

export function doctlStateLabel(a: DoctlAccount): string {
  return STATE_LABELS[a.state];
}

/** Who the account signs in as: the same one should sign in again. */
export function doctlIdentity(a: DoctlAccount): string | null {
  return [a.email, a.team].filter(Boolean).join(" · ") || null;
}

/** What is wrong with a new account's name, null for nothing. */
export function newAccountProblem(name: string, listed: DoctlAccount[]): string | null {
  if (name === "") return "Give it a name";
  if (!isNewDoctlAccountName(name)) return "Only lower-case letters, digits and . _ - (no spaces)";
  if (listed.some((a) => a.name === name)) return `There is already an account "${name}"`;
  return null;
}

/** doctl keeps whichever account signs in: said when it is not the one the account had. */
export function accountChanged(before: DoctlAccount | null, result: DoctlLoginResult): string | null {
  if (!before?.email || !result.email || before.email === result.email) return null;
  return `Signed in as ${result.email}: ${before.name} used ${before.email} before, and now uses ${result.email}.`;
}

/**
 * Why the login the sheet shows is over, null while it may still take an address. Only the host says so: a poll that
 * did not get through (the phone back from DigitalOcean's page before its network) leaves it waiting.
 */
export function loginEnded(status: DoctlLoginStatus | undefined, err: unknown, host: string | null): string | null {
  if (status?.state === "failed") return status.error;
  if (err instanceof ApiError && err.status === 404) return doctlError(err, host);
  return null;
}

/** As long as the server keeps a login waiting. */
const DRAFT_MS = 10 * 60_000;

/** The account being added, kept in this browser: a phone may reload the app while its owner is on DigitalOcean's page. */
export function writeDoctlDraft(host: string | null, name: string, now: number): string {
  return JSON.stringify({ host, name, at: now });
}

export function readDoctlDraft(raw: string | null, host: string | null, now: number): string | null {
  let draft: Record<string, unknown> | null;
  try {
    draft = JSON.parse(raw ?? "null") as Record<string, unknown> | null;
  } catch {
    return null;
  }
  if (!draft || draft.host !== host || typeof draft.at !== "number" || now - draft.at >= DRAFT_MS) return null;
  return typeof draft.name === "string" ? draft.name : null;
}
