import { describe, expect, it } from "vitest";
import { toContainer } from "../../src/docker/containers";

const home = "/home/me";

const supabaseDb = {
  Id: "6500db1228e67b127b9f101f71d0ee3ef9b28d371ac82973eabc2b0c835aac68",
  Names: ["/supabase_db_weflo"],
  Image: "public.ecr.aws/supabase/postgres:17.6.1.167",
  State: "running",
  Status: "Up 17 minutes (healthy)",
  Created: 1796140421,
  Labels: { "com.docker.compose.project": "weflo", "com.supabase.cli.workdir": "/home/me/code/weflo" },
  Ports: [
    { IP: "0.0.0.0", PrivatePort: 5432, PublicPort: 54332, Type: "tcp" },
    { IP: "::", PrivatePort: 5432, PublicPort: 54332, Type: "tcp" },
    { PrivatePort: 8080, Type: "tcp" },
  ],
  Mounts: [
    { Type: "volume", Name: "supabase_db_weflo" },
    { Type: "bind", Source: "/x" },
  ],
};

describe("toContainer", () => {
  it("maps a Supabase container", () => {
    expect(toContainer(supabaseDb, home)).toEqual({
      id: supabaseDb.Id,
      name: "supabase_db_weflo",
      image: "public.ecr.aws/supabase/postgres:17.6.1.167",
      state: "running",
      status: "Up 17 minutes (healthy)",
      created: 1796140421,
      stack: "weflo",
      workdir: "~/code/weflo",
      ports: [{ public: 54332, private: 5432, type: "tcp" }],
      volumes: ["supabase_db_weflo"],
    });
  });

  it("prefers the Compose working dir and shows HOME itself as ~", () => {
    const c = toContainer({ ...supabaseDb, Labels: { "com.docker.compose.project.working_dir": "/home/me" } }, home);
    expect(c?.workdir).toBe("~");
    expect(c?.stack).toBeNull();
  });

  it("does not shorten a sibling of HOME", () => {
    const c = toContainer({ ...supabaseDb, Labels: { "com.docker.compose.project.working_dir": "/home/meX/a" } }, home);
    expect(c?.workdir).toBe("/home/meX/a");
  });

  it("sorts ports, lists a volume once, and survives missing arrays", () => {
    const c = toContainer(
      {
        ...supabaseDb,
        Ports: [
          { PrivatePort: 2, PublicPort: 9000, Type: "udp" },
          { PrivatePort: 1, PublicPort: 80, Type: "tcp" },
        ],
        Mounts: [
          { Type: "volume", Name: "v" },
          { Type: "volume", Name: "v" },
        ],
      },
      home,
    );
    expect(c?.ports).toEqual([
      { public: 80, private: 1, type: "tcp" },
      { public: 9000, private: 2, type: "udp" },
    ]);
    expect(c?.volumes).toEqual(["v"]);
    const bare = toContainer({ Id: "a".repeat(64), Names: ["/x"] }, home);
    expect(bare).toMatchObject({ ports: [], volumes: [], stack: null, workdir: null, image: "", state: "", status: "" });
  });

  it("drops what is not a container", () => {
    expect(toContainer({}, home)).toBeNull();
    expect(toContainer(null, home)).toBeNull();
    expect(toContainer({ Id: "x", Names: [] }, home)).toBeNull();
  });
});
