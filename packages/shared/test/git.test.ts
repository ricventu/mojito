import { describe, expect, it } from "vitest";
import { isValidBranchName, isValidHash, isValidTicket } from "../src/index";

describe("isValidHash", () => {
  it("accepts 7 to 40 lowercase hex digits", () => {
    expect(isValidHash("deadbee")).toBe(true);
    expect(isValidHash("a".repeat(40))).toBe(true);
  });

  it("rejects short, long, uppercase and non-hex values", () => {
    for (const bad of ["abc123", "a".repeat(41), "DEADBEEF", "deadbeeg", "", "HEAD", "--all", "deadbeef\n"]) {
      expect(isValidHash(bad), bad).toBe(false);
    }
  });
});

describe("isValidTicket", () => {
  it("accepts a team key and a number", () => {
    expect(isValidTicket("RIC-505")).toBe(true);
    expect(isValidTicket("ab2-1")).toBe(true);
  });

  it("rejects anything else", () => {
    for (const bad of ["RIC", "RIC-", "-12", "2RIC-1", "RIC-1a", "RIC-1; rm", "RIC-1\n", ""]) {
      expect(isValidTicket(bad), bad).toBe(false);
    }
  });
});

describe("isValidBranchName", () => {
  it("takes ordinary names, remote names and slashes", () => {
    for (const n of ["main", "origin/main", "ricventu/ric-648-remove-unused-apis", "fix.v2_x", "a".repeat(255)]) {
      expect(isValidBranchName(n), n).toBe(true);
    }
  });

  it("refuses empty, too long, a leading - or /, spaces, controls and git's specials", () => {
    for (const n of ["", "a".repeat(256), "-x", "/x", "a b", "a\tb", "a\x00b", "a\x7fb", "a~1", "a^", "a:b", "a?", "a*", "a[b", "a\\b"]) {
      expect(isValidBranchName(n), n).toBe(false);
    }
  });
});
