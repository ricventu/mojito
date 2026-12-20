import { describe, expect, it } from "vitest";
import { doctlService, type DoctlChild, type DoctlSys } from "../../src/doctl/service";
import type { DoctlExit } from "../../src/doctl/parse";

const link = (state: string, port = 40001) =>
  `https://cloud.digitalocean.com/v1/oauth/authorize?client_id=c&redirect_uri=http%3A%2F%2F127.0.0.1%3A${port}%2Fcallback&response_type=code&state=${state}`;
const back = (state: string, port = 40001) => `http://127.0.0.1:${port}/callback?code=c0de&state=${state}`;
const CONTEXTS = '[{"name":"default","current":true},{"name":"work","current":false}]';
const enoent = Object.assign(new Error("spawn doctl ENOENT"), { code: "ENOENT" });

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
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
};

interface Opts {
  contexts?: string;
  /** Each `account get`; default: it reads the account at once. */
  onCheck?(child: FakeChild): void;
  /** Each `auth login`; default: it prints its link (state `S<n>`) at once. */
  onLogin?(child: FakeChild, n: number): void;
  onSwitch?(child: FakeChild): void;
  call?(url: string): Promise<number>;
}

function fake(opts: Opts = {}) {
  const children: FakeChild[] = [];
  const calls: string[] = [];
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
        child.stdout = opts.contexts ?? CONTEXTS;
        child.exit(0);
      }
      else if (verb === "account get") (opts.onCheck ?? ((c) => ((c.stdout = '{"email":"a@b.c","team":{"name":"T"}}'), c.exit(0))))(child);
      else if (verb === "auth login") {
        logins++;
        (opts.onLogin ?? ((c, n) => c.say(`\nVisit the link below to authorize doctl.\n\n  ${link(`S${n}`)}\n\nWaiting for authorization... `)))(child, logins);
      } else if (verb === "auth switch") (opts.onSwitch ?? ((c) => c.exit(0)))(child);
      return child;
    },
    async call(url) {
      calls.push(url);
      return opts.call ? opts.call(url) : 200;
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
  return { doctl: doctlService(sys), children, of, calls, pass };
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
    const { doctl, of, pass } = fake({ contexts: '[{"name":"default","current":true}]', onCheck: () => {} });
    const answer = doctl.list();
    await tick();
    await pass(8_000);
    expect(await answer).toMatchObject({ accounts: [{ state: "unknown", detail: "DigitalOcean did not answer within 8 s" }] });
    expect(of("account get")[0].killed).toBe(true);
  });

  it("says when doctl is missing", async () => {
    const missing = doctlService({
      spawn: () => {
        const c = new FakeChild([]);
        c.fail(enoent);
        return c;
      },
      call: async () => 200,
      randomId: () => "x",
      after: () => () => {},
    });
    expect(await missing.list()).toEqual({ available: false, reason: "doctl is not installed" });
  });
});

describe("start", () => {
  it("answers the link, and the same login to a second tap", async () => {
    const { doctl, of } = fake();
    const first = await doctl.start("work");
    expect(first).toEqual({ id: "0000000000000001", url: link("S1") });
    expect(of("auth login")[0].args).toEqual(["auth", "login", "--context=work", "--no-browser", "--timeout=10m"]);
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

  it("replaces the waiting login when asked", async () => {
    const { doctl, of } = fake();
    await doctl.start("work");
    expect(await doctl.start("work", { fresh: true })).toEqual({ id: "0000000000000002", url: link("S2") });
    expect(of("auth login")[0].killed).toBe(true);
  });

  it("says why there is no link", async () => {
    const quiet = fake({ onLogin: () => {} });
    const waiting = quiet.doctl.start("work").catch((err: unknown) => err);
    await tick();
    await quiet.pass(15_000);
    expect(await waiting).toMatchObject({ status: 502, message: "doctl auth login gave no link within 15 s" });
    expect(quiet.of("auth login")[0].killed).toBe(true);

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

  it("calls the link's callback, then puts the previous context back", async () => {
    const { doctl, calls, of } = fake();
    const { id } = await doctl.start("work");
    const login = of("auth login")[0];
    const done = doctl.finish(id, ` ${back("S1")}\n`);
    await tick();
    expect(calls).toEqual([back("S1")]);
    login.say("✓\n\nSigned in as a@b.c\nSaved to the work context.\n");
    login.exit(0);
    expect(await done).toEqual({ ok: true, email: "a@b.c", team: null });
    expect(of("auth switch").map((c) => c.args)).toEqual([["auth", "switch", "--context=default"]]);
    expect(doctl.status(id)).toEqual({ state: "signed-in", result: { ok: true, email: "a@b.c", team: null } });
    // The same address again: the answer it may have missed.
    expect(await doctl.finish(id, back("S1"))).toEqual({ ok: true, email: "a@b.c", team: null });
  });

  it("switches nothing when the account was already the current one", async () => {
    const { doctl, of } = fake();
    const { id } = await doctl.start("default");
    const done = doctl.finish(id, back("S1"));
    await tick();
    of("auth login")[0].exit(0);
    await done;
    expect(of("auth switch")).toHaveLength(0);
  });

  it("warns when the previous context could not be put back", async () => {
    const { doctl, of } = fake({ onSwitch: (c) => c.exit(1, "Error: context does not exist\n→ run doctl auth list\n") });
    const { id } = await doctl.start("work");
    const done = doctl.finish(id, back("S1"));
    await tick();
    of("auth login")[0].exit(0);
    expect(await done).toEqual({
      ok: true,
      email: null,
      team: null,
      warning: 'Signed in, but doctl now uses "work" by default instead of "default": context does not exist. On that machine run: doctl auth switch --context default',
    });
  });

  it("answers doctl's failure, and again to the same address", async () => {
    const { doctl, of } = fake();
    const { id } = await doctl.start("work");
    const done = doctl.finish(id, back("S1"));
    await tick();
    of("auth login")[0].exit(1, "Error: Unable to authenticate with DigitalOcean: exchanging the authorization code: invalid_request\n");
    await expect(done).rejects.toMatchObject({ status: 502, message: "exchanging the authorization code: invalid_request" });
    await expect(doctl.finish(id, back("S1"))).rejects.toMatchObject({ status: 502 });
    expect(doctl.status(id)).toEqual({ state: "failed", error: "exchanging the authorization code: invalid_request" });
  });

  it("refuses a second address while the first is under way", async () => {
    const { doctl } = fake();
    const { id } = await doctl.start("work");
    void doctl.finish(id, back("S1")).catch(() => {});
    await tick();
    await expect(doctl.finish(id, "code=other&state=S1")).rejects.toMatchObject({ status: 409 });
  });

  it("gives up after 25 s", async () => {
    const { doctl, pass } = fake();
    const { id } = await doctl.start("work");
    const done = doctl.finish(id, back("S1")).catch((err: unknown) => err);
    await tick();
    await pass(25_000);
    expect(await done).toMatchObject({ status: 504, message: "DigitalOcean did not answer within 25 s" });
  });

  it("says so when the callback cannot be reached", async () => {
    const { doctl } = fake({ call: async () => Promise.reject(new Error("connect ECONNREFUSED")) });
    const { id } = await doctl.start("work");
    await expect(doctl.finish(id, back("S1"))).rejects.toMatchObject({ status: 502, message: "doctl did not take the address: connect ECONNREFUSED" });
  });

  it("knows no login it never started", async () => {
    const { doctl } = fake();
    await expect(doctl.finish("0000000000000009", back("S1"))).rejects.toMatchObject({ status: 404 });
    expect(() => doctl.status("0000000000000009")).toThrow("This login is over, start again");
  });
});

describe("a login that finishes by itself", () => {
  it("is signed in without an address, and puts the previous context back", async () => {
    const { doctl, of } = fake();
    const { id } = await doctl.start("work");
    of("auth login")[0].say("Signed in as a@b.c\nTeam: Acme\n");
    of("auth login")[0].exit(0);
    await tick();
    expect(doctl.status(id)).toEqual({ state: "signed-in", result: { ok: true, email: "a@b.c", team: "Acme" } });
    expect(of("auth switch")).toHaveLength(1);
    expect(await doctl.finish(id, "anything")).toMatchObject({ ok: true });
  });
});

describe("waiting", () => {
  it("ends a login nobody finishes after 10 minutes, and forgets it 10 minutes later", async () => {
    const { doctl, of, pass } = fake();
    const { id } = await doctl.start("work");
    await pass(10 * 60_000);
    expect(of("auth login")[0].killed).toBe(true);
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

  it("puts back the context each login found at its start", async () => {
    const { doctl, of } = fake();
    const a = await doctl.start("work");
    const b = await doctl.start("default");
    const [la, lb] = of("auth login");
    la.exit(0);
    lb.exit(0);
    await tick();
    expect(doctl.status(a.id)).toMatchObject({ state: "signed-in" });
    expect(doctl.status(b.id)).toMatchObject({ state: "signed-in" });
    // `default` was current at both starts: only work's sign-in moved it.
    expect(of("auth switch").map((c) => c.args)).toEqual([["auth", "switch", "--context=default"]]);
  });
});
