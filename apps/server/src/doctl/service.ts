import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { platform, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { DoctlAccount, DoctlAnswer, DoctlLogin, DoctlLoginResult, DoctlLoginStatus } from "@mojito/shared";
import { spawnEnv } from "../env/childEnv";
import { accountState, callbackUrl, doctlConfigPath, doctlError, mergeContext, parseContexts, parseLoginUrl, signedInAs, type Context, type DoctlExit } from "./parse";

/** One `doctl` process. */
export interface DoctlChild {
  /** Called at each piece of output with all of stdout so far. */
  onOutput(cb: (stdout: string) => void): void;
  /** Rejects when it cannot run at all (`ENOENT`). */
  exited: Promise<DoctlExit>;
  kill(): void;
}

/** What the service needs from the machine: injected, so tests never run the real CLI. */
export interface DoctlSys {
  spawn(args: string[]): DoctlChild;
  /** GETs a login's callback on this machine; its HTTP status. */
  call(url: string): Promise<number>;
  /** doctl's own config file, null when there is none. */
  readConfig(): Promise<string | null>;
  /** Replaces it whole, in one step. */
  writeConfig(text: string): Promise<void>;
  /** A private copy of the config, for one login. */
  privateConfig(text: string | null): Promise<PrivateConfig>;
  randomId(): string;
  /** A timer; the answer cancels it. */
  after(ms: number, cb: () => void): () => void;
}

export interface PrivateConfig {
  path: string;
  read(): Promise<string | null>;
  remove(): Promise<void>;
}

export class DoctlError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface StartOptions {
  /** A new link in place of the one still waiting. */
  fresh?: boolean;
  /** The account is a new one, created by this sign-in. */
  isNew?: boolean;
}

export interface DoctlService {
  list(): Promise<DoctlAnswer>;
  start(account: string, opts?: StartOptions): Promise<DoctlLogin>;
  /** Throws a 404 for a login that is over and forgotten. */
  status(id: string): DoctlLoginStatus;
  finish(id: string, address: string): Promise<DoctlLoginResult>;
}

const LIST_MS = 10_000;
const CHECK_MS = 8_000;
/** No check starts after this, so that a peer's list stays within the relay's 30 s. */
const LIST_BUDGET_MS = 20_000;
const LINK_MS = 15_000;
/** With the callback's own 5 s and the save, under the peer relay's 30 s. */
const CODE_MS = 20_000;
const WAIT_MS = 10 * 60_000;

const NOT_INSTALLED = "doctl is not installed";
const OVER = "This login is over, start again";
const isMissing = (err: unknown) => (err as { code?: unknown } | null)?.code === "ENOENT";

/** A login, waiting for its address or over. */
interface Login extends DoctlLogin {
  account: string;
  child: DoctlChild;
  /** The config the login reads and writes: never the real one. */
  config: PrivateConfig;
  /** Its sign-in, settled once doctl has exited (and the previous context is back). */
  outcome: Promise<DoctlLoginResult>;
  status: DoctlLoginStatus;
  /** The callback called for it and what became of it. */
  attempt: { url: string; result: Promise<DoctlLoginResult> } | null;
  /** Cancels the timer that ends a login nobody finishes. */
  disarm(): void;
}

/**
 * `doctl auth login --no-browser` in two requests: `start` answers the link it prints, `finish` calls its
 * callback with the address the browser landed on, which on a phone never loads. One per account, in memory.
 * Each login runs on a private copy of doctl's config: on success doctl writes back the whole file as it read it,
 * minutes earlier, and makes its context the current one. Only the account's credentials go to the real file.
 */
export function doctlService(sys: DoctlSys): DoctlService {
  const logins = new Map<string, Promise<Login>>();
  const byId = new Map<string, Login>();
  // A check may renew a token and rewrite the config file, as a save does: two at once could lose one.
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(work: () => Promise<T>): Promise<T> => {
    const mine = queue.then(work, work);
    queue = mine.catch(() => {});
    return mine;
  };

  /** The process's exit, or null once `ms` is over (it is killed then). */
  function exitWithin(child: DoctlChild, ms: number): Promise<DoctlExit | null> {
    return new Promise((resolve, reject) => {
      const cancel = sys.after(ms, () => {
        resolve(null);
        child.kill();
      });
      child.exited.then(
        (exit) => {
          cancel();
          resolve(exit);
        },
        (err: unknown) => {
          cancel();
          reject(err);
        },
      );
    });
  }

  async function contexts(): Promise<Context[]> {
    let exit: DoctlExit | null;
    try {
      exit = await exitWithin(sys.spawn(["auth", "list", "-o", "json"]), LIST_MS);
    } catch (err) {
      throw isMissing(err) ? new DoctlError(503, NOT_INSTALLED) : err;
    }
    if (!exit) throw new DoctlError(504, `doctl did not answer within ${LIST_MS / 1000} s`);
    if (exit.code !== 0) throw new DoctlError(502, doctlError(`${exit.stdout}\n${exit.stderr}`, "doctl auth list failed"));
    return parseContexts(exit.stdout);
  }

  async function check({ name, current }: Context, late: () => boolean): Promise<DoctlAccount> {
    const args = ["account", "get", `--context=${name}`, "-o", "json", "--http-retry-max=1"];
    const exit = await serial(async () => (late() ? "late" : exitWithin(sys.spawn(args), CHECK_MS)));
    if (exit === "late") return { name, current, email: null, team: null, state: "unknown", detail: "Not checked: DigitalOcean is answering slowly" };
    if (!exit) return { name, current, email: null, team: null, state: "unknown", detail: `DigitalOcean did not answer within ${CHECK_MS / 1000} s` };
    return { name, current, ...accountState(exit) };
  }

  function arm(login: Login) {
    login.disarm();
    login.disarm = sys.after(WAIT_MS, () => login.child.kill());
  }

  /** Copies the account's credentials from the login's private config into doctl's own. */
  async function save(account: string, config: PrivateConfig): Promise<void> {
    try {
      await serial(async () => sys.writeConfig(mergeContext(await sys.readConfig(), (await config.read()) ?? "", account)));
    } catch (err) {
      throw new DoctlError(500, `Signed in, but doctl's config could not be saved: ${err instanceof Error ? err.message : "unknown error"}`);
    }
    // Written where this doctl does not read (another config folder), it would look saved and be lost.
    if (!(await contexts()).some((c) => c.name === account)) throw new DoctlError(502, `Signed in, but doctl does not list "${account}" afterwards`);
  }

  /** What becomes of a login once doctl exits, by an address or by itself. */
  async function outcome(account: string, child: DoctlChild, config: PrivateConfig): Promise<DoctlLoginResult> {
    try {
      const exit = await child.exited;
      if (exit.code === null) throw new DoctlError(404, OVER);
      if (exit.code !== 0) throw new DoctlError(502, doctlError(`${exit.stdout}\n${exit.stderr}`));
      await save(account, config);
      return { ok: true, ...signedInAs(exit.stdout) };
    } finally {
      await config.remove().catch(() => {});
    }
  }

  /** Runs the command up to its link. */
  async function open(account: string): Promise<Login> {
    const config = await sys.privateConfig(await sys.readConfig());
    // doctl's own limit is long: Mojito ends a login nobody asked for in 10 minutes, and one handed out again lives on.
    const child = sys.spawn(["auth", "login", `--context=${account}`, "--no-browser", "--timeout=60m", `--config=${config.path}`]);
    const url = await new Promise<string>((resolve, reject) => {
      const cancel = sys.after(LINK_MS, () => {
        reject(new DoctlError(502, `doctl auth login gave no link within ${LINK_MS / 1000} s`));
        child.kill();
      });
      child.onOutput((stdout) => {
        const found = parseLoginUrl(stdout);
        if (!found) return;
        cancel();
        resolve(found);
      });
      child.exited.then(
        (exit) => {
          cancel();
          reject(new DoctlError(502, doctlError(`${exit.stdout}\n${exit.stderr}`)));
        },
        (err: unknown) => {
          cancel();
          reject(isMissing(err) ? new DoctlError(503, NOT_INSTALLED) : err);
        },
      );
    }).catch(async (err: unknown) => {
      await config.remove().catch(() => {});
      throw err;
    });
    const login: Login = {
      id: sys.randomId(),
      url,
      account,
      child,
      config,
      outcome: outcome(account, child, config),
      status: { state: "waiting" },
      attempt: null,
      disarm: () => {},
    };
    login.outcome.then(
      (result) => void (login.status = { state: "signed-in", result }),
      (err: unknown) => void (login.status = { state: "failed", error: err instanceof Error ? err.message : "doctl auth login failed" }),
    );
    byId.set(login.id, login);
    return login;
  }

  /** The login under way for an account, or a new one. */
  function current(account: string): Promise<Login> {
    const known = logins.get(account);
    if (known) return known;
    const mine = open(account);
    // Registered before anything is awaited, so a second tap joins this login.
    logins.set(account, mine);
    const forget = () => {
      if (logins.get(account) === mine) logins.delete(account);
    };
    mine.then((login) => {
      const over = () => {
        login.disarm();
        forget();
        // It still answers a while: the sheet asks how it went, and a dropped connection asks again.
        sys.after(WAIT_MS, () => byId.delete(login.id));
      };
      login.outcome.then(over, over);
    }, forget);
    return mine;
  }

  /** Calls the callback and waits for doctl's outcome. */
  async function complete(login: Login, url: string): Promise<DoctlLoginResult> {
    // A login left waiting after a failure here would take no other address: it ends, and a new link starts over.
    try {
      await sys.call(url);
    } catch (err) {
      login.child.kill();
      throw new DoctlError(502, `doctl did not take the address: ${err instanceof Error ? err.message : "no answer"}`);
    }
    return new Promise((resolve, reject) => {
      const cancel = sys.after(CODE_MS, () => {
        login.child.kill();
        reject(new DoctlError(504, `DigitalOcean did not answer within ${CODE_MS / 1000} s`));
      });
      login.outcome.then(
        (result) => {
          cancel();
          resolve(result);
        },
        (err: unknown) => {
          cancel();
          reject(err);
        },
      );
    });
  }

  const known = (id: string): Login => {
    const login = byId.get(id);
    if (!login) throw new DoctlError(404, OVER);
    return login;
  };

  return {
    async list() {
      let found: Context[];
      try {
        found = await contexts();
      } catch (err) {
        if (err instanceof DoctlError) return { available: false, reason: err.message };
        throw err;
      }
      let late = false;
      const cancel = sys.after(LIST_BUDGET_MS, () => (late = true));
      const accounts = await Promise.all(found.map((c) => check(c, () => late)));
      cancel();
      return { available: true, accounts };
    },

    async start(account, { fresh = false, isNew = false } = {}) {
      const found = await contexts();
      const here = found.some((c) => c.name === account);
      // A new account is not listed until it has signed in: a second tap still joins its login.
      if (isNew && here) throw new DoctlError(409, `There is already an account "${account}"`);
      if (!isNew && !here) throw new DoctlError(404, `There is no doctl account "${account}"`);
      const known = logins.has(account);
      let login = await current(account);
      // Over (just failed or killed): its replacement. Asked fresh: one, unless an address is on its way.
      if (known && (login.status.state !== "waiting" || (fresh && !login.attempt))) {
        login.child.kill();
        await login.outcome.catch(() => {});
        login = await current(account);
      }
      if (login.status.state === "waiting" && !login.attempt) arm(login);
      return { id: login.id, url: login.url };
    },

    status: (id) => known(id).status,

    async finish(id, address) {
      const login = known(id);
      // Signed in by itself (a browser on the machine), or over: the outcome is the answer.
      if (login.status.state !== "waiting") return login.outcome;
      const url = callbackUrl(address, login.url);
      if (!url) throw new DoctlError(400, "That is not the address DigitalOcean sent you to for this link");
      if (login.attempt) {
        // The same address again: a retry after a dropped connection, owed the answer it missed.
        if (login.attempt.url === url) return login.attempt.result;
        throw new DoctlError(409, "This login is already being completed");
      }
      login.disarm();
      login.attempt = { url, result: complete(login, url) };
      return login.attempt.result;
    },
  };
}

/** The real machine. */
export function systemDoctlSys(home: string): DoctlSys {
  const env = spawnEnv();
  const configPath = doctlConfigPath(env, home, platform());
  const read = async (path: string) => {
    try {
      return await readFile(path, "utf8");
    } catch (err) {
      if (isMissing(err)) return null;
      throw err;
    }
  };
  return {
    readConfig: () => read(configPath),
    async writeConfig(text) {
      // Through a symlink (a dotfiles repo), to the file it names; renamed into place, never half written.
      const target = await realpath(configPath).catch(() => configPath);
      await mkdir(dirname(target), { recursive: true, mode: 0o700 });
      const next = `${target}.mojito-${randomBytes(4).toString("hex")}`;
      await writeFile(next, text, { mode: 0o600 });
      await rename(next, target).catch(async (err: unknown) => {
        await rm(next, { force: true });
        throw err;
      });
    },
    async privateConfig(text) {
      // A folder of its own (0700): the copy holds every account's tokens.
      const dir = await mkdtemp(join(tmpdir(), "mojito-doctl-"));
      const path = join(dir, "config.yaml");
      await writeFile(path, text ?? "", { mode: 0o600 });
      return { path, read: () => read(path), remove: () => rm(dir, { recursive: true, force: true }) };
    },
    spawn(args) {
      const child = spawn("doctl", args, { env, stdio: ["ignore", "pipe", "pipe"] });
      let stdout = "";
      let stderr = "";
      const listeners: ((stdout: string) => void)[] = [];
      child.stdout.setEncoding("utf8").on("data", (text: string) => {
        stdout += text;
        for (const cb of listeners) cb(stdout);
      });
      child.stderr.setEncoding("utf8").on("data", (text: string) => (stderr += text));
      const exited = new Promise<DoctlExit>((resolve, reject) => {
        child.on("error", reject);
        child.on("close", (code) => resolve({ code, stdout, stderr }));
      });
      return { onOutput: (cb) => void listeners.push(cb), exited, kill: () => void child.kill() };
    },
    async call(url) {
      const res = await fetch(url, { signal: AbortSignal.timeout(5_000), redirect: "manual" });
      await res.arrayBuffer().catch(() => {});
      return res.status;
    },
    randomId: () => randomBytes(8).toString("hex"),
    after(ms, cb) {
      const timer = setTimeout(cb, ms);
      return () => clearTimeout(timer);
    },
  };
}
