/** A profile of the AWS config file that uses `aws login`. */
export interface LoginProfile {
  name: string;
  account: string | null;
  identity: string | null;
  region: string | null;
}

/** The sections of one of the CLI's files that `nameOf` takes for a profile, with their keys, in file order. */
function parseSections(text: string, nameOf: (header: string) => string | null): Map<string, Map<string, string>> {
  const sections = new Map<string, Map<string, string>>();
  let keys: Map<string, string> | null = null;
  for (const line of text.split(/\r?\n/)) {
    const header = /^\s*\[([^\]]*)\]/.exec(line);
    if (header) {
      const name = nameOf(header[1].trim());
      keys = name === null ? null : (sections.get(name) ?? new Map<string, string>());
      if (name !== null && keys) sections.set(name, keys);
      continue;
    }
    // A key starts its line: an indented one belongs to the nested setting above it.
    const pair = /^([\w-]+)\s*=\s*(.*)$/.exec(line);
    if (pair && keys) keys.set(pair[1], pair[2].replace(/\s+[#;].*$/, "").trim());
  }
  return sections;
}

/** The profiles with a `login_session`, in file order: SSO, key and role profiles have another way in. */
export function parseLoginProfiles(config: string): LoginProfile[] {
  return [...parseSections(config, profileName)].flatMap(([name, k]) => {
    const session = k.get("login_session");
    return session ? [{ name, ...whose(session), region: k.get("region") || null }] : [];
  });
}

/** Every profile's name, of any kind: in the credentials file a section is named by the profile alone. */
export function profileNames(config: string, credentials: string): Set<string> {
  return new Set([...parseSections(config, profileName).keys(), ...parseSections(credentials, (header) => header).keys()]);
}

/** `[default]`, `[profile x]`, `[profile "x y"]`; null for any other section (`[sso-session x]`). */
function profileName(header: string): string | null {
  if (header === "default") return header;
  const named = /^profile\s+(.+)$/.exec(header);
  return named ? named[1].replace(/^(["'])(.*)\1$/, "$2") : null;
}

/** `arn:aws:iam::<account>:root`, `…:user/<name>`, `…:assumed-role/<role>/<session>`. */
function whose(arn: string): { account: string | null; identity: string | null } {
  const match = /^arn:[^:]*:[^:]*:[^:]*:(\d+):(.+)$/.exec(arn);
  return match ? { account: match[1], identity: match[2].replace(/^(user|assumed-role)\//, "") } : { account: null, identity: null };
}

/** The link `aws login --remote` prints, null until its whole line is there. */
export function parseLoginUrl(stdout: string): string | null {
  return /(https:\/\/\S+\/v1\/authorize\?\S+)\s/.exec(stdout)?.[1] ?? null;
}

/**
 * The code AWS's page shows, base64 of `state=…&code=…`: without the whitespace a copy may bring, its
 * padding restored. Null for anything that is not the code of this very link. The CLI ends the login on
 * the first bad one, so it is told apart here, while the human can still paste again.
 */
export function cleanCode(raw: string, url: string): string | null {
  const bare = raw.replace(/\s+/g, "").replace(/=+$/, "");
  if (!/^[A-Za-z0-9+/]+$/.test(bare) || bare.length % 4 === 1) return null;
  const fields = new URLSearchParams(Buffer.from(bare, "base64").toString("utf8"));
  if (!fields.get("code") || fields.get("state") !== new URL(url).searchParams.get("state")) return null;
  return bare.padEnd(Math.ceil(bare.length / 4) * 4, "=");
}

/** What the CLI complained about, fit for one line of the page. */
export function cliError(stderr: string, fallback = "aws login failed"): string {
  const said = stderr.replace(/\s+/g, " ").trim().replace(/^aws: \[ERROR\]: /, "");
  return said.slice(0, 300) || fallback;
}

/** The CLI asks this before it changes the account of a profile, with nothing saved yet. */
export function otherAccount(stdout: string): { expected: string; got: string } | null {
  const match = /already configured to use session (\S+)\. Do you want to overwrite it to use (\S+) instead\?/.exec(stdout);
  return match ? { expected: match[1], got: match[2] } : null;
}
