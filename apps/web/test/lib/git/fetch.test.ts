import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import { fetchFailure } from "@/lib/git/fetch";

describe("fetchFailure", () => {
  it("is git's own words", () => {
    expect(fetchFailure(new ApiError(409, "fatal: Could not read from remote repository.", {}), null)).toBe(
      "fatal: Could not read from remote repository.",
    );
    expect(fetchFailure(new TypeError("Failed to fetch"), "mac")).toBe("Failed to fetch");
  });

  it("names a peer on an older Mojito, which answers the catch-all 404", () => {
    expect(fetchFailure(new ApiError(404, "not found", {}), "mac")).toBe("mac runs an older Mojito");
  });

  it("keeps a peer's own project not found, and any 404 here", () => {
    expect(fetchFailure(new ApiError(404, "project not found: Web", {}), "mac")).toBe("project not found: Web");
    expect(fetchFailure(new ApiError(404, "not found", {}), null)).toBe("not found");
  });

  it("never answers an empty message", () => {
    expect(fetchFailure(new Error(""), null)).toBe("unknown error");
    expect(fetchFailure("boom", null)).toBe("unknown error");
  });
});
