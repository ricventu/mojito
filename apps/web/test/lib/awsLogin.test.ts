import type { AwsProfile } from "@mojito/shared";
import { describe, expect, it } from "vitest";
import { ApiError } from "../../src/lib/api";
import { awsError, awsIdentity, awsStateLabel, loginIsOver } from "../../src/lib/awsLogin";

const profile = (over: Partial<AwsProfile> = {}): AwsProfile => ({ name: "one", account: "123456789012", identity: "root", state: "active", ...over });

describe("awsError", () => {
  it("names a peer too old to have it", () => {
    const missing = new ApiError(404, "not found", { error: "not found" });
    expect(awsError(missing, "mac")).toBe("mac runs an older Mojito, update it to log in to AWS there");
    expect(awsError(missing, null)).toBe("not found");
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
