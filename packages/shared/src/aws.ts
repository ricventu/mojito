// The AWS CLI's login from Settings (RIC-661): the profiles that use `aws login`, their state, and the
// two steps of a login. Spec `2026-12-20-aws-login-design.md`. No zod here (Home imports the barrel).

/** `unknown`: the CLI could not tell (no network, for one). */
export type AwsSessionState = "active" | "expired" | "unknown";

export interface AwsProfile {
  name: string;
  /** The account and the name its session belongs to: the same one must sign in again. Null when unreadable. */
  account: string | null;
  identity: string | null;
  /** Null when the config file gives it none, absent from an older peer. */
  region?: string | null;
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

/** What became of a code that was accepted. `warning`: signed in, but the new profile's region was not saved. */
export interface AwsLoginResult {
  ok: true;
  warning?: string;
}

/** A name Mojito gives to a new profile: one word, so no command line ever has to quote it. */
export function isNewAwsProfileName(s: string): boolean {
  return /^[A-Za-z0-9_][A-Za-z0-9._+@-]{0,63}$/.test(s);
}

/** The shape of a region (`eu-central-1`, `us-gov-west-1`), not whether AWS has it. */
export function isAwsRegion(s: string): boolean {
  return s.length <= 40 && /^[a-z]+(-[a-z]+)+-\d{1,2}$/.test(s);
}

export function isAwsLoginId(s: string): boolean {
  return /^[0-9a-f]{16}$/.test(s);
}
