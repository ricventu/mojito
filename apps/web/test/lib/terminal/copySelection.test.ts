import { describe, it, expect, vi } from "vitest";
import { copyText, echoFilter, osc52Text } from "@/lib/terminal/copySelection";

describe("copyText", () => {
  it("writes through the async clipboard when there is one", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const execCopy = vi.fn();
    expect(await copyText("hello", { clipboard: { writeText }, execCopy })).toBe(true);
    expect(writeText).toHaveBeenCalledWith("hello");
    expect(execCopy).not.toHaveBeenCalled();
  });

  it("falls back to execCommand outside a secure context", async () => {
    const execCopy = vi.fn().mockReturnValue(true);
    expect(await copyText("hello", { execCopy })).toBe(true);
    expect(execCopy).toHaveBeenCalledWith("hello");
  });

  it("falls back to execCommand when the async clipboard refuses", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("NotAllowedError"));
    const execCopy = vi.fn().mockReturnValue(true);
    expect(await copyText("hello", { clipboard: { writeText }, execCopy })).toBe(true);
    expect(execCopy).toHaveBeenCalledWith("hello");
  });

  it("reports a copy that neither path managed", async () => {
    expect(await copyText("hello", { execCopy: () => false })).toBe(false);
  });

  it("copies nothing for an empty selection", async () => {
    const execCopy = vi.fn();
    expect(await copyText("", { execCopy })).toBe(false);
    expect(execCopy).not.toHaveBeenCalled();
  });

  it("writes formatted text with its plain version beside it", async () => {
    const writeText = vi.fn(async () => {});
    const writeRich = vi.fn(async () => {});
    const execCopy = vi.fn(() => true);
    expect(await copyText("**a**", { clipboard: { writeText, writeRich }, execCopy }, "<b>a</b>")).toBe(true);
    expect(writeRich).toHaveBeenCalledWith("**a**", "<b>a</b>");
    expect(writeText).not.toHaveBeenCalled();
    expect(execCopy).not.toHaveBeenCalled();
  });

  it("falls back to execCommand with both versions, never to plain text alone", async () => {
    const writeText = vi.fn(async () => {});
    const execCopy = vi.fn(() => true);
    const refused = vi.fn(async () => {
      throw new Error("NotAllowedError");
    });
    expect(await copyText("**a**", { clipboard: { writeText, writeRich: refused }, execCopy }, "<b>a</b>")).toBe(true);
    expect(await copyText("**a**", { clipboard: { writeText }, execCopy }, "<b>a</b>")).toBe(true);
    expect(await copyText("**a**", { execCopy }, "<b>a</b>")).toBe(true);
    expect(execCopy.mock.calls).toEqual([["**a**", "<b>a</b>"], ["**a**", "<b>a</b>"], ["**a**", "<b>a</b>"]]);
    expect(writeText).not.toHaveBeenCalled();
  });
});

describe("osc52Text", () => {
  const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");

  it("decodes the clipboard payload claude sends", () => {
    expect(osc52Text(`c;${b64("hello")}`)).toBe("hello");
  });

  it("decodes UTF-8, not Latin-1", () => {
    expect(osc52Text(`c;${b64("perché → ✓")}`)).toBe("perché → ✓");
  });

  it("accepts an empty or multi-letter selection field", () => {
    expect(osc52Text(`;${b64("a")}`)).toBe("a");
    expect(osc52Text(`pc;${b64("b")}`)).toBe("b");
  });

  it("never answers a clipboard read query", () => {
    expect(osc52Text("c;?")).toBeNull();
  });

  it("ignores a payload that is not base64 or has no separator", () => {
    expect(osc52Text("c;not base64!")).toBeNull();
    expect(osc52Text("garbage")).toBeNull();
    expect(osc52Text("c;")).toBeNull();
  });
});

describe("echoFilter", () => {
  it("lets the first copy through and drops the same text right behind it", () => {
    const fresh = echoFilter(500);
    expect(fresh("hello", 1000)).toBe(true);
    expect(fresh("hello", 1050)).toBe(false);
  });

  it("lets the same text through again once the window has passed", () => {
    const fresh = echoFilter(500);
    expect(fresh("hello", 1000)).toBe(true);
    expect(fresh("hello", 1600)).toBe(true);
  });

  it("never drops a different text", () => {
    const fresh = echoFilter(500);
    expect(fresh("hello", 1000)).toBe(true);
    expect(fresh("world", 1010)).toBe(true);
  });
});
