import { describe, expect, it } from "vitest";
import { isDockerAction, isDockerId, isLive, isStackName, RemoveBody } from "../src/index";

describe("isDockerId", () => {
  it("takes 12 to 64 lowercase hex characters", () => {
    expect(isDockerId("6500db1228e6")).toBe(true);
    expect(isDockerId("6500db1228e67b127b9f101f71d0ee3ef9b28d371ac82973eabc2b0c835aac68")).toBe(true);
  });

  it("refuses uppercase, too short, too long and anything else", () => {
    for (const bad of ["6500DB1228E6", "6500db1228e", "a".repeat(65), "../x", "", "6500db1228e6/"]) {
      expect(isDockerId(bad), bad).toBe(false);
    }
  });
});

describe("isStackName", () => {
  it("takes Compose project names", () => {
    expect(isStackName("weflo-ric-431-absence-checks")).toBe(true);
    expect(isStackName("cerca_partner")).toBe(true);
    expect(isStackName("0x")).toBe(true);
  });

  it("refuses empty, a leading dash, uppercase, slashes and spaces", () => {
    for (const bad of ["", "-x", "Weflo", "a/b", "a b", ".."]) expect(isStackName(bad), bad).toBe(false);
  });
});

describe("isLive", () => {
  it("is true for the states Docker will not remove without force", () => {
    for (const s of ["running", "restarting", "paused"]) expect(isLive(s), s).toBe(true);
    for (const s of ["exited", "created", "dead", "removing"]) expect(isLive(s), s).toBe(false);
  });
});

describe("isDockerAction", () => {
  it("knows start, stop and remove only", () => {
    expect(isDockerAction("start")).toBe(true);
    expect(isDockerAction("stop")).toBe(true);
    expect(isDockerAction("remove")).toBe(true);
    expect(isDockerAction("kill")).toBe(false);
  });
});

describe("RemoveBody", () => {
  it("takes an empty object or a boolean volumes", () => {
    expect(RemoveBody.parse({})).toEqual({});
    expect(RemoveBody.parse({ volumes: true })).toEqual({ volumes: true });
    expect(() => RemoveBody.parse({ volumes: "yes" })).toThrow();
  });
});
