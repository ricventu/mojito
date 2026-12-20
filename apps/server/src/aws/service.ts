import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { AwsAnswer, AwsLogin, AwsLoginResult, AwsProfile } from "@mojito/shared";
import { spawnEnv } from "../env/childEnv";
import { cleanCode, cliError, otherAccount, parseLoginProfiles, parseLoginUrl, profileNames, type LoginProfile } from "./parse";

export interface AwsExit {
  code: number | null;
  stdout: string;
  stderr: string;
}

/** One `aws` process. */
export interface AwsChild {
  /** Called at each piece of output with all of stdout so far. */
  onOutput(cb: (stdout: string) => void): void;
  /** Rejects when it cannot run at all (`ENOENT`). */
  exited: Promise<AwsExit>;
  /** Writes to its input and closes it: whatever it asks next has no answer. */
  end(input: string): void;
  kill(): void;
}

/** What the service needs from the machine: injected, so tests never run the real CLI. */
export interface AwsSys {
  /** The AWS config file, null when there is none. */
  readConfig(): Promise<string | null>;
  /** The credentials file, null when there is none: read for its profiles' names only. */
  readCredentials(): Promise<string | null>;
  spawn(args: string[], env?: Record<string, string>): AwsChild;
  randomId(): string;
  /** A timer; the answer cancels it. */
  after(ms: number, cb: () => void): () => void;
  /** Whether the environment names a region, which then stands for a profile without one. */
  hasRegionEnv: boolean;
}

export class AwsError extends Error {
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
  /** The profile is a new one, to be created with this region. */
  region?: string;
}

export interface AwsService {
  list(): Promise<AwsAnswer>;
  start(profile: string, opts?: StartOptions): Promise<AwsLogin>;
  finish(id: string, code: string): Promise<AwsLoginResult>;
}

const STATUS_MS = 10_000;
const LINK_MS = 15_000;
/** With the region's, under the peer relay's 30 s. */
const CODE_MS = 25_000;
const REGION_MS = 4_000;
const WAIT_MS = 10 * 60_000;

const NOT_INSTALLED = "The AWS CLI is not installed";
const isMissing = (err: unknown) => (err as { code?: unknown } | null)?.code === "ENOENT";

/** A login waiting for its code. */
interface Waiting extends AwsLogin {
  profile: string;
  /** Of a profile this login creates, else null. */
  newRegion: string | null;
  child: AwsChild;
  /** The code typed into it and what becomes of it, once there is one. */
  attempt: { code: string; result: Promise<AwsLoginResult> } | null;
  /** Its process has exited. */
  over: boolean;
  /** Cancels the timer that ends a login nobody finishes. */
  disarm(): void;
}

/**
 * `aws login --remote` in two requests (RIC-661): `start` answers the link it prints, `finish` types the
 * code into the same process, which waits in between. One per profile, in memory.
 */
export function awsService(sys: AwsSys): AwsService {
  const logins = new Map<string, Promise<Waiting>>();
  const byId = new Map<string, Waiting>();

  const profiles = async (): Promise<LoginProfile[]> => parseLoginProfiles((await sys.readConfig()) ?? "");

  /** The process's exit, or null once `ms` is over (it is killed then). */
  function exitWithin(child: AwsChild, ms: number): Promise<AwsExit | null> {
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

  async function check({ name, account, identity, region }: LoginProfile): Promise<AwsProfile> {
    const args = ["sts", "get-caller-identity", `--profile=${name}`, "--cli-connect-timeout=5", "--cli-read-timeout=5"];
    const exit = await exitWithin(sys.spawn(args, { AWS_MAX_ATTEMPTS: "1" }), STATUS_MS);
    const profile = { name, account, identity, region };
    if (!exit) return { ...profile, state: "unknown", detail: `AWS did not answer within ${STATUS_MS / 1000} s` };
    if (exit.code === 0) return { ...profile, state: "active" };
    // Every way of saying "log in again" names the command, a deleted cache's too.
    if (/session has expired|aws login/i.test(exit.stderr)) return { ...profile, state: "expired" };
    return { ...profile, state: "unknown", detail: cliError(exit.stderr) };
  }

  function arm(login: Waiting) {
    login.disarm();
    login.disarm = sys.after(WAIT_MS, () => login.child.kill());
  }

  /** The region to log in with, when it must be said; refuses a profile that is not there, or a new one that is. */
  async function regionArgs(name: string, newRegion: string | null): Promise<string[]> {
    if (newRegion !== null) {
      const taken = profileNames((await sys.readConfig()) ?? "", (await sys.readCredentials()) ?? "");
      if (taken.has(name)) throw new AwsError(409, `There is already a profile "${name}"`);
      return [`--region=${newRegion}`];
    }
    const profile = (await profiles()).find((p) => p.name === name);
    if (!profile) throw new AwsError(404, `no AWS login profile "${name}"`);
    return profile.region || sys.hasRegionEnv ? [] : ["--region=us-east-1"];
  }

  /** Runs the command up to its link. */
  async function open(name: string, newRegion: string | null): Promise<Waiting> {
    const child = sys.spawn(["login", "--remote", `--profile=${name}`, ...(await regionArgs(name, newRegion))]);
    const url = await new Promise<string>((resolve, reject) => {
      const cancel = sys.after(LINK_MS, () => {
        reject(new AwsError(502, `aws login gave no link within ${LINK_MS / 1000} s`));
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
          reject(new AwsError(502, cliError(exit.stderr)));
        },
        (err: unknown) => {
          cancel();
          reject(isMissing(err) ? new AwsError(503, NOT_INSTALLED) : err);
        },
      );
    });
    const login: Waiting = { id: sys.randomId(), url, profile: name, newRegion, child, attempt: null, over: false, disarm: () => {} };
    byId.set(login.id, login);
    return login;
  }

  /** The login under way for a profile, or a new one. */
  function current(name: string, newRegion: string | null): Promise<Waiting> {
    const known = logins.get(name);
    if (known) return known;
    const mine = open(name, newRegion);
    // Registered before anything is awaited, so a second tap joins this login.
    logins.set(name, mine);
    const forget = () => {
      if (logins.get(name) === mine) logins.delete(name);
    };
    mine.then((login) => {
      const over = () => {
        login.over = true;
        login.disarm();
        forget();
        // One that got its code still answers for it a while: the connection may have dropped meanwhile.
        if (login.attempt) sys.after(WAIT_MS, () => byId.delete(login.id));
        else byId.delete(login.id);
      };
      login.child.exited.then(over, over);
    }, forget);
    return mine;
  }

  /** Writes a created profile's region, which `aws login` leaves out; the answer is what to tell the human if it fails. */
  async function saveRegion(profile: string, region: string): Promise<string | null> {
    let why: string;
    try {
      const exit = await exitWithin(sys.spawn(["configure", "set", "region", region, `--profile=${profile}`]), REGION_MS);
      if (exit?.code === 0) return null;
      why = exit ? cliError(exit.stderr, "aws configure failed") : `aws configure did not finish within ${REGION_MS / 1000} s`;
    } catch (err) {
      why = err instanceof Error ? err.message : "aws configure failed";
    }
    return `Signed in, but the region was not saved: ${why.replace(/\.$/, "")}. On that machine run: aws configure set region ${region} --profile ${profile}`;
  }

  /** Types the code and reads the outcome. */
  async function complete(login: Waiting, code: string): Promise<AwsLoginResult> {
    // One line and no more: asked whether to move the profile to another account, the CLI finds its
    // input closed and fails before it has saved anything.
    login.child.end(`${code}\n`);
    const exit = await exitWithin(login.child, CODE_MS);
    if (!exit) throw new AwsError(504, `AWS did not answer within ${CODE_MS / 1000} s`);
    if (exit.code === 0) {
      const warning = login.newRegion === null ? null : await saveRegion(login.profile, login.newRegion);
      return warning === null ? { ok: true } : { ok: true, warning };
    }
    const other = otherAccount(exit.stdout);
    if (other) throw new AwsError(409, `You signed in as ${other.got}, but this profile uses ${other.expected}. Nothing was changed.`);
    throw new AwsError(502, cliError(exit.stderr));
  }

  return {
    async list() {
      try {
        return { available: true, profiles: await Promise.all((await profiles()).map(check)) };
      } catch (err) {
        if (isMissing(err)) return { available: false, reason: NOT_INSTALLED };
        throw err;
      }
    },

    async start(name, { fresh = false, region } = {}) {
      const newRegion = region ?? null;
      const replace = fresh && logins.has(name);
      // Refused before it can touch the login of the profile that has the name.
      if (newRegion !== null) await regionArgs(name, newRegion);
      let login = await current(name, newRegion);
      // Another region is another link, and another value to save.
      if (replace || login.attempt || login.newRegion !== newRegion) {
        // A login whose code is in runs to its end: killed, it could leave a half-made sign-in.
        if (!login.attempt) login.child.kill();
        await login.child.exited.catch(() => {});
        login = await current(name, newRegion);
        // Two requests for two regions replaced the same login: the first one's is not this one's.
        if (login.newRegion !== newRegion) throw new AwsError(409, `Another login for "${name}" has just started, try again`);
      }
      // Handed out again, it gets its whole time again: the human is about to use it.
      if (!login.attempt) arm(login);
      return { id: login.id, url: login.url };
    },

    async finish(id, raw) {
      const login = byId.get(id);
      if (!login) throw new AwsError(404, "This login is over, start again");
      const code = cleanCode(raw, login.url);
      if (!code) throw new AwsError(400, "That is not the code AWS showed for this link");
      if (login.attempt) {
        // The same code again: a retry after a dropped connection, owed the answer it missed.
        if (login.attempt.code === code) return login.attempt.result;
        if (!login.over) throw new AwsError(409, "This login is already being completed");
        throw new AwsError(404, "This login is over, start again");
      }
      login.disarm();
      login.attempt = { code, result: complete(login, code) };
      return login.attempt.result;
    },
  };
}

/** The real machine. */
export function systemAwsSys(home: string): AwsSys {
  const env = spawnEnv();
  const read = async (path: string) => {
    try {
      return await readFile(path, "utf8");
    } catch (err) {
      if (isMissing(err)) return null;
      throw err;
    }
  };
  return {
    readConfig: () => read(env.AWS_CONFIG_FILE || join(home, ".aws", "config")),
    readCredentials: () => read(env.AWS_SHARED_CREDENTIALS_FILE || join(home, ".aws", "credentials")),
    spawn(args, extra) {
      const child = spawn("aws", args, { env: { ...env, ...extra }, stdio: ["pipe", "pipe", "pipe"] });
      let stdout = "";
      let stderr = "";
      const listeners: ((stdout: string) => void)[] = [];
      child.stdout.setEncoding("utf8").on("data", (text: string) => {
        stdout += text;
        for (const cb of listeners) cb(stdout);
      });
      child.stderr.setEncoding("utf8").on("data", (text: string) => (stderr += text));
      // Written to after it quit, the pipe errors; the exit tells the story.
      child.stdin.on("error", () => {});
      const exited = new Promise<AwsExit>((resolve, reject) => {
        child.on("error", reject);
        child.on("close", (code) => resolve({ code, stdout, stderr }));
      });
      return {
        onOutput: (cb) => void listeners.push(cb),
        exited,
        end: (input) => void child.stdin.end(input),
        kill: () => void child.kill(),
      };
    },
    randomId: () => randomBytes(8).toString("hex"),
    after(ms, cb) {
      const timer = setTimeout(cb, ms);
      return () => clearTimeout(timer);
    },
    hasRegionEnv: Boolean(env.AWS_REGION || env.AWS_DEFAULT_REGION),
  };
}
