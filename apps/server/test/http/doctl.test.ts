import { describe, expect, it, vi } from "vitest";
import type { DoctlAnswer } from "@mojito/shared";
import { DoctlError, type DoctlService } from "../../src/doctl/service";
import { setup } from "./setup";

const ID = "0123456789abcdef";
const RESULT = { ok: true as const, email: "a@b.c", team: null };

function withDoctl(answer: DoctlAnswer = { available: true, accounts: [] }) {
  const doctl = {
    list: vi.fn<DoctlService["list"]>(async () => answer),
    start: vi.fn<DoctlService["start"]>(async () => ({ id: ID, url: "https://cloud.example/v1/oauth/authorize?state=S" })),
    status: vi.fn<DoctlService["status"]>(() => ({ state: "waiting" as const })),
    finish: vi.fn<DoctlService["finish"]>(async () => RESULT),
  };
  return { ...setup({ doctl }), doctl };
}

describe("GET /api/doctl", () => {
  it("passes the accounts through", async () => {
    const ctx = withDoctl({ available: false, reason: "doctl is not installed" });
    const res = await ctx.req("/api/doctl");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ available: false, reason: "doctl is not installed" });
  });

  it("needs the token", async () => {
    expect((await withDoctl().app.request("/api/doctl")).status).toBe(401);
  });
});

describe("POST /api/doctl/logins", () => {
  it("starts a login, a fresh one, a new account's", async () => {
    const ctx = withDoctl();
    const res = await ctx.req("/api/doctl/logins", { method: "POST", json: { account: "work" } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: ID, url: "https://cloud.example/v1/oauth/authorize?state=S" });
    expect(ctx.doctl.start).toHaveBeenCalledWith("work", { fresh: undefined, isNew: undefined });
    await ctx.req("/api/doctl/logins", { method: "POST", json: { account: "team", fresh: true, new: true } });
    expect(ctx.doctl.start).toHaveBeenLastCalledWith("team", { fresh: true, isNew: true });
  });

  it("refuses a new account's name that is no plain one, before asking", async () => {
    const ctx = withDoctl();
    expect((await ctx.req("/api/doctl/logins", { method: "POST", json: { account: "My Team", new: true } })).status).toBe(400);
    expect((await ctx.req("/api/doctl/logins", { method: "POST", json: {} })).status).toBe(400);
    expect(ctx.doctl.start).not.toHaveBeenCalled();
  });

  it("answers a DoctlError with its status", async () => {
    const ctx = withDoctl();
    ctx.doctl.start.mockRejectedValueOnce(new DoctlError(409, 'There is already an account "work"'));
    const res = await ctx.req("/api/doctl/logins", { method: "POST", json: { account: "work", new: true } });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'There is already an account "work"' });
  });
});

describe("GET /api/doctl/logins/:id", () => {
  it("says where the login is", async () => {
    const ctx = withDoctl();
    ctx.doctl.status.mockReturnValueOnce({ state: "signed-in", result: RESULT });
    const res = await ctx.req(`/api/doctl/logins/${ID}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ state: "signed-in", result: RESULT });
  });

  it("answers 404 for a login that is over, 400 for an id that is none", async () => {
    const ctx = withDoctl();
    ctx.doctl.status.mockImplementationOnce(() => {
      throw new DoctlError(404, "This login is over, start again");
    });
    expect((await ctx.req(`/api/doctl/logins/${ID}`)).status).toBe(404);
    expect((await ctx.req("/api/doctl/logins/nope")).status).toBe(400);
  });
});

describe("POST /api/doctl/logins/:id/callback", () => {
  it("hands the address over as pasted", async () => {
    const ctx = withDoctl();
    const res = await ctx.req(`/api/doctl/logins/${ID}/callback`, { method: "POST", json: { address: " 127.0.0.1:1/callback?code=c&state=S\n" } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(RESULT);
    expect(ctx.doctl.finish).toHaveBeenCalledWith(ID, " 127.0.0.1:1/callback?code=c&state=S\n");
  });

  it("refuses an empty address and an id that is none, before asking", async () => {
    const ctx = withDoctl();
    expect((await ctx.req(`/api/doctl/logins/${ID}/callback`, { method: "POST", json: { address: "" } })).status).toBe(400);
    expect((await ctx.req("/api/doctl/logins/nope/callback", { method: "POST", json: { address: "x" } })).status).toBe(400);
    expect(ctx.doctl.finish).not.toHaveBeenCalled();
  });

  it("answers a DoctlError with its status", async () => {
    const ctx = withDoctl();
    ctx.doctl.finish.mockRejectedValueOnce(new DoctlError(400, "That is not the address DigitalOcean sent you to for this link"));
    const res = await ctx.req(`/api/doctl/logins/${ID}/callback`, { method: "POST", json: { address: "x" } });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "That is not the address DigitalOcean sent you to for this link" });
  });
});
