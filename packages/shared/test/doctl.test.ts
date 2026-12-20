import { describe, expect, it } from "vitest";
import { isDoctlLoginId, isNewDoctlAccountName } from "../src/doctl";
import { DoctlCallbackBody, DoctlLoginBody } from "../src/doctlSchemas";

describe("isNewDoctlAccountName", () => {
  it.each(["default", "work", "acme-team", "my.dev_2", "a".repeat(64)])("takes %j", (name) => {
    expect(isNewDoctlAccountName(name)).toBe(true);
  });

  it.each(["", "Work", "my dev", "-x", ".x", "a/b", "a\nb", "perché", "a".repeat(65)])("refuses %j", (name) => {
    expect(isNewDoctlAccountName(name)).toBe(false);
  });
});

describe("isDoctlLoginId", () => {
  it("is 16 lowercase hex digits", () => {
    expect(isDoctlLoginId("0123456789abcdef")).toBe(true);
    expect(isDoctlLoginId("0123456789ABCDEF")).toBe(false);
    expect(isDoctlLoginId("../x")).toBe(false);
  });
});

describe("DoctlLoginBody", () => {
  it("holds a new account to a plain name, a known one to nothing", () => {
    expect(DoctlLoginBody.safeParse({ account: "My Team" }).success).toBe(true);
    expect(DoctlLoginBody.safeParse({ account: "My Team", new: true }).success).toBe(false);
    expect(DoctlLoginBody.safeParse({ account: "team", new: true, fresh: true }).success).toBe(true);
    expect(DoctlLoginBody.safeParse({ account: "" }).success).toBe(false);
  });
});

describe("DoctlCallbackBody", () => {
  it("wants an address", () => {
    expect(DoctlCallbackBody.safeParse({ address: "http://127.0.0.1:1/callback?code=a&state=b" }).success).toBe(true);
    expect(DoctlCallbackBody.safeParse({ address: "" }).success).toBe(false);
    expect(DoctlCallbackBody.safeParse({ address: "x".repeat(8193) }).success).toBe(false);
  });
});
