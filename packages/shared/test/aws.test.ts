import { describe, expect, it } from "vitest";
import { isAwsRegion, isNewAwsProfileName } from "../src/aws";
import { AwsLoginBody } from "../src/awsSchemas";

describe("isNewAwsProfileName", () => {
  it.each(["default", "factorybook", "my.dev-2", "bob@acme", "a".repeat(64)])("takes %j", (name) => {
    expect(isNewAwsProfileName(name)).toBe(true);
  });

  it.each(["", "my dev", "-x", "a]b", "a\nb", 'a"b', "a/b", "perché", "a".repeat(65)])("refuses %j", (name) => {
    expect(isNewAwsProfileName(name)).toBe(false);
  });
});

describe("isAwsRegion", () => {
  it.each(["eu-central-1", "us-gov-west-1", "cn-north-1", "ap-southeast-4", "eusc-de-east-1"])("takes %j", (region) => {
    expect(isAwsRegion(region)).toBe(true);
  });

  it.each(["", "eu", "eu-central", "EU-central-1", "eu central 1", "eu-central-1.evil.com", "eu-central-1\n"])("refuses %j", (region) => {
    expect(isAwsRegion(region)).toBe(false);
  });
});

describe("AwsLoginBody", () => {
  it("holds a new profile to a plain name, a known one to nothing", () => {
    expect(AwsLoginBody.safeParse({ profile: "my dev" }).success).toBe(true);
    expect(AwsLoginBody.safeParse({ profile: "my dev", region: "eu-west-1" }).success).toBe(false);
    expect(AwsLoginBody.safeParse({ profile: "dev", region: "eu-west-1" }).success).toBe(true);
    expect(AwsLoginBody.safeParse({ profile: "dev", region: "west" }).success).toBe(false);
  });
});
