import { describe, expect, it, vi } from "vitest";
import type { AwsAnswer } from "@mojito/shared";
import { AwsError, type AwsService } from "../../src/aws/service";
import { setup } from "./setup";

const ID = "0123456789abcdef";

function withAws(answer: AwsAnswer = { available: true, profiles: [] }) {
  const aws = {
    list: vi.fn<AwsService["list"]>(async () => answer),
    start: vi.fn<AwsService["start"]>(async () => ({ id: ID, url: "https://signin.example/v1/authorize?state=S" })),
    finish: vi.fn<AwsService["finish"]>(async () => ({ ok: true as const })),
  };
  return { ...setup({ aws }), aws };
}

describe("GET /api/aws", () => {
  it("passes the profiles through", async () => {
    const ctx = withAws({ available: false, reason: "The AWS CLI is not installed" });
    const res = await ctx.req("/api/aws");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ available: false, reason: "The AWS CLI is not installed" });
  });

  it("needs the token", async () => {
    expect((await withAws().app.request("/api/aws")).status).toBe(401);
  });
});

describe("POST /api/aws/logins", () => {
  it("starts a login", async () => {
    const ctx = withAws();
    const res = await ctx.req("/api/aws/logins", { method: "POST", json: { profile: "my dev" } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: ID, url: "https://signin.example/v1/authorize?state=S" });
    expect(ctx.aws.start).toHaveBeenCalledWith("my dev", { fresh: undefined, region: undefined });
    await ctx.req("/api/aws/logins", { method: "POST", json: { profile: "my dev", fresh: true } });
    expect(ctx.aws.start).toHaveBeenLastCalledWith("my dev", { fresh: true, region: undefined });
  });

  it("starts one for a new profile, which needs a plain name and a region", async () => {
    const ctx = withAws();
    expect((await ctx.req("/api/aws/logins", { method: "POST", json: { profile: "dev", region: "eu-west-1" } })).status).toBe(200);
    expect(ctx.aws.start).toHaveBeenCalledWith("dev", { fresh: undefined, region: "eu-west-1" });
    for (const json of [{ profile: "my dev", region: "eu-west-1" }, { profile: "dev", region: "" }]) {
      expect((await ctx.req("/api/aws/logins", { method: "POST", json })).status).toBe(400);
    }
    expect(ctx.aws.start).toHaveBeenCalledTimes(1);
  });

  it("wants a profile", async () => {
    const ctx = withAws();
    expect((await ctx.req("/api/aws/logins", { method: "POST", json: {} })).status).toBe(400);
    expect(ctx.aws.start).not.toHaveBeenCalled();
  });

  it("answers an AwsError with its status", async () => {
    const ctx = withAws();
    ctx.aws.start.mockRejectedValueOnce(new AwsError(404, 'no AWS login profile "x"'));
    const res = await ctx.req("/api/aws/logins", { method: "POST", json: { profile: "x" } });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'no AWS login profile "x"' });
  });
});

describe("POST /api/aws/logins/:id/code", () => {
  it("hands the code over as pasted", async () => {
    const ctx = withAws();
    const res = await ctx.req(`/api/aws/logins/${ID}/code`, { method: "POST", json: { code: " ab c\n" } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(ctx.aws.finish).toHaveBeenCalledWith(ID, " ab c\n");
  });

  it("refuses an empty code and an id that is none, before asking", async () => {
    const ctx = withAws();
    expect((await ctx.req(`/api/aws/logins/${ID}/code`, { method: "POST", json: { code: "" } })).status).toBe(400);
    expect((await ctx.req("/api/aws/logins/nope/code", { method: "POST", json: { code: "abc" } })).status).toBe(400);
    expect(ctx.aws.finish).not.toHaveBeenCalled();
  });

  it("answers an AwsError with its status", async () => {
    const ctx = withAws();
    ctx.aws.finish.mockRejectedValueOnce(new AwsError(409, "You signed in as arn:B"));
    const res = await ctx.req(`/api/aws/logins/${ID}/code`, { method: "POST", json: { code: "abc" } });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "You signed in as arn:B" });
  });
});
