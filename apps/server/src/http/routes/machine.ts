import { Hono } from "hono";
import { machineService, systemMachineSys } from "../../machine/service";
import type { AppDeps } from "../app";

/** The Services page's load of this machine: CPU, memory, disk, network. Relayed to peers (`peers/relay.ts`). */
export function machineRoutes(deps: AppDeps): Hono {
  const machine = deps.machine ?? machineService(systemMachineSys(deps.cfg.home));
  return new Hono().get("/machine", async (c) => c.json(await machine.read()));
}
