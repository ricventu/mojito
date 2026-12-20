import { parse } from "yaml";
import { describe, expect, it } from "vitest";
import { doctlService, type DoctlChild, type DoctlSys } from "../../src/doctl/service";
import type { DoctlExit } from "../../src/doctl/parse";

const link = (state: string, port = 40001) =>
  `https://cloud.digitalocean.com/v1/oauth/authorize?client_id=c&redirect_uri=http%3A%2F%2F127.0.0.1%3A${port}%2Fcallback&response_type=code&state=${state}`;
const back = (state: string, port = 40001) => `http://127.0.0.1:${port}/callback?code=c0de&state=${state}`;
const REAL = "access-token: tok-default\nauth-contexts:\n  work: tok-work\ncontext: default\n";
const enoent = Object.assign(new Error("spawn doctl ENOENT"), { code: "ENOENT" });
/** What a login for `account` leaves in its private copy: the config it read, plus its own credentials. */
const signedIn = (account: string, token = `acc-${account}`) => `auth-contexts:\n  ${account}: ${token}\noauth-tokens:\n  ${account}:\n    refresh-token: ref-${account}\ncontext: ${account}\n`;

class FakeChild implements DoctlChild {
  stdout = "";
  killed = false;
  private listen: (() => void)[] = [];
  private settle!: { resolve(v: DoctlExit): void; reject(e: Error): void };
  exited = new Promise<DoctlExit>((resolve, reject) => (this.settle = { resolve, reject }));
  constructor(readonly args: string[]) {}
  onOutput(cb: (stdout: string) => void) {
    this.listen.push(() => cb(this.stdout));
    if (this.stdout) cb(this.stdout);
  }
  say(text: string) {
    this.stdout += text;
    for (const cb of this.listen) cb();
  }
  exit(code: number | null, stderr = "") {
    this.settle.resolve({ code, stdout: this.stdout, stderr });
  }
  fail(err: Error) {
    this.settle.reject(err);
  }
  kill() {
    this.killed = true;
    this.exit(null);
  }
}

const tick = async () => {
  for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0));
};

interface Opts {
  real?: string | null;
  /** Each `account get`; default: it reads the account at once. */
  onCheck?(child: FakeChild): void;
  /** Each `auth login`; default: it prints its link (state `S<n>`) at once. */
  onLogin?(child: FakeChild, n: number): void;
  call?(url: string): Promise<number>;
  writeConfig?(text: string): Promise<void>;
  /** The write lands where doctl does not read. */
  lostWrite?: boolean;
}

interface Private {
  path: string;
  copied: string | null;
  text: string | null;
  removed: boolean;
}

/** The contexts doctl would list from a config. */
function listed(real: string | null) {
  const cfg = (parse(real ?? "") ?? {}) as Record<string, Record<string, unknown> | string | undefined>;
  const names = ["default", ...Object.keys((cfg["auth-contexts"] as Record<string, unknown> | undefined) ?? {}).filter((n) => n !== "default")];
  return JSON.stringify(names.map((name) => ({ name, current: (cfg.context ?? "default") === name })));
}

function fake(opts: Opts = {}) {
  const children: FakeChild[] = [];
  const calls: string[] = [];
  const privates: Private[] = [];
  const state = { real: opts.real === undefined ? REAL : opts.real };
  let timers: { at: number; cb: () => void }[] = [];
  let now = 0;
  let ids = 0;
  let logins = 0;
  const sys: DoctlSys = {
    spawn(args) {
      const child = new FakeChild(args);
      children.push(child);
      const verb = args.slice(0, 2).join(" ");
      if (verb === "auth list") {
        child.stdout = listed(state.real);
        child.exit(0);
      } else if (verb === "account get") (opts.onCheck ?? ((c) => ((c.stdout = '{"email":"a@b.c","team":{"name":"T"}}'), c.exit(0))))(child);
      else if (verb === "auth login") {
        logins++;
        (opts.onLogin ?? ((c, n) => c.say(`\nVisit the link below to authorize doctl.\n\n  ${link(`S${n}`)}\n\nWaiting for authorization... `)))(child, logins);
      }
      return child;
    },
    async call(url) {
      calls.push(url);
      return opts.call ? opts.call(url) : 200;
    },
    readConfig: async () => state.real,
    writeConfig: async (text) => {
      if (opts.writeConfig) await opts.writeConfig(text);
      if (!opts.lostWrite) state.real = text;
    },
    async privateConfig(copied) {
      const mine: Private = { path: `/private/${privates.length + 1}/config.yaml`, copied, text: copied, removed: false };
      privates.push(mine);
      return { path: mine.path, read: async () => mine.text, remove: async () => void (mine.removed = true) };
    },
    randomId: () => String(++ids).padStart(16, "0"),
    after(ms, cb) {
      const timer = { at: now + ms, cb };
      timers.push(timer);
      return () => void (timers = timers.filter((t) => t !== timer));
    },
  };
  const pass = async (ms: number) => {
    now += ms;
    const due = timers.filter((t) => t.at <= now);
    timers = timers.filter((t) => t.at > now);
    for (const t of due) t.cb();
    await tick();
  };
  const of = (verb: string) => children.filter((c) => c.args.slice(0, 2).join(" ") === verb);
  /** Has login `n` (1-based) sign in as doctl would: its private copy gets the account, then it exits. */
  const succeed = (n: number, account: string, stdout = "") => {
    privates[n - 1].text = signedIn(account);
    const child = of("auth login")[n - 1];
    child.say(stdout);
    child.exit(0);
  };
  return { doctl: doctlService(sys), children, of, calls, pass, privates, state, succeed };
}

describe("list", () => {
  it("reads every context's account, one at a time", async () => {
    const pending: FakeChild[] = [];
    const { doctl, of } = fake({ onCheck: (c) => void pending.push(c) });
    const answer = doctl.list();
    await tick();
    expect(pending).toHaveLength(1);
    expect(pending[0].args).toEqual(["account", "get", "--context=default", "-o", "json", "--http-retry-max=1"]);
    pending[0].stdout = '{"email":"a@b.c","team":{"name":"Acme"}}';
    pending[0].exit(0);
    await tick();
    expect(pending).toHaveLength(2);
    pending[1].stdout = JSON.stringify({ errors: [{ detail: "Unable to authenticate you", status: 401 }] });
    pending[1].exit(1);
    expect(await answer).toEqual({
      available: true,
      accounts: [
        { name: "default", current: true, email: "a@b.c", team: "Acme", state: "active" },
        { name: "work", current: false, email: null, team: null, state: "expired" },
      ],
    });
    expect(of("auth list")[0].args).toEqual(["auth", "list", "-o", "json"]);
  });

  it("gives up on a check after 8 s", async () => {
    const { doctl, of, pass } = fake({ real: "access-token: t\n", onCheck: () => {} });
    const answer = doctl.list();
    await tick();
    await pass(8_000);
    expect(await answer).toMatchObject({ accounts: [{ state: "unknown", detail: "DigitalOcean did not answer within 8 s" }] });
    expect(of("account get")[0].killed).toBe(true);
  });

  it("checks no more once 20 s are gone, so a peer answers within the relay's 30 s", async () => {
    const real = "auth-contexts:\n  a: t\n  b: t\n  c: t\n  d: t\n";
    const { doctl, of, pass } = fake({ real, onCheck: () => {} });
    const answer = doctl.list();
    await tick();
    for (let i = 0; i < 4; i++) await pass(8_000);
    const result = await answer;
    expect(of("account get")).toHaveLength(3);
    expect(result.available && result.accounts.slice(3).map((a) => [a.name, a.state, a.detail])).toEqual([
      ["c", "unknown", "Not checked: DigitalOcean is answering slowly"],
      ["d", "unknown", "Not checked: DigitalOcean is answering slowly"],
    ]);
  });

  it("says when doctl is missing", async () => {
    const missing = doctlService({
      spawn: () => {
        const c = new FakeChild([]);
        c.fail(enoent);
        return c;
      },
      call: async () => 200,
      readConfig: async () => null,
      writeConfig: async () => {},
      privateConfig: async () => ({ path: "/p", read: async () => null, remove: async () => {} }),
      randomId: () => "x",
      after: () => () => {},
    });
    expect(await missing.list()).toEqual({ available: false, reason: "doctl is not installed" });
  });
});

describe("start", () => {
  it("runs the login on a private copy of the config, and answers its link", async () => {
    const { doctl, of, privates } = fake();
    const first = await doctl.start("work");
    expect(first).toEqual({ id: "0000000000000001", url: link("S1") });
    expect(privates[0].copied).toBe(REAL);
    expect(of("auth login")[0].args).toEqual(["auth", "login", "--context=work", "--no-browser", "--timeout=60m", "--config=/private/1/config.yaml"]);
  });

  it("answers the same login to a second tap", async () => {
    const { doctl, of } = fake();
    const first = await doctl.start("work");
    expect(await doctl.start("work")).toEqual(first);
    expect(of("auth login")).toHaveLength(1);
  });

  it("refuses an account that is not there, and a new one that is", async () => {
    const { doctl, of } = fake();
    await expect(doctl.start("nope")).rejects.toMatchObject({ status: 404, message: 'There is no doctl account "nope"' });
    await expect(doctl.start("work", { isNew: true })).rejects.toMatchObject({ status: 409, message: 'There is already an account "work"' });
    expect(of("auth login")).toHaveLength(0);
    expect(await doctl.start("team", { isNew: true })).toMatchObject({ url: link("S1") });
  });

  it("replaces the waiting login when asked, and drops its private copy", async () => {
    const { doctl, of, privates } = fake();
    await doctl.start("work");
    expect(await doctl.start("work", { fresh: true })).toEqual({ id: "0000000000000002", url: link("S2") });
    expect(of("auth login")[0].killed).toBe(true);
    expect(privates[0].removed).toBe(true);
  });

  it("says why there is no link, and drops the private copy", async () => {
    const quiet = fake({ onLogin: () => {} });
    const waiting = quiet.doctl.start("work").catch((err: unknown) => err);
    await tick();
    await quiet.pass(15_000);
    expect(await waiting).toMatchObject({ status: 502, message: "doctl auth login gave no link within 15 s" });
    expect(quiet.of("auth login")[0].killed).toBe(true);
    expect(quiet.privates[0].removed).toBe(true);

    const old = fake({ onLogin: (c) => c.exit(255, 'Error: unknown command "login" for "doctl auth"\n') });
    await expect(old.doctl.start("work")).rejects.toMatchObject({ status: 502, message: "This doctl cannot sign in from a browser: update it (doctl auth login)" });
  });
});

describe("finish", () => {
  it("refuses an address that is not this link's, and the login keeps waiting", async () => {
    const { doctl, calls } = fake();
    const { id } = await doctl.start("work");
    await expect(doctl.finish(id, back("S9"))).rejects.toMatchObject({ status: 400 });
    expect(calls).toEqual([]);
    expect(doctl.status(id)).toEqual({ state: "waiting" });
  });

  it("calls the link's callback, then saves only that account into doctl's config", async () => {
    const { doctl, calls, privates, state, succeed } = fake();
    const { id } = await doctl.start("work");
    const done = doctl.finish(id, ` ${back("S1")}\n`);
    await tick();
    expect(calls).toEqual([back("S1")]);
    // Meanwhile another command renewed default's token: the login's copy still has the old one.
    state.real = REAL.replace("tok-default", "tok-renewed");
    succeed(1, "work", "✓\n\nSigned in as a@b.c\nSaved to the work context.\n");
    expect(await done).toEqual({ ok: true, email: "a@b.c", team: null });
    expect(parse(state.real ?? "")).toEqual({
      "access-token": "tok-renewed",
      "auth-contexts": { work: "acc-work" },
      context: "default",
      "oauth-tokens": { work: { "refresh-token": "ref-work" } },
    });
    expect(privates[0].removed).toBe(true);
    expect(doctl.status(id)).toEqual({ state: "signed-in", result: { ok: true, email: "a@b.c", team: null } });
    // The same address again: the answer it may have missed.
    expect(await doctl.finish(id, back("S1"))).toEqual({ ok: true, email: "a@b.c", team: null });
  });

  it("creates the config when the machine had none", async () => {
    const { doctl, state, succeed } = fake({ real: null });
    const { id } = await doctl.start("team", { isNew: true });
    const done = doctl.finish(id, back("S1"));
    await tick();
    succeed(1, "team");
    expect(await done).toMatchObject({ ok: true });
    expect(parse(state.real ?? "")).toMatchObject({ "auth-contexts": { team: "acc-team" } });
  });

  it("fails, saying so, when the config cannot be written", async () => {
    const { doctl, succeed, privates } = fake({ writeConfig: async () => Promise.reject(new Error("EACCES: permission denied")) });
    const { id } = await doctl.start("work");
    const done = doctl.finish(id, back("S1")).catch((err: unknown) => err);
    await tick();
    succeed(1, "work");
    expect(await done).toMatchObject({ status: 500, message: "Signed in, but doctl's config could not be saved: EACCES: permission denied" });
    expect(privates[0].removed).toBe(true);
  });

  it("fails when doctl does not list the account afterwards", async () => {
    const { doctl, succeed } = fake({ lostWrite: true });
    const { id } = await doctl.start("team", { isNew: true });
    const done = doctl.finish(id, back("S1")).catch((err: unknown) => err);
    await tick();
    succeed(1, "team");
    expect(await done).toMatchObject({ status: 502, message: 'Signed in, but doctl does not list "team" afterwards' });
  });

  it("answers doctl's failure, and again to the same address", async () => {
    const { doctl, of, state } = fake();
    const { id } = await doctl.start("work");
    const done = doctl.finish(id, back("S1"));
    await tick();
    of("auth login")[0].exit(1, "Error: Unable to authenticate with DigitalOcean: exchanging the authorization code: invalid_request\n");
    await expect(done).rejects.toMatchObject({ status: 502, message: "exchanging the authorization code: invalid_request" });
    await expect(doctl.finish(id, back("S1"))).rejects.toMatchObject({ status: 502 });
    expect(doctl.status(id)).toEqual({ state: "failed", error: "exchanging the authorization code: invalid_request" });
    expect(state.real).toBe(REAL);
  });

  it("refuses a second address while the first is under way", async () => {
    const { doctl } = fake();
    const { id } = await doctl.start("work");
    void doctl.finish(id, back("S1")).catch(() => {});
    await tick();
    await expect(doctl.finish(id, "code=other&state=S1")).rejects.toMatchObject({ status: 409 });
  });

  it("gives up after 20 s and ends the login, so a new link can be had", async () => {
    const { doctl, of, pass } = fake();
    const { id } = await doctl.start("work");
    const done = doctl.finish(id, back("S1")).catch((err: unknown) => err);
    await tick();
    await pass(20_000);
    expect(await done).toMatchObject({ status: 504, message: "DigitalOcean did not answer within 20 s" });
    expect(of("auth login")[0].killed).toBe(true);
    expect(await doctl.start("work")).toMatchObject({ url: link("S2") });
  });

  it("ends the login when its callback cannot be reached", async () => {
    const { doctl, of } = fake({ call: async () => Promise.reject(new Error("connect ECONNREFUSED")) });
    const { id } = await doctl.start("work");
    await expect(doctl.finish(id, back("S1"))).rejects.toMatchObject({ status: 502, message: "doctl did not take the address: connect ECONNREFUSED" });
    expect(of("auth login")[0].killed).toBe(true);
    await tick();
    expect(doctl.status(id)).toMatchObject({ state: "failed" });
    expect(await doctl.start("work", { fresh: true })).toMatchObject({ url: link("S2") });
  });

  it("knows no login it never started", async () => {
    const { doctl } = fake();
    await expect(doctl.finish("0000000000000009", back("S1"))).rejects.toMatchObject({ status: 404 });
    expect(() => doctl.status("0000000000000009")).toThrow("This login is over, start again");
  });
});

describe("a login that finishes by itself", () => {
  it("is signed in without an address, and saved", async () => {
    const { doctl, state, succeed } = fake();
    const { id } = await doctl.start("work");
    succeed(1, "work", "Signed in as a@b.c\nTeam: Acme\n");
    await tick();
    expect(doctl.status(id)).toEqual({ state: "signed-in", result: { ok: true, email: "a@b.c", team: "Acme" } });
    expect(parse(state.real ?? "")).toMatchObject({ "auth-contexts": { work: "acc-work" }, context: "default" });
    expect(await doctl.finish(id, "anything")).toMatchObject({ ok: true });
  });
});

describe("two logins at once", () => {
  it("keep each other's account", async () => {
    const { doctl, state, succeed } = fake();
    const a = await doctl.start("team", { isNew: true });
    const b = await doctl.start("work");
    succeed(1, "team");
    succeed(2, "work");
    await tick();
    expect(doctl.status(a.id)).toMatchObject({ state: "signed-in" });
    expect(doctl.status(b.id)).toMatchObject({ state: "signed-in" });
    expect(parse(state.real ?? "")).toMatchObject({ "auth-contexts": { team: "acc-team", work: "acc-work" }, context: "default" });
  });
});

describe("waiting", () => {
  it("ends a login nobody finishes after 10 minutes, and forgets it 10 minutes later", async () => {
    const { doctl, of, pass, privates } = fake();
    const { id } = await doctl.start("work");
    await pass(10 * 60_000);
    expect(of("auth login")[0].killed).toBe(true);
    expect(privates[0].removed).toBe(true);
    expect(doctl.status(id)).toEqual({ state: "failed", error: "This login is over, start again" });
    await pass(10 * 60_000);
    expect(() => doctl.status(id)).toThrow();
    expect(await doctl.start("work")).toMatchObject({ url: link("S2") });
  });

  it("gives a login handed out again its whole time again", async () => {
    const { doctl, of, pass } = fake();
    await doctl.start("work");
    await pass(9 * 60_000);
    await doctl.start("work");
    await pass(9 * 60_000);
    expect(of("auth login")[0].killed).toBe(false);
  });
});
