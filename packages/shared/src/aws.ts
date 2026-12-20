// The AWS CLI's login from Settings (RIC-661): the profiles that use `aws login`, their state, and the
// two steps of a login. Spec `2026-12-20-aws-login-design.md`. No zod here (Home imports the barrel).

/** `unknown`: the CLI could not tell (no network, for one). */
export type AwsSessionState = "active" | "expired" | "unknown";

export interface AwsProfile {
  name: string;
  /** The account and the name its session belongs to: the same one must sign in again. Null when unreadable. */
  account: string | null;
  identity: string | null;
  state: AwsSessionState;
  /** The CLI's words, with `unknown` only. */
  detail?: string;
}

export type AwsAnswer = { available: true; profiles: AwsProfile[] } | { available: false; reason: string };

/** A login under way: AWS's page to open, and the id its code goes to. */
export interface AwsLogin {
  id: string;
  url: string;
}

export function isAwsLoginId(s: string): boolean {
  return /^[0-9a-f]{16}$/.test(s);
}
