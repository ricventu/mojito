import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { accountState, callbackUrl, doctlConfigPath, doctlError, mergeContext, parseAccount, parseContexts, parseLoginUrl, signedInAs } from "../../src/doctl/parse";

const LINK =
  "https://cloud.digitalocean.com/v1/oauth/authorize?client_id=abc&code_challenge=x&code_challenge_method=S256&redirect_uri=http%3A%2F%2F127.0.0.1%3A33141%2Fcallback&response_type=code&state=_SomPsg-oii";
const PRINTED = `
Visit the link below to authorize doctl.

The link below expires after 10 minutes.

  ${LINK}

Waiting for authorization... `;

describe("parseContexts", () => {
  it("reads doctl's list", () => {
    expect(parseContexts('[{"name":"default","current":false},{"name":"work","current":true}]')).toEqual([
      { name: "default", current: false },
      { name: "work", current: true },
    ]);
  });

  it("drops what is not a context, and survives garbage", () => {
    expect(parseContexts('[{"name":"a"},{"current":true},7,{"name":"b","current":true}]')).toEqual([
      { name: "a", current: false },
      { name: "b", current: true },
    ]);
    expect(parseContexts("nope")).toEqual([]);
    expect(parseContexts('{"name":"a"}')).toEqual([]);
  });
});

describe("parseAccount", () => {
  it("reads the email and the team", () => {
    expect(parseAccount('{"email":"a@b.c","status":"active","team":{"name":"Team X","uuid":"t"}}')).toEqual({ email: "a@b.c", team: "Team X" });
    expect(parseAccount('{"email":"a@b.c"}')).toEqual({ email: "a@b.c", team: null });
    expect(parseAccount("{")).toEqual({ email: null, team: null });
  });
});

describe("accountState", () => {
  const err = (detail: string, status?: number) => JSON.stringify({ errors: [{ detail, ...(status ? { status } : {}) }] });

  it("is active once doctl reads the account", () => {
    expect(accountState({ code: 0, stdout: '{"email":"a@b.c","team":{"name":"T"}}', stderr: "" })).toEqual({ state: "active", email: "a@b.c", team: "T" });
  });

  it("tells a missing token from a refused one", () => {
    const none = err("Unable to initialize DigitalOcean API client: access token is required. (hint: run 'doctl auth init')");
    expect(accountState({ code: 1, stdout: none, stderr: "" })).toEqual({ state: "signed-out", email: null, team: null });
    const refused = err('GET https://api.digitalocean.com/v2/account: 401 (request "r") Unable to authenticate you', 401);
    expect(accountState({ code: 1, stdout: refused, stderr: "" })).toEqual({ state: "expired", email: null, team: null });
    const gone = err("Your DigitalOcean session has expired and could not be renewed. Run doctl auth login again.");
    expect(accountState({ code: 1, stdout: gone, stderr: "" })).toMatchObject({ state: "expired" });
  });

  it("calls anything else unknown, in doctl's words", () => {
    const offline = err("Get https://api.digitalocean.com/v2/account: dial tcp: lookup api.digitalocean.com: no such host");
    expect(accountState({ code: 1, stdout: offline, stderr: "" })).toEqual({
      state: "unknown",
      email: null,
      team: null,
      detail: "Get https://api.digitalocean.com/v2/account: dial tcp: lookup api.digitalocean.com: no such host",
    });
    expect(accountState({ code: 2, stdout: "", stderr: "Error: boom\n" })).toMatchObject({ state: "unknown", detail: "boom" });
  });
});

describe("parseLoginUrl", () => {
  it("finds the link once its line is whole", () => {
    expect(parseLoginUrl(PRINTED)).toBe(LINK);
    expect(parseLoginUrl(PRINTED.slice(0, PRINTED.indexOf("state=") + 8))).toBeNull();
    expect(parseLoginUrl("nothing")).toBeNull();
  });
});

describe("callbackUrl", () => {
  const back = "http://127.0.0.1:33141/callback";

  it("rebuilds the callback on the link's own address", () => {
    expect(callbackUrl(`${back}?code=c0de&state=_SomPsg-oii`, LINK)).toBe(`${back}?code=c0de&state=_SomPsg-oii`);
    // Whatever host the paste names, the call goes to the link's.
    expect(callbackUrl("http://evil.example:80/x?code=c0de&state=_SomPsg-oii", LINK)).toBe(`${back}?code=c0de&state=_SomPsg-oii`);
  });

  it("takes the address as a phone copies it, or its query alone", () => {
    expect(callbackUrl(`  127.0.0.1:33141/callback?code=c0de&state=_SomPsg-oii\n`, LINK)).toBe(`${back}?code=c0de&state=_SomPsg-oii`);
    expect(callbackUrl("code=c0de&state=_SomPsg-oii", LINK)).toBe(`${back}?code=c0de&state=_SomPsg-oii`);
    expect(callbackUrl("?state=_SomPsg-oii&code=c0de#", LINK)).toBe(`${back}?code=c0de&state=_SomPsg-oii`);
  });

  it("passes DigitalOcean's refusal on", () => {
    expect(callbackUrl(`${back}?error=access_denied&error_description=denied&state=_SomPsg-oii`, LINK)).toBe(
      `${back}?error=access_denied&error_description=denied&state=_SomPsg-oii`,
    );
  });

  it("calls nothing but this machine, whatever the link says", () => {
    const away = LINK.replace("127.0.0.1", "evil.example");
    expect(callbackUrl("code=c0de&state=_SomPsg-oii", away)).toBeNull();
    expect(callbackUrl("code=c0de&state=_SomPsg-oii", LINK.replace("127.0.0.1", "localhost"))).toBe("http://localhost:33141/callback?code=c0de&state=_SomPsg-oii");
  });

  it("refuses another login's address, or one with nothing in it", () => {
    expect(callbackUrl(`${back}?code=c0de&state=other`, LINK)).toBeNull();
    expect(callbackUrl(`${back}?code=c0de`, LINK)).toBeNull();
    expect(callbackUrl(`${back}?state=_SomPsg-oii`, LINK)).toBeNull();
    expect(callbackUrl("https://cloud.digitalocean.com/", LINK)).toBeNull();
    expect(callbackUrl("", LINK)).toBeNull();
  });
});

describe("signedInAs", () => {
  it("reads who signed in", () => {
    expect(signedInAs("Waiting for authorization... ✓\n\nSigned in as a@b.c\nTeam: Acme Co\nSaved to the work context.")).toEqual({ email: "a@b.c", team: "Acme Co" });
    expect(signedInAs("Signed in as a@b.c\nSaved to the work context.")).toEqual({ email: "a@b.c", team: null });
    expect(signedInAs("✓")).toEqual({ email: null, team: null });
  });
});

describe("doctlError", () => {
  it("keeps doctl's reason and drops its hints", () => {
    const failed =
      "Waiting for authorization... ✗\n\nError: Unable to authenticate with DigitalOcean: exchanging the authorization code: invalid_request: The provided authorization grant is invalid.\n→ run doctl auth login --help\n";
    expect(doctlError(failed)).toBe("exchanging the authorization code: invalid_request: The provided authorization grant is invalid.");
  });

  it("says a refusal and an old doctl in plain words", () => {
    expect(doctlError("Error: Unable to authenticate with DigitalOcean: access_denied\n")).toBe("The access was not approved on DigitalOcean");
    expect(doctlError('Error: unknown command "login" for "doctl auth"\nDisplay commands …')).toBe(
      "This doctl cannot sign in from a browser: update it (doctl auth login)",
    );
  });

  it("falls back when doctl says nothing", () => {
    expect(doctlError("")).toBe("doctl auth login failed");
    expect(doctlError("", "doctl failed")).toBe("doctl failed");
  });
});

const OAUTH = { "client-id": "c", "expires-at": "2026-12-20T21:28:13Z", issuer: "https://cloud.digitalocean.com", "refresh-token": "ref-new", scope: "read write" };
/** What a login writes to its private copy: the whole config as it read it, plus its own context. */
const PRIVATE = [
  "access-token: stale-default",
  "auth-contexts:",
  "  other: stale-other",
  "  work: acc-new",
  "config: /tmp/mojito-doctl-x/config.yaml",
  "context: work",
  "oauth-tokens:",
  "  work:",
  ...Object.entries(OAUTH).map(([k, v]) => `    ${k}: ${JSON.stringify(v)}`),
].join("\n");

describe("mergeContext", () => {
  it("copies the account's credentials alone, leaving the rest as the real file has it now", () => {
    const real = "access-token: fresh-default\napi-url: https://api.example\nauth-contexts:\n  other: fresh-other\n  work: acc-old\ncontext: default\noauth-tokens:\n  other:\n    refresh-token: ref-other\n  work:\n    refresh-token: ref-old\n";
    expect(parse(mergeContext(real, PRIVATE, "work"))).toEqual({
      "access-token": "fresh-default",
      "api-url": "https://api.example",
      "auth-contexts": { other: "fresh-other", work: "acc-new" },
      context: "default",
      "oauth-tokens": { other: { "refresh-token": "ref-other" }, work: OAUTH },
    });
  });

  it("adds a new account to a file that has no contexts yet, or no file", () => {
    expect(parse(mergeContext("access-token: hand-made\n", PRIVATE, "work"))).toEqual({
      "access-token": "hand-made",
      "auth-contexts": { work: "acc-new" },
      "oauth-tokens": { work: OAUTH },
    });
    expect(parse(mergeContext(null, PRIVATE, "work"))).toEqual({ "auth-contexts": { work: "acc-new" }, "oauth-tokens": { work: OAUTH } });
    expect(mergeContext(null, PRIVATE, "work")).not.toContain("!!");
  });

  it("keeps default's token at the top, where doctl reads it", () => {
    const priv = "access-token: acc-default\ncontext: default\noauth-tokens:\n  default:\n    refresh-token: ref-d\n";
    expect(parse(mergeContext("access-token: hand-made\nauth-contexts:\n  work: w\n", priv, "default"))).toEqual({
      "access-token": "acc-default",
      "auth-contexts": { work: "w" },
      "oauth-tokens": { default: { "refresh-token": "ref-d" } },
    });
  });

  it("drops a renewal the account no longer has", () => {
    const priv = "auth-contexts:\n  work: plain-token\n";
    expect(parse(mergeContext("auth-contexts:\n  work: old\noauth-tokens:\n  work:\n    refresh-token: r\n", priv, "work"))).toEqual({
      "auth-contexts": { work: "plain-token" },
      "oauth-tokens": {},
    });
  });

  it("keeps a name YAML would read as something else", () => {
    const priv = 'auth-contexts:\n  "y": acc-y\n';
    const merged = mergeContext("context: default\nno-header: false\n", priv, "y");
    expect(parse(merged, { version: "1.1" })).toEqual({ context: "default", "no-header": false, "auth-contexts": { y: "acc-y" } });
    // doctl reads YAML 1.1, where a bare y is true.
    expect(merged).toContain('"y": acc-y');
  });

  it("refuses a private copy without the account's token", () => {
    expect(() => mergeContext("context: default\n", "context: work\n", "work")).toThrow('no token for "work"');
    expect(() => mergeContext("context: default\n", "{", "work")).toThrow();
  });
});

describe("doctlConfigPath", () => {
  it("is doctl's own choice", () => {
    expect(doctlConfigPath({}, "/home/me", "linux")).toBe("/home/me/.config/doctl/config.yaml");
    expect(doctlConfigPath({ XDG_CONFIG_HOME: "/x" }, "/home/me", "linux")).toBe("/x/doctl/config.yaml");
    expect(doctlConfigPath({ XDG_CONFIG_HOME: "relative" }, "/home/me", "linux")).toBe("/home/me/.config/doctl/config.yaml");
    expect(doctlConfigPath({}, "/Users/me", "darwin")).toBe("/Users/me/Library/Application Support/doctl/config.yaml");
    expect(doctlConfigPath({ DIGITALOCEAN_CONFIG: "/etc/do.yaml", XDG_CONFIG_HOME: "/x" }, "/home/me", "linux")).toBe("/etc/do.yaml");
  });
});
