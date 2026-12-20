import type { AwsProfile } from "@mojito/shared";
import { describe, expect, it } from "vitest";
import { ApiError } from "../../src/lib/api";
import { awsError, awsIdentity, awsStateLabel, firstRegion, loginIsOver, newProfileProblems, readAwsDraft, writeAwsDraft } from "../../src/lib/awsLogin";

const profile = (over: Partial<AwsProfile> = {}): AwsProfile => ({ name: "one", account: "123456789012", identity: "root", region: "eu-central-1", state: "active", ...over });

describe("awsError", () => {
  it("names a peer too old to have it", () => {
    const missing = new ApiError(404, "not found", { error: "not found" });
    expect(awsError(missing, "mac")).toBe("mac runs an older Mojito, update it to log in to AWS there");
    expect(awsError(missing, null)).toBe("not found");
  });

  it("names a peer that logs in but does not add profiles yet: it looks for one by that name", () => {
    const unknown = new ApiError(404, 'no AWS login profile "dev"', {});
    expect(awsError(unknown, "mac", true)).toBe("mac runs an older Mojito, update it to add a profile there");
    expect(awsError(unknown, "mac")).toBe('no AWS login profile "dev"');
    expect(awsError(new ApiError(409, 'There is already a profile "dev"', {}), "mac", true)).toBe('There is already a profile "dev"');
  });

  it("keeps every other message", () => {
    expect(awsError(new ApiError(404, "This login is over, start again", {}), "mac")).toBe("This login is over, start again");
    expect(awsError("odd", null)).toBe("unknown error");
  });
});

describe("a profile's row", () => {
  it("says its state", () => {
    expect((["active", "expired", "unknown"] as const).map((state) => awsStateLabel(profile({ state })))).toEqual(["Signed in", "Expired", "Could not check"]);
  });

  it("says whose session it is", () => {
    expect(awsIdentity(profile())).toBe("123456789012 · root");
    expect(awsIdentity(profile({ account: null, identity: null }))).toBeNull();
  });
});

describe("loginIsOver", () => {
  it("is true once the server has ended it", () => {
    for (const status of [404, 409, 502, 504]) expect(loginIsOver(new ApiError(status, "x", {}))).toBe(true);
  });

  it("is false after a bad paste or a lost connection: the login still waits", () => {
    expect(loginIsOver(new ApiError(400, "x", {}))).toBe(false);
    expect(loginIsOver(new TypeError("Failed to fetch"))).toBe(false);
  });
});

describe("a new profile", () => {
  const listed = [profile({ region: null }), profile({ name: "two", region: "eu-south-1" }), profile({ name: "three" })];

  it("starts from a region this machine already uses", () => {
    expect(firstRegion(listed)).toBe("eu-south-1");
    expect(firstRegion([])).toBe("");
  });

  it("finds nothing wrong with a free name and a region", () => {
    expect(newProfileProblems({ name: "dev", region: "eu-west-1" }, listed)).toEqual({ name: null, region: null });
  });

  it("says what is wrong, each by its field", () => {
    expect(newProfileProblems({ name: "", region: "" }, listed)).toEqual({ name: "Give it a name", region: "Give its region, like eu-central-1" });
    expect(newProfileProblems({ name: "my dev", region: "west" }, listed)).toEqual({
      name: "Only letters, digits and . _ + @ - (no spaces)",
      region: "A region looks like eu-central-1",
    });
    expect(newProfileProblems({ name: "two", region: "eu-west-1" }, listed).name).toBe('There is already a profile "two"');
  });
});

describe("the draft of a new profile", () => {
  const draft = { name: "dev", region: "eu-west-1" };
  const MIN = 60_000;

  it("comes back for its own machine while the login waits", () => {
    const raw = writeAwsDraft("mac", draft, 0);
    expect(readAwsDraft(raw, "mac", 9 * MIN)).toEqual(draft);
    expect(readAwsDraft(raw, null, 9 * MIN)).toBeNull();
    expect(readAwsDraft(raw, "mac", 10 * MIN)).toBeNull();
    expect(readAwsDraft(writeAwsDraft(null, draft, 0), null, 0)).toEqual(draft);
  });

  it("is none for anything else in its place", () => {
    for (const raw of [null, "", "{", "null", "[]", '{"host":null,"at":0,"name":1,"region":"x"}']) expect(readAwsDraft(raw, null, 0)).toBeNull();
  });
});
