// The DigitalOcean CLI's login from Settings: doctl's auth contexts, their state, and the two steps of a
// login. Spec `2026-12-20-doctl-login-design.md`. No zod here (Home imports the barrel).

/** `signed-out`: the context has no token at all. `unknown`: doctl could not tell (no network, for one). */
export type DoctlState = "active" | "expired" | "signed-out" | "unknown";

/** An auth context of doctl: an account, or a team of one, that commands can use. */
export interface DoctlAccount {
  name: string;
  /** The context doctl uses when a command names none. */
  current: boolean;
  /** Who it signs in as, null when unreadable. */
  email: string | null;
  team: string | null;
  state: DoctlState;
  /** doctl's words, with `unknown` only. */
  detail?: string;
}

export type DoctlAnswer = { available: true; accounts: DoctlAccount[] } | { available: false; reason: string };

/** A login under way: DigitalOcean's page to open, and the id its address goes to. */
export interface DoctlLogin {
  id: string;
  url: string;
}

/** A sign-in that worked: who signed in (doctl may not say), and what went wrong afterwards. */
export interface DoctlLoginResult {
  ok: true;
  email: string | null;
  team: string | null;
  warning?: string;
}

/** Where a login is: it may finish without its address, in a browser on the machine itself. */
export type DoctlLoginStatus = { state: "waiting" } | { state: "signed-in"; result: DoctlLoginResult } | { state: "failed"; error: string };

/** A name Mojito gives to a new context: doctl lower-cases names, and one word needs no quoting. */
export function isNewDoctlAccountName(s: string): boolean {
  return /^[a-z0-9][a-z0-9._-]{0,63}$/.test(s);
}

export function isDoctlLoginId(s: string): boolean {
  return /^[0-9a-f]{16}$/.test(s);
}
