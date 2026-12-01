import type { DockerContainer } from "@mojito/shared";
import { describe, expect, it } from "vitest";
import { ApiError } from "../../src/lib/api";
import {
  containerActions,
  countLabel,
  dockerActionPath,
  dockerError,
  groupContainers,
  hostListView,
  portLabel,
  shortName,
  stackActions,
  stackSummary,
  volumePlan,
} from "../../src/lib/docker";

let n = 0;
function c(name: string, state: string, stack: string | null, over: Partial<DockerContainer> = {}): DockerContainer {
  n += 1;
  return {
    id: n.toString(16).padStart(64, "0"),
    name,
    image: "img",
    state,
    status: state,
    created: 0,
    stack,
    workdir: null,
    ports: [],
    volumes: [],
    ...over,
  };
}

/** The spec's sketch: two live Supabase stacks, a stopped one, a lone container. */
function mac(): DockerContainer[] {
  return [
    c("cerca-partner-app-1", "exited", "cerca-partner", { workdir: "~/code/cerca" }),
    c("cerca-partner-mongo-1", "exited", "cerca-partner"),
    c("greenmail", "exited", null),
    c("supabase_kong_weflo", "exited", "weflo"),
    c("supabase_db_weflo", "running", "weflo"),
    c("supabase_db_weflo-ric-431-absence-checks", "running", "weflo-ric-431-absence-checks"),
  ];
}

describe("groupContainers", () => {
  it("puts stacks with something running first, then by name, and the rest in loose", () => {
    const { stacks, loose } = groupContainers(mac());
    expect(stacks.map((s) => s.name)).toEqual(["weflo", "weflo-ric-431-absence-checks", "cerca-partner"]);
    expect(loose.map((x) => x.name)).toEqual(["greenmail"]);
  });

  it("counts live and stopped, sorts live containers first, and takes the first workdir", () => {
    const { stacks } = groupContainers(mac());
    const weflo = stacks[0];
    expect([weflo.live, weflo.stopped]).toEqual([1, 1]);
    expect(weflo.containers.map((x) => x.name)).toEqual(["supabase_db_weflo", "supabase_kong_weflo"]);
    expect(stacks[2].workdir).toBe("~/code/cerca");
    expect(weflo.workdir).toBeNull();
  });
});

describe("actions", () => {
  it("offers Stop on a live container, Start and Delete on a stopped one", () => {
    expect(containerActions(c("a", "running", null))).toEqual(["stop"]);
    expect(containerActions(c("a", "paused", null))).toEqual(["stop"]);
    expect(containerActions(c("a", "exited", null))).toEqual(["start", "remove"]);
  });

  it("offers a stack's actions by what it holds", () => {
    const { stacks } = groupContainers(mac());
    expect(stackActions(stacks[0])).toEqual(["stop", "start"]);
    expect(stackActions(stacks[1])).toEqual(["stop"]);
    expect(stackActions(stacks[2])).toEqual(["start", "remove"]);
  });
});

describe("stackSummary", () => {
  it("leaves out a zero", () => {
    const { stacks } = groupContainers(mac());
    expect(stacks.map(stackSummary)).toEqual(["1 running · 1 stopped", "1 running", "2 stopped"]);
  });
});

describe("shortName", () => {
  it("drops the stack as a prefix or a suffix", () => {
    expect(shortName("cerca-partner-app-1", "cerca-partner")).toBe("app-1");
    expect(shortName("supabase_db_weflo", "weflo")).toBe("supabase_db");
    expect(shortName("supabase_db_weflo-ric-431-absence-checks", "weflo-ric-431-absence-checks")).toBe("supabase_db");
  });

  it("keeps the name when nothing would be left or there is no stack", () => {
    expect(shortName("weflo", "weflo")).toBe("weflo");
    expect(shortName("greenmail", null)).toBe("greenmail");
    expect(shortName("wefloish", "weflo")).toBe("wefloish");
  });
});

describe("portLabel", () => {
  it("reads public→private, naming a non-tcp type", () => {
    expect(portLabel({ public: 54332, private: 5432, type: "tcp" })).toBe("54332→5432");
    expect(portLabel({ public: 53, private: 53, type: "udp" })).toBe("53→53/udp");
  });
});

describe("volumePlan", () => {
  it("lists the targets' volumes once, keeping one another container mounts", () => {
    const a = c("a", "exited", "s", { volumes: ["db", "shared"] });
    const b = c("b", "exited", "s", { volumes: ["db"] });
    const other = c("o", "running", null, { volumes: ["shared"] });
    expect(volumePlan([a, b], [a, b, other])).toEqual([
      { name: "db", kept: false },
      { name: "shared", kept: true },
    ]);
    expect(volumePlan([c("x", "exited", null)], [])).toEqual([]);
  });
});

describe("countLabel", () => {
  it("counts containers", () => {
    expect(countLabel(1)).toBe("1 container");
    expect(countLabel(5)).toBe("5 containers");
  });
});

describe("dockerActionPath", () => {
  it("addresses this instance or a peer", () => {
    expect(dockerActionPath(null, { kind: "container", id: "6500db1228e6" }, "start")).toBe("/api/docker/containers/6500db1228e6/start");
    expect(dockerActionPath("mac", { kind: "stack", name: "weflo" }, "stop")).toBe("/api/peers/mac/docker/stacks/weflo/stop");
  });
});

describe("hostListView", () => {
  const containers = mac();
  const blip = new ApiError(504, "mac did not answer within 30 s", {});

  it("keeps the rows when a refetch fails, with a note", () => {
    expect(hostListView({ data: { available: true, containers }, error: blip }, "mac")).toEqual({
      kind: "list",
      containers,
      stale: "Could not refresh: mac did not answer within 30 s",
    });
  });

  it("shows the error only with nothing to show", () => {
    expect(hostListView({ data: undefined, error: blip }, "mac")).toEqual({ kind: "error", message: "mac did not answer within 30 s" });
    expect(hostListView({ data: undefined, error: null }, "mac")).toEqual({ kind: "loading" });
  });

  it("reads a daemon that is off, and an empty one", () => {
    expect(hostListView({ data: { available: false, reason: "Docker is not running" }, error: null }, null)).toEqual({
      kind: "off",
      reason: "Docker is not running",
    });
    expect(hostListView({ data: { available: true, containers: [] }, error: null }, null)).toEqual({ kind: "empty" });
    expect(hostListView({ data: { available: true, containers }, error: null }, null)).toEqual({ kind: "list", containers, stale: null });
  });
});

describe("dockerError", () => {
  it("reads a peer's catch-all 404 as an older Mojito", () => {
    const err = new ApiError(404, "not found", { error: "not found" });
    expect(dockerError(err, "mac")).toBe("mac runs an older Mojito, update it to manage Docker there");
    expect(dockerError(err, null)).toBe("not found");
  });

  it("passes other messages through", () => {
    expect(dockerError(new ApiError(409, "stop x before deleting it", {}), "mac")).toBe("stop x before deleting it");
    expect(dockerError("weird", null)).toBe("unknown error");
  });
});
