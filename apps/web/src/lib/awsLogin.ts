import type { AwsProfile } from "@mojito/shared";
import { ApiError } from "./api";

/** A peer on an older Mojito answers the relay's catch-all 404. */
export function awsError(err: unknown, host: string | null): string {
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
