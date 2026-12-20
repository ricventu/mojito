import { isAwsRegion, isNewAwsProfileName, type AwsProfile } from "@mojito/shared";
import { ApiError } from "./api";

/**
 * A peer on an older Mojito answers the relay's catch-all 404. One that has the login but cannot add a
 * profile (`adding`: its start was refused) ignores the region and looks for the profile instead.
 */
export function awsError(err: unknown, host: string | null, adding = false): string {
  if (adding && host !== null && err instanceof ApiError && err.status === 404) return `${host} runs an older Mojito, update it to add a profile there`;
  if (host !== null && err instanceof ApiError && err.status === 404 && err.message === "not found") {
    return `${host} runs an older Mojito, update it to log in to AWS there`;
  }
  return err instanceof Error ? err.message : "unknown error";
}

const STATE_LABELS = { active: "Signed in", expired: "Expired", unknown: "Could not check" } as const;

export function awsStateLabel(p: AwsProfile): string {
  return STATE_LABELS[p.state];
}

/** Whose session the profile uses: that account must sign in again. */
export function awsIdentity(p: AwsProfile): string | null {
  return [p.account, p.identity].filter(Boolean).join(" · ") || null;
}

/** Whether a refused code ended the login. A 400 is a bad paste, and a lost connection may never have reached it. */
export function loginIsOver(err: unknown): boolean {
  return err instanceof ApiError && err.status !== 400;
}

/** A profile to create: it exists once its first login has succeeded. */
export interface NewAwsProfile {
  name: string;
  region: string;
}

/** Where a new profile's region starts from: what this machine already uses. */
export function firstRegion(profiles: AwsProfile[]): string {
  return profiles.find((p) => p.region)?.region ?? "";
}

/** What is wrong with each field, null for nothing. Only the server knows the names of profiles of another kind. */
export function newProfileProblems({ name, region }: NewAwsProfile, listed: AwsProfile[]): Record<keyof NewAwsProfile, string | null> {
  const problems: Record<keyof NewAwsProfile, string | null> = { name: null, region: null };
  if (name === "") problems.name = "Give it a name";
  else if (!isNewAwsProfileName(name)) problems.name = "Only letters, digits and . _ + @ - (no spaces)";
  else if (listed.some((p) => p.name === name)) problems.name = `There is already a profile "${name}"`;
  if (region === "") problems.region = "Give its region, like eu-central-1";
  else if (!isAwsRegion(region)) problems.region = "A region looks like eu-central-1";
  return problems;
}

/** As long as the server keeps a login waiting. */
const DRAFT_MS = 10 * 60_000;

/**
 * The profile being created, kept in this browser: a phone may reload the app while its owner is on AWS's
 * page, and the same name and region lead back to the login that waits for the code.
 */
export function writeAwsDraft(host: string | null, { name, region }: NewAwsProfile, now: number): string {
  return JSON.stringify({ host, name, region, at: now });
}

export function readAwsDraft(raw: string | null, host: string | null, now: number): NewAwsProfile | null {
  let draft: Record<string, unknown> | null;
  try {
    draft = JSON.parse(raw ?? "null") as Record<string, unknown> | null;
  } catch {
    return null;
  }
  if (!draft || draft.host !== host || typeof draft.at !== "number" || now - draft.at >= DRAFT_MS) return null;
  return typeof draft.name === "string" && typeof draft.region === "string" ? { name: draft.name, region: draft.region } : null;
}
