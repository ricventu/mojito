import { readFile } from "node:fs/promises";
import { systemRunTool, type RunTool } from "./runTool";

export interface BootIdSystem {
  platform: NodeJS.Platform;
  readFile(path: string): Promise<string>;
  run: RunTool;
}

const realSystem = (): BootIdSystem => ({
  platform: process.platform,
  readFile: (path) => readFile(path, "utf8"),
  run: systemRunTool(),
});

async function read(sys: BootIdSystem): Promise<string> {
  if (sys.platform === "linux") return sys.readFile("/proc/sys/kernel/random/boot_id");
  if (sys.platform !== "darwin") throw new Error(`no boot id on ${sys.platform}`);
  const { stdout, code } = await sys.run("sysctl", ["-n", "kern.bootsessionuuid"]);
  if (code !== 0) throw new Error(`sysctl exited with ${code}`);
  return stdout;
}

/**
 * The id the system gives each boot of this machine: the same across restarts of Mojito, new after
 * a reboot. Null, with a warning, when it cannot be read: a start must not fail over it.
 */
export async function readBootId(sys: BootIdSystem = realSystem()): Promise<string | null> {
  try {
    const id = (await read(sys)).trim();
    if (id === "") throw new Error("it is empty");
    return id;
  } catch (err) {
    console.warn("cannot read the machine's boot id, so a reboot goes unnoticed:", err instanceof Error ? err.message : err);
    return null;
  }
}
