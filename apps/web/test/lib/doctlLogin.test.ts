import type { DoctlAccount } from "@mojito/shared";
import { describe, expect, it } from "vitest";
import { ApiError } from "../../src/lib/api";
import { accountChanged, doctlError, doctlIdentity, doctlStateLabel, loginEnded, newAccountProblem, readDoctlDraft, writeDoctlDraft } from "../../src/lib/doctlLogin";

const account = (over: Partial<DoctlAccount> = {}): DoctlAccount => ({ name: "work", current: false, email: "a@b.c", team: "Acme", state: "active", ...over });

describe("doctlError", () => {
  it("names a peer too old to have it", () => {
    expect(doctlError(new ApiError(404, "not found", { error: "not found" }), "mac")).toBe("mac runs an older Mojito, update it to log in to DigitalOcean there");
    expect(doctlError(new ApiError(404, "not found", { error: "not found" }), null)).toBe("not found");
  });

  it("keeps every other message", () => {
    expect(doctlError(new ApiError(404, "This login is over, start again", {}), "mac")).toBe("This login is over, start again");
    expect(doctlError("odd", null)).toBe("unknown error");
  });
});

describe("an account's row", () => {
  it("says its state", () => {
    expect((["active", "expired", "signed-out", "unknown"] as const).map((state) => doctlStateLabel(account({ state })))).toEqual([
      "Signed in",
      "Expired",
      "Not signed in",
      "Could not check",
    ]);
  });

  it("says who it signs in as", () => {
    expect(doctlIdentity(account())).toBe("a@b.c · Acme");
    expect(doctlIdentity(account({ team: null }))).toBe("a@b.c");
    expect(doctlIdentity(account({ email: null, team: null }))).toBeNull();
  });
});

describe("newAccountProblem", () => {
  it("wants a plain lower-case name nobody has", () => {
    expect(newAccountProblem("", [])).toBe("Give it a name");
    expect(newAccountProblem("my team", [])).toBe("Only lower-case letters, digits and . _ - (no spaces)");
    expect(newAccountProblem("work", [account()])).toBe('There is already an account "work"');
    expect(newAccountProblem("team", [account()])).toBeNull();
  });
});

describe("accountChanged", () => {
  it("says when another account signed in", () => {
    expect(accountChanged(account(), { ok: true, email: "x@y.z", team: null })).toBe("Signed in as x@y.z: work used a@b.c before, and now uses x@y.z.");
  });

  it("is quiet when it is the same, or when either side is unknown", () => {
    expect(accountChanged(account(), { ok: true, email: "a@b.c", team: null })).toBeNull();
    expect(accountChanged(account(), { ok: true, email: null, team: null })).toBeNull();
    expect(accountChanged(account({ email: null }), { ok: true, email: "x@y.z", team: null })).toBeNull();
    expect(accountChanged(null, { ok: true, email: "x@y.z", team: null })).toBeNull();
  });
});

describe("loginEnded", () => {
  it("is what the host says ended it", () => {
    expect(loginEnded({ state: "failed", error: "access_denied" }, null, null)).toBe("access_denied");
    expect(loginEnded(undefined, new ApiError(404, "This login is over, start again", {}), "mac")).toBe("This login is over, start again");
  });

  it("ignores a poll that did not get through: the login may still wait for the address being copied", () => {
    expect(loginEnded({ state: "waiting" }, new ApiError(502, "peer unreachable", {}), "mac")).toBeNull();
    expect(loginEnded(undefined, new TypeError("Failed to fetch"), null)).toBeNull();
    expect(loginEnded({ state: "waiting" }, null, null)).toBeNull();
    expect(loginEnded({ state: "signed-in", result: { ok: true, email: null, team: null } }, null, null)).toBeNull();
  });

  it("takes an older peer's catch-all 404 for no login there", () => {
    expect(loginEnded(undefined, new ApiError(404, "not found", { error: "not found" }), "mac")).toBe("mac runs an older Mojito, update it to log in to DigitalOcean there");
  });
});

describe("the new account's draft", () => {
  it("comes back to the same host for 10 minutes", () => {
    const raw = writeDoctlDraft("mac", "team", 1_000);
    expect(readDoctlDraft(raw, "mac", 1_000 + 9 * 60_000)).toBe("team");
    expect(readDoctlDraft(raw, "mac", 1_000 + 10 * 60_000)).toBeNull();
    expect(readDoctlDraft(raw, null, 1_000)).toBeNull();
  });

  it("survives garbage", () => {
    expect(readDoctlDraft(null, null, 0)).toBeNull();
    expect(readDoctlDraft("{", null, 0)).toBeNull();
    expect(readDoctlDraft('{"host":null,"at":0,"name":7}', null, 0)).toBeNull();
  });
});
