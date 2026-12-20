import type { DoctlState } from "@mojito/shared";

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
  if (!wanted || !/^https?:$/.test(back.protocol)) return null;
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
  const said = (line ?? jsonError(output.trim())?.detail ?? output).replace(/\s+/g, " ").trim().replace(/^Unable to authenticate with DigitalOcean: /, "");
  if (/^access_denied\b/.test(said)) return "The access was not approved on DigitalOcean";
  return said.slice(0, 300) || fallback;
}
