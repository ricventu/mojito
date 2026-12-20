import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import type { DoctlAccount, DoctlAnswer, DoctlLogin, DoctlLoginResult, DoctlLoginStatus } from "@mojito/shared";
import { spawnEnv } from "../env/childEnv";
import { accountState, callbackUrl, doctlError, parseContexts, parseLoginUrl, signedInAs, type Context, type DoctlExit } from "./parse";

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
  randomId(): string;
  /** A timer; the answer cancels it. */
  after(ms: number, cb: () => void): () => void;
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
const LINK_MS = 15_000;
/** With the switch back, under the peer relay's 30 s. */
const CODE_MS = 25_000;
const SWITCH_MS = 4_000;
const WAIT_MS = 10 * 60_000;

const NOT_INSTALLED = "doctl is not installed";
const OVER = "This login is over, start again";
const isMissing = (err: unknown) => (err as { code?: unknown } | null)?.code === "ENOENT";

/** A login, waiting for its address or over. */
interface Login extends DoctlLogin {
  account: string;
  child: DoctlChild;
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
 * A sign-in makes its context doctl's current one: the context current at the start is put back.
 */
export function doctlService(sys: DoctlSys): DoctlService {
  const logins = new Map<string, Promise<Login>>();
  const byId = new Map<string, Login>();
  // A check may renew a token and rewrite the config file, as a switch does: two at once could lose one.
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

  async function check({ name, current }: Context): Promise<DoctlAccount> {
    const args = ["account", "get", `--context=${name}`, "-o", "json", "--http-retry-max=1"];
    const exit = await serial(() => exitWithin(sys.spawn(args), CHECK_MS));
    if (!exit) return { name, current, email: null, team: null, state: "unknown", detail: `DigitalOcean did not answer within ${CHECK_MS / 1000} s` };
    return { name, current, ...accountState(exit) };
  }

  function arm(login: Login) {
    login.disarm();
    login.disarm = sys.after(WAIT_MS, () => login.child.kill());
  }

  /** Puts back the context that was current at the start; the answer is what to tell the human if it fails. */
  async function switchBack(account: string, previous: string): Promise<string | null> {
    let why: string;
    try {
      const exit = await serial(() => exitWithin(sys.spawn(["auth", "switch", `--context=${previous}`]), SWITCH_MS));
      if (exit?.code === 0) return null;
      why = exit ? doctlError(`${exit.stdout}\n${exit.stderr}`, "doctl auth switch failed") : `doctl auth switch did not finish within ${SWITCH_MS / 1000} s`;
    } catch (err) {
      why = err instanceof Error ? err.message : "doctl auth switch failed";
    }
    return `Signed in, but doctl now uses "${account}" by default instead of "${previous}": ${why.replace(/\.$/, "")}. On that machine run: doctl auth switch --context ${previous}`;
  }

  /** What becomes of a login once doctl exits, by an address or by itself. */
  async function outcome(account: string, previous: string | null, child: DoctlChild): Promise<DoctlLoginResult> {
    const exit = await child.exited;
    if (exit.code === null) throw new DoctlError(404, OVER);
    if (exit.code !== 0) throw new DoctlError(502, doctlError(`${exit.stdout}\n${exit.stderr}`));
    const who = signedInAs(exit.stdout);
    const warning = previous !== null && previous !== account ? await switchBack(account, previous) : null;
    return warning === null ? { ok: true, ...who } : { ok: true, ...who, warning };
  }

  /** Runs the command up to its link. */
  async function open(account: string, previous: string | null): Promise<Login> {
    const child = sys.spawn(["auth", "login", `--context=${account}`, "--no-browser", "--timeout=10m"]);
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
    });
    const login: Login = {
      id: sys.randomId(),
      url,
      account,
      child,
      outcome: outcome(account, previous, child),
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
  function current(account: string, previous: string | null): Promise<Login> {
    const known = logins.get(account);
    if (known) return known;
    const mine = open(account, previous);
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
    try {
      await sys.call(url);
    } catch (err) {
      throw new DoctlError(502, `doctl did not take the address: ${err instanceof Error ? err.message : "no answer"}`);
    }
    return new Promise((resolve, reject) => {
      const cancel = sys.after(CODE_MS, () => reject(new DoctlError(504, `DigitalOcean did not answer within ${CODE_MS / 1000} s`)));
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
      return { available: true, accounts: await Promise.all(found.map(check)) };
    },

    async start(account, { fresh = false, isNew = false } = {}) {
      const found = await contexts();
      const here = found.some((c) => c.name === account);
      // A new account is not listed until it has signed in: a second tap still joins its login.
      if (isNew && here) throw new DoctlError(409, `There is already an account "${account}"`);
      if (!isNew && !here) throw new DoctlError(404, `There is no doctl account "${account}"`);
      const previous = found.find((c) => c.current)?.name ?? null;
      let login = await current(account, previous);
      if (fresh && login.status.state === "waiting" && !login.attempt) {
        login.child.kill();
        await login.outcome.catch(() => {});
        login = await current(account, previous);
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
export function systemDoctlSys(): DoctlSys {
  const env = spawnEnv();
  return {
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
