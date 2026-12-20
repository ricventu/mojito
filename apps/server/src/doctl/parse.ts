import { isAbsolute, join } from "node:path";
import type { DoctlState } from "@mojito/shared";
import { Document, parse, parseDocument } from "yaml";

/** One run of doctl. With `-o json` its errors come on stdout, otherwise as an `Error:` line. */
export interface DoctlExit {
  code: number | null;
  stdout: string;
  stderr: string;
}

export interface Context {
  name: string;
  current: boolean;
}

const json = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

const record = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** `doctl auth list -o json`, in its order (`default` is always there). */
export function parseContexts(text: string): Context[] {
  const list = json(text);
  if (!Array.isArray(list)) return [];
  return list.flatMap((item) => {
    const c = record(item);
    return c && typeof c.name === "string" && c.name ? [{ name: c.name, current: c.current === true }] : [];
  });
}

/** `doctl account get -o json`: who the context signs in as. */
export function parseAccount(text: string): { email: string | null; team: string | null } {
  const account = record(json(text));
  const team = record(account?.team);
  return {
    email: typeof account?.email === "string" && account.email ? account.email : null,
    team: typeof team?.name === "string" && team.name ? team.name : null,
  };
}

/** The first error of doctl's JSON answer. */
function jsonError(text: string): { detail: string; status: unknown } | null {
  const errors = record(json(text))?.errors;
  const first = Array.isArray(errors) ? record(errors[0]) : null;
  return first && typeof first.detail === "string" ? { detail: first.detail, status: first.status } : null;
}

/** A context's state from `doctl account get --context X -o json`. */
export function accountState(exit: DoctlExit): { state: DoctlState; email: string | null; team: string | null; detail?: string } {
  if (exit.code === 0) return { state: "active", ...parseAccount(exit.stdout) };
  const none = { email: null, team: null };
  const error = jsonError(exit.stdout);
  const said = error?.detail ?? exit.stderr;
  if (/access token is required/i.test(said)) return { state: "signed-out", ...none };
  if (error?.status === 401 || /Unable to authenticate you|session has expired|could not be renewed/i.test(said)) return { state: "expired", ...none };
  return { state: "unknown", ...none, detail: doctlError(`${exit.stdout}\n${exit.stderr}`, "doctl failed") };
}

/** The link `doctl auth login --no-browser` prints, null until its whole line is there. */
export function parseLoginUrl(stdout: string): string | null {
  return /(https?:\/\/\S+\/v1\/oauth\/authorize\?\S+)\s/.exec(stdout)?.[1] ?? null;
}

/**
 * The callback to call for the address the browser landed on after DigitalOcean's page, null unless it is
 * this very link's (its `state`) and carries a code or DigitalOcean's refusal. A wrong state would end the
 * login, so it never reaches doctl. The call goes to the link's own `redirect_uri`, whatever the paste names.
 */
export function callbackUrl(pasted: string, link: string): string | null {
  let wanted: string | null;
  let back: URL;
  try {
    const url = new URL(link);
    wanted = url.searchParams.get("state");
    back = new URL(url.searchParams.get("redirect_uri") ?? "");
  } catch {
    return null;
  }
  // doctl listens on this machine: a link naming any other host is not doctl's.
  if (!wanted || back.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(back.hostname)) return null;
  const text = pasted.trim();
  const query = text.includes("?") ? text.slice(text.indexOf("?") + 1) : text.includes("=") ? text : "";
  const got = new URLSearchParams(query.replace(/#.*$/, ""));
  if (got.get("state") !== wanted) return null;
  const code = got.get("code");
  const error = got.get("error");
  const out = new URLSearchParams();
  if (code) out.set("code", code);
  else if (error) {
    out.set("error", error);
    const description = got.get("error_description");
    if (description) out.set("error_description", description);
  } else return null;
  out.set("state", wanted);
  back.search = out.toString();
  back.hash = "";
  return back.toString();
}

/** Who doctl says signed in (it may not say). */
export function signedInAs(stdout: string): { email: string | null; team: string | null } {
  return { email: /Signed in as (\S+)/.exec(stdout)?.[1] ?? null, team: /^Team: (.+)$/m.exec(stdout)?.[1].trim() ?? null };
}

/** What doctl complained about, fit for one line of the page. */
export function doctlError(output: string, fallback = "doctl auth login failed"): string {
  if (/unknown command "login"/.test(output)) return "This doctl cannot sign in from a browser: update it (doctl auth login)";
  const line = /^Error: (.+)$/m.exec(output)?.[1];
  // With neither, its last line: the first ones of a login are its link.
  const last = output.trim().split("\n").pop() ?? "";
  const said = (line ?? jsonError(output.trim())?.detail ?? last).replace(/\s+/g, " ").trim().replace(/^Unable to authenticate with DigitalOcean: /, "");
  if (/^access_denied\b/.test(said)) return "The access was not approved on DigitalOcean";
  return said.slice(0, 300) || fallback;
}

/**
 * The real config with one account's credentials from a login's private copy (spec `2026-12-20-doctl-login-design.md`):
 * its token (`default`'s at the top, as doctl keeps it) and its `oauth-tokens` entry, nothing else. A login writes back
 * the whole file as it read it at its start, minutes earlier, which would undo what changed meanwhile: a token
 * another command renewed, an account another login added.
 */
export function mergeContext(real: string | null, privateCopy: string, account: string): string {
  // YAML 1.1 both ways, as doctl's Go parser reads it: a context named `y` or `no` stays a quoted string.
  const from = record(parse(privateCopy, { version: "1.1" }) as unknown);
  const token = account === "default" ? from?.["access-token"] : record(from?.["auth-contexts"])?.[account];
  if (typeof token !== "string" || token === "") throw new Error(`no token for "${account}" in the login's config`);
  const parsed = parseDocument(real ?? "", { version: "1.1" });
  if (parsed.errors.length > 0) throw parsed.errors[0];
  // An empty file (or none) has no map to add to.
  const doc = parsed.contents ? parsed : new Document({}, { version: "1.1" });
  // A section made by `setIn` would be a YAML 1.1 `!!omap`, which doctl does not take for a map.
  const section = (key: string) => {
    if (!doc.has(key)) doc.set(key, doc.createNode({}));
  };
  if (account === "default") doc.set("access-token", token);
  else {
    section("auth-contexts");
    doc.setIn(["auth-contexts", account], token);
  }
  const oauth = record(from?.["oauth-tokens"])?.[account];
  if (oauth !== undefined) {
    section("oauth-tokens");
    doc.setIn(["oauth-tokens", account], doc.createNode(oauth));
  }
  else if (doc.hasIn(["oauth-tokens", account])) doc.deleteIn(["oauth-tokens", account]);
  return doc.toString();
}

/** Where doctl keeps its config: `DIGITALOCEAN_CONFIG`, else Go's user config folder (`os.UserConfigDir`). */
export function doctlConfigPath(env: Record<string, string | undefined>, home: string, platform: string): string {
  if (env.DIGITALOCEAN_CONFIG) return env.DIGITALOCEAN_CONFIG;
  if (platform === "darwin") return join(home, "Library", "Application Support", "doctl", "config.yaml");
  const xdg = env.XDG_CONFIG_HOME;
  return join(xdg && isAbsolute(xdg) ? xdg : join(home, ".config"), "doctl", "config.yaml");
}
