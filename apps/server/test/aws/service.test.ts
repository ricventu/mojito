import { describe, expect, it } from "vitest";
import { awsService, type AwsChild, type AwsSys } from "../../src/aws/service";

const CONFIG = [
  "[profile one]",
  "region = eu-central-1",
  "login_session = arn:aws:iam::111111111111:root",
  "[profile two]",
  "region = eu-central-1",
  "login_session = arn:aws:iam::222222222222:user/bob",
].join("\n");

const link = (state: string) => `https://eu-central-1.signin.aws.amazon.com/v1/authorize?state=${state}&scope=openid`;
const code = (state: string) => Buffer.from(`state=${state}&code=abc`).toString("base64");
const EXPIRED = "\naws: [ERROR]: Your session has expired. Please reauthenticate using 'aws login'.\n";
const enoent = Object.assign(new Error("spawn aws ENOENT"), { code: "ENOENT" });

/** One spawned `aws`, driven by the test. */
class FakeChild implements AwsChild {
  stdout = "";
  stderr = "";
  written: string[] = [];
  killed = false;
  private listen: (() => void)[] = [];
  private settle!: { resolve(v: { code: number | null; stdout: string; stderr: string }): void; reject(e: Error): void };
  exited = new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => (this.settle = { resolve, reject }));
  constructor(readonly args: string[]) {}
  onOutput(cb: (stdout: string) => void) {
    this.listen.push(() => cb(this.stdout));
    if (this.stdout) cb(this.stdout);
  }
  say(text: string) {
    this.stdout += text;
    for (const cb of this.listen) cb();
  }
  exit(c: number | null, stderr = "") {
    this.stderr += stderr;
    this.settle.resolve({ code: c, stdout: this.stdout, stderr: this.stderr });
  }
  fail(err: Error) {
    this.settle.reject(err);
  }
  end(input: string) {
    this.written.push(input);
  }
  kill() {
    this.killed = true;
    this.exit(null);
  }
}

const tick = () => new Promise((r) => setTimeout(r, 0));

function fake(opts: { config?: string | null; credentials?: string; hasRegionEnv?: boolean; onSpawn?(child: FakeChild): void } = {}) {
  const children: FakeChild[] = [];
  let timers: { at: number; cb: () => void }[] = [];
  let now = 0;
  let ids = 0;
  const sys: AwsSys = {
    readConfig: async () => (opts.config === undefined ? CONFIG : opts.config),
    readCredentials: async () => opts.credentials ?? null,
    spawn(args) {
      const child = new FakeChild(args);
      children.push(child);
      opts.onSpawn?.(child);
      return child;
    },
    randomId: () => String(++ids).padStart(16, "0"),
    after(ms, cb) {
      const timer = { at: now + ms, cb };
      timers.push(timer);
      return () => void (timers = timers.filter((t) => t !== timer));
    },
    hasRegionEnv: opts.hasRegionEnv ?? false,
  };
  const pass = async (ms: number) => {
    now += ms;
    const due = timers.filter((t) => t.at <= now);
    timers = timers.filter((t) => t.at > now);
    for (const t of due) t.cb();
    await tick();
  };
  return { aws: awsService(sys), children, pass, timers: () => timers.length };
}

/** A service whose every login prints its link at once, with the state `S<n>`. */
function ready(opts: Parameters<typeof fake>[0] = {}) {
  let n = 0;
  return fake({ ...opts, onSpawn: (child) => void (n++, child.say(`Please visit:\n\n${link(`S${n}`)}\n\nEnter the code: `)) });
}

describe("list", () => {
  it("is empty with no config file, and asks nothing", async () => {
    const { aws, children } = fake({ config: null });
    expect(await aws.list()).toEqual({ available: true, profiles: [] });
    expect(children).toHaveLength(0);
  });

  it("tells each profile's state apart", async () => {
    const { aws, children, timers } = fake({ onSpawn: (c) => (c.args.includes("--profile=one") ? c.exit(0) : c.exit(255, EXPIRED)) });
    expect(await aws.list()).toEqual({
      available: true,
      profiles: [
        { name: "one", account: "111111111111", identity: "root", region: "eu-central-1", state: "active" },
        { name: "two", account: "222222222222", identity: "bob", region: "eu-central-1", state: "expired" },
      ],
    });
    expect(children[0].args).toEqual(["sts", "get-caller-identity", "--profile=one", "--cli-connect-timeout=5", "--cli-read-timeout=5"]);
    expect(timers()).toBe(0);
  });

  it("does not call another failure an expired session", async () => {
    const { aws } = fake({ onSpawn: (c) => c.exit(255, "\naws: [ERROR]: Could not connect to the endpoint URL\n") });
    const answer = await aws.list();
    expect(answer.available && answer.profiles[0]).toMatchObject({ state: "unknown", detail: "Could not connect to the endpoint URL" });
  });

  it("gives up on a check after 10 s", async () => {
    const { aws, children, pass } = fake();
    const answer = aws.list();
    await tick();
    await pass(10_000);
    expect(await answer).toMatchObject({ profiles: [{ state: "unknown", detail: "AWS did not answer within 10 s" }, { state: "unknown" }] });
    expect(children.every((c) => c.killed)).toBe(true);
  });

  it("says when the CLI is missing", async () => {
    const { aws } = fake({ onSpawn: (c) => c.fail(enoent) });
    expect(await aws.list()).toEqual({ available: false, reason: "The AWS CLI is not installed" });
  });
});

describe("start", () => {
  it("answers the link", async () => {
    const { aws, children } = ready();
    expect(await aws.start("one")).toEqual({ id: "0000000000000001", url: link("S1") });
    expect(children[0].args).toEqual(["login", "--remote", "--profile=one"]);
  });

  it("runs nothing for a profile that is not listed", async () => {
    const { aws, children } = ready();
    await expect(aws.start("three")).rejects.toMatchObject({ status: 404, message: 'no AWS login profile "three"' });
    expect(children).toHaveLength(0);
  });

  it("answers the login already waiting: a double tap, a reloaded app", async () => {
    const { aws, children } = ready();
    const [a, b] = await Promise.all([aws.start("one"), aws.start("one")]);
    expect(b).toEqual(a);
    expect(await aws.start("one")).toEqual(a);
    expect(children).toHaveLength(1);
  });

  it("replaces the waiting login when a new link is asked for", async () => {
    const { aws, children } = ready();
    const old = await aws.start("one");
    const [a, b] = await Promise.all([aws.start("one", { fresh: true }), aws.start("one", { fresh: true })]);
    expect(a.url).toBe(link("S2"));
    expect(b).toEqual(a);
    expect(children.map((c) => c.killed)).toEqual([true, false]);
    await expect(aws.finish(old.id, code("S1"))).rejects.toMatchObject({ status: 404 });
  });

  it("opens one login for a new link with none waiting", async () => {
    const { aws, children } = ready();
    expect((await aws.start("one", { fresh: true })).url).toBe(link("S1"));
    expect(children).toHaveLength(1);
  });

  it("never hands back a login whose code is already in: it waits for it, then opens another", async () => {
    const { aws, children } = ready();
    const { id } = await aws.start("one");
    const done = aws.finish(id, code("S1"));
    const next = aws.start("one");
    await tick();
    expect(children).toHaveLength(1);
    children[0].exit(0);
    expect(await done).toEqual({ ok: true });
    expect((await next).url).toBe(link("S2"));
    expect(children[0].killed).toBe(false);
  });

  it("reports an exit before the link, and the next start tries again", async () => {
    const { aws, children } = fake({ onSpawn: (c) => c.exit(255, "\naws: [ERROR]: Profile 'one' is already configured with SSO credentials.\n") });
    await expect(aws.start("one")).rejects.toMatchObject({ status: 502, message: "Profile 'one' is already configured with SSO credentials." });
    await expect(aws.start("one")).rejects.toMatchObject({ status: 502 });
    expect(children).toHaveLength(2);
  });

  it("gives up on a link after 15 s", async () => {
    const { aws, children, pass } = fake();
    const started = aws.start("one").catch((e: unknown) => e);
    await tick();
    await pass(15_000);
    expect(await started).toMatchObject({ status: 502, message: "aws login gave no link within 15 s" });
    expect(children[0].killed).toBe(true);
  });

  it("says when the CLI is missing", async () => {
    const { aws } = fake({ onSpawn: (c) => c.fail(enoent) });
    await expect(aws.start("one")).rejects.toMatchObject({ status: 503, message: "The AWS CLI is not installed" });
  });

  it("gives a region to a profile without one, which the CLI would ask for", async () => {
    const config = "[profile -x]\nlogin_session = arn:aws:iam::111111111111:root";
    const bare = ready({ config });
    await bare.aws.start("-x");
    expect(bare.children[0].args).toEqual(["login", "--remote", "--profile=-x", "--region=us-east-1"]);
    const env = ready({ config, hasRegionEnv: true });
    await env.aws.start("-x");
    expect(env.children[0].args).toEqual(["login", "--remote", "--profile=-x"]);
  });
});

describe("finish", () => {
  it("hands the code over, and nothing after it", async () => {
    const { aws, children } = ready();
    const { id } = await aws.start("one");
    const done = aws.finish(id, ` ${code("S1")}\n`);
    expect(children[0].written).toEqual([`${code("S1")}\n`]);
    children[0].exit(0);
    expect(await done).toEqual({ ok: true });
  });

  it("answers the same code again with what became of it: the connection dropped before the answer", async () => {
    const { aws, children, pass, timers } = ready();
    const { id } = await aws.start("one");
    const first = aws.finish(id, code("S1"));
    const during = aws.finish(id, code("S1"));
    children[0].exit(0);
    expect(await Promise.all([first, during, aws.finish(id, code("S1"))])).toEqual([{ ok: true }, { ok: true }, { ok: true }]);
    expect(children[0].written).toHaveLength(1);
    await pass(10 * 60_000);
    await expect(aws.finish(id, code("S1"))).rejects.toMatchObject({ status: 404, message: "This login is over, start again" });
    expect(timers()).toBe(0);
  });

  it("repeats a refusal too", async () => {
    const { aws, children } = ready();
    const { id } = await aws.start("one");
    const done = aws.finish(id, code("S1")).catch((e: unknown) => e);
    children[0].exit(255, "\naws: [ERROR]: Nope\n");
    await done;
    await expect(aws.finish(id, code("S1"))).rejects.toMatchObject({ status: 502, message: "Nope" });
  });

  it("keeps the login waiting after a bad paste", async () => {
    const { aws, children } = ready();
    const { id, url } = await aws.start("one");
    await expect(aws.finish(id, url)).rejects.toMatchObject({ status: 400, message: "That is not the code AWS showed for this link" });
    expect(children[0].written).toEqual([]);
    const done = aws.finish(id, code("S1"));
    children[0].exit(0);
    expect(await done).toEqual({ ok: true });
  });

  it("refuses another account", async () => {
    const { aws, children } = ready();
    const { id } = await aws.start("one");
    const done = aws.finish(id, code("S1")).catch((e: unknown) => e);
    children[0].say("\nProfile one is already configured to use session arn:A. Do you want to overwrite it to use arn:B instead? (y/n): ");
    children[0].exit(255, "\naws: [ERROR]: EOF when reading a line\n");
    expect(await done).toMatchObject({ status: 409, message: "You signed in as arn:B, but this profile uses arn:A. Nothing was changed." });
  });

  it("passes the CLI's refusal on, and a new login can start", async () => {
    const { aws, children } = ready();
    const { id } = await aws.start("one");
    const done = aws.finish(id, code("S1")).catch((e: unknown) => e);
    children[0].exit(255, "\naws: [ERROR]: Unable to complete the login process due to an expired authorization code.\n");
    expect(await done).toMatchObject({ status: 502, message: "Unable to complete the login process due to an expired authorization code." });
    expect(await aws.start("one")).toEqual({ id: "0000000000000002", url: link("S2") });
  });

  it("gives up after 25 s", async () => {
    const { aws, children, pass } = ready();
    const { id } = await aws.start("one");
    const done = aws.finish(id, code("S1")).catch((e: unknown) => e);
    await pass(25_000);
    expect(await done).toMatchObject({ status: 504, message: "AWS did not answer within 25 s" });
    expect(children[0].killed).toBe(true);
  });

  it("takes one code at a time", async () => {
    const { aws, children } = ready();
    const { id } = await aws.start("one");
    const another = Buffer.from("state=S1&code=other").toString("base64");
    const first = aws.finish(id, code("S1"));
    await expect(aws.finish(id, another)).rejects.toMatchObject({ status: 409, message: "This login is already being completed" });
    children[0].exit(0);
    expect(await first).toEqual({ ok: true });
    await expect(aws.finish(id, another)).rejects.toMatchObject({ status: 404 });
  });

  it("keeps two profiles' logins apart", async () => {
    const { aws, children } = ready();
    const [one, two] = await Promise.all([aws.start("one"), aws.start("two")]);
    expect(one.id).not.toBe(two.id);
    const codeOf = (url: string) => code(new URL(url).searchParams.get("state")!);
    await expect(aws.finish(one.id, codeOf(two.url))).rejects.toMatchObject({ status: 400 });
    const done = [aws.finish(one.id, codeOf(one.url)), aws.finish(two.id, codeOf(two.url))];
    for (const c of children) c.exit(0);
    expect(await Promise.all(done)).toEqual([{ ok: true }, { ok: true }]);
    expect(children.map((c) => c.args[2]).sort()).toEqual(["--profile=one", "--profile=two"]);
  });
});

describe("a login nobody finishes", () => {
  it("ends 10 minutes after it was last asked for", async () => {
    const { aws, children, pass } = ready();
    const { id } = await aws.start("one");
    await pass(9 * 60_000);
    await aws.start("one");
    await pass(9 * 60_000);
    expect(children[0].killed).toBe(false);
    await pass(60_000);
    expect(children[0].killed).toBe(true);
    await expect(aws.finish(id, code("S1"))).rejects.toMatchObject({ status: 404 });
    expect((await aws.start("one")).id).not.toBe(id);
  });

  it("is forgotten when the CLI quits by itself", async () => {
    const { aws, children, timers } = ready();
    const { id } = await aws.start("one");
    children[0].exit(255);
    await tick();
    await expect(aws.finish(id, code("S1"))).rejects.toMatchObject({ status: 404 });
    expect(timers()).toBe(0);
  });
});

describe("a new profile", () => {
  const region = "eu-west-1";

  it("logs in under its name, with its region", async () => {
    const { aws, children } = ready();
    expect((await aws.start("three", { region })).url).toBe(link("S1"));
    expect(children[0].args).toEqual(["login", "--remote", "--profile=three", "--region=eu-west-1"]);
  });

  it("works with no config file yet", async () => {
    const { aws } = ready({ config: null });
    expect((await aws.start("default", { region })).url).toBe(link("S1"));
  });

  it("refuses a name already taken, of any kind, and runs nothing", async () => {
    const { aws, children } = ready({ config: `${CONFIG}\n[profile sso]\nsso_session = x`, credentials: "[keys]\naws_access_key_id = x" });
    for (const name of ["one", "sso", "keys"]) {
      await expect(aws.start(name, { region })).rejects.toMatchObject({ status: 409, message: `There is already a profile "${name}"` });
    }
    expect(children).toHaveLength(0);
  });

  it("leaves a login waiting for the profile that has the name", async () => {
    const { aws, children } = ready();
    const { id } = await aws.start("one");
    await expect(aws.start("one", { region })).rejects.toMatchObject({ status: 409 });
    expect(children[0].killed).toBe(false);
    const done = aws.finish(id, code("S1"));
    children[0].exit(0);
    expect(await done).toEqual({ ok: true });
  });

  it("answers the waiting login for the same region, a new one for another", async () => {
    const { aws, children } = ready();
    const first = await aws.start("three", { region });
    expect(await aws.start("three", { region })).toEqual(first);
    expect((await aws.start("three", { region: "eu-south-1" })).url).toBe(link("S2"));
    expect(children.map((c) => c.killed)).toEqual([true, false]);
    expect(children[1].args).toContain("--region=eu-south-1");
  });

  it("never answers a login that would save another region than the one asked for", async () => {
    const { aws, children } = ready();
    await aws.start("three", { region });
    const [b, c] = await Promise.allSettled([aws.start("three", { region: "eu-south-1" }), aws.start("three", { region: "eu-north-1" })]);
    expect(b).toMatchObject({ status: "fulfilled", value: { url: link("S2") } });
    expect(children[1].args).toContain("--region=eu-south-1");
    expect(c).toMatchObject({ status: "rejected", reason: { status: 409, message: 'Another login for "three" has just started, try again' } });
  });

  /** Signs in to "three"; the child that saves its region is the second. */
  async function signedIn() {
    const ctx = ready();
    const { id } = await ctx.aws.start("three", { region });
    const done = ctx.aws.finish(id, code("S1"));
    ctx.children[0].exit(0);
    await tick();
    return { ...ctx, id, done };
  }

  it("saves the region once signed in, as the CLI does not", async () => {
    const { children, done } = await signedIn();
    expect(children[1].args).toEqual(["configure", "set", "region", "eu-west-1", "--profile=three"]);
    children[1].exit(0);
    expect(await done).toEqual({ ok: true });
  });

  const WARNING = /^Signed in, but the region was not saved: .+ On that machine run: aws configure set region eu-west-1 --profile three$/;

  it("says when the region was not saved, the sign-in having worked, and says it again", async () => {
    const { aws, children, done, id } = await signedIn();
    children[1].exit(255, "\naws: [ERROR]: Permission denied\n");
    const answer = await done;
    expect(answer).toEqual({ ok: true, warning: expect.stringMatching(WARNING) });
    expect(answer.warning).toContain("Permission denied");
    expect(await aws.finish(id, code("S1"))).toEqual(answer);
    expect(children).toHaveLength(2);
  });

  it("gives the region 4 s: the peer relay waits 30 for the whole answer", async () => {
    const { children, done, pass } = await signedIn();
    await pass(4_000);
    expect(await done).toEqual({ ok: true, warning: expect.stringMatching(WARNING) });
    expect(children[1].killed).toBe(true);
  });

  it("saves nothing after a refused code, nor for a profile that was there", async () => {
    const { aws, children } = ready();
    const added = await aws.start("three", { region });
    const refused = aws.finish(added.id, code("S1")).catch((e: unknown) => e);
    children[0].exit(255, "\naws: [ERROR]: Nope\n");
    expect(await refused).toMatchObject({ status: 502, message: "Nope" });
    const known = await aws.start("one");
    const done = aws.finish(known.id, code("S2"));
    children[1].exit(0);
    expect(await done).toEqual({ ok: true });
    expect(children).toHaveLength(2);
  });
});
