import { execFile } from "node:child_process";
import { spawnEnv } from "./childEnv";

const RUN_TIMEOUT_MS = 5000;
const MAX_BUFFER = 8 * 1024 * 1024;

const codeOf = (err: unknown) => (err as { code?: unknown } | null)?.code;

/** Runs a command without a shell; a non-zero exit resolves with its code, a missing binary rejects with `ENOENT`. */
export type RunTool = (file: string, args: string[]) => Promise<{ stdout: string; code: number | null }>;

/** `RunTool` on the real machine: the system's own listing tools, in the C locale, 5 s each. */
export function systemRunTool(): RunTool {
  const env = { ...spawnEnv(), LC_ALL: "C" };
  return (file, args) =>
    new Promise((resolve, reject) => {
      execFile(file, args, { env, timeout: RUN_TIMEOUT_MS, maxBuffer: MAX_BUFFER }, (err, stdout) => {
        if (!err) return resolve({ stdout, code: 0 });
        // Node kills the child on an overflow too: tell it apart from a timeout.
        if (codeOf(err) === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") return reject(new Error(`${file} answered more than ${MAX_BUFFER / 1024 / 1024} MB`));
        if (err.killed) return reject(new Error(`${file} did not answer within ${RUN_TIMEOUT_MS / 1000} s`));
        if (typeof err.code === "number") return resolve({ stdout, code: err.code });
        reject(err);
      });
    });
}
