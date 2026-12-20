import { describe, expect, it } from "vitest";
import { cleanCode, cliError, otherAccount, parseLoginProfiles, parseLoginUrl, profileNames } from "../../src/aws/parse";

const b64 = (s: string) => Buffer.from(s).toString("base64");
const LINK = "https://eu-central-1.signin.aws.amazon.com/v1/authorize?response_type=code&state=S1&scope=openid&code_challenge=abc";
const OUT = `Browser will not be automatically opened.\nPlease visit the following URL:\n\n${LINK}\n\nEnter the authorization code displayed in your browser: `;

describe("parseLoginProfiles", () => {
  it("lists the profiles with a login session, in file order", () => {
    const config = [
      "# mine",
      "[default]",
      "region = us-east-1",
      "login_session = arn:aws:iam::123456789012:root",
      "",
      "[profile factorybook]",
      "login_session=arn:aws:sts::210987654321:assumed-role/Admin/me",
      '[profile "my dev"]',
      "; a comment",
      "login_session = arn:aws:iam::123456789012:user/bob",
      "region = eu-west-1 # home",
    ].join("\n");
    expect(parseLoginProfiles(config)).toEqual([
      { name: "default", account: "123456789012", identity: "root", region: "us-east-1" },
      { name: "factorybook", account: "210987654321", identity: "Admin/me", region: null },
      { name: "my dev", account: "123456789012", identity: "bob", region: "eu-west-1" },
    ]);
  });

  it("leaves out every other kind of section", () => {
    const config = ["[profile sso]", "sso_session = x", "[sso-session x]", "login_session = arn:aws:iam::1:root", "[services s]", "s3 =", "  login_session = no"].join("\n");
    expect(parseLoginProfiles(config)).toEqual([]);
    expect(parseLoginProfiles("")).toEqual([]);
  });

  it("reads a file with Windows line ends", () => {
    expect(parseLoginProfiles("[profile a]\r\nlogin_session = arn:aws:iam::123456789012:root\r\n").map((p) => [p.name, p.identity])).toEqual([["a", "root"]]);
  });

  it("keeps a profile whose session is no ARN, without an account", () => {
    expect(parseLoginProfiles("[default]\nlogin_session = odd")).toEqual([{ name: "default", account: null, identity: null, region: null }]);
  });
});

describe("profileNames", () => {
  it("finds every profile of both files, whatever its kind", () => {
    const config = ["[default]", "[profile sso]", "sso_session = x", "[sso-session corp]", '[profile "my dev"]', "[services s3]"].join("\n");
    const credentials = ["[default]", "aws_access_key_id = x", "[keys]", "aws_access_key_id = y"].join("\r\n");
    expect([...profileNames(config, credentials)].sort()).toEqual(["default", "keys", "my dev", "sso"]);
    expect(profileNames("", "").size).toBe(0);
  });
});

describe("parseLoginUrl", () => {
  it("finds the link once its line is complete", () => {
    expect(parseLoginUrl(OUT)).toBe(LINK);
    expect(parseLoginUrl(OUT.slice(0, OUT.indexOf("&scope")))).toBeNull();
  });

  it("takes https only", () => {
    expect(parseLoginUrl(OUT.replace("https:", "http:"))).toBeNull();
  });
});

describe("cleanCode", () => {
  const good = b64("state=S1&code=abc");

  it("accepts the code of this link, wrapped or without its padding", () => {
    expect(cleanCode(good, LINK)).toBe(good);
    expect(cleanCode(` ${good.slice(0, 9)}\n ${good.slice(9)}\n`, LINK)).toBe(good);
    expect(cleanCode(good.replace(/=+$/, ""), LINK)).toBe(good);
  });

  it.each(["", "hello", LINK, b64("state=S2&code=abc"), b64("state=S1"), `${good}\ny!`])("refuses %j", (raw) => {
    expect(cleanCode(raw, LINK)).toBeNull();
  });
});

describe("cliError", () => {
  it("keeps the CLI's words on one line", () => {
    expect(cliError("\naws: [ERROR]: Failed to decode the verification code.\n")).toBe("Failed to decode the verification code.");
    expect(cliError("")).toBe("aws login failed");
    expect(cliError("x".repeat(400))).toHaveLength(300);
  });
});

describe("otherAccount", () => {
  it("reads the question the CLI asks before changing a profile's account", () => {
    const asked = "\nProfile p is already configured to use session arn:A. Do you want to overwrite it to use arn:B instead? (y/n): ";
    expect(otherAccount(OUT + asked)).toEqual({ expected: "arn:A", got: "arn:B" });
    expect(otherAccount(OUT)).toBeNull();
  });
});
