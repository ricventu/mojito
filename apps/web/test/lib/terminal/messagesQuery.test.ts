import { onlineManager, QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { messagesQuery } from "@/lib/terminal/messages";

afterEach(() => {
  onlineManager.setOnline(true);
  vi.unstubAllGlobals();
});

describe("messagesQuery", () => {
  it("fails with the phone offline, so the screen can stand in, instead of waiting for a network", async () => {
    vi.stubGlobal("window", { location: { origin: "http://x" } });
    const fetched = vi.fn(async (_path: string, _init: RequestInit) => Promise.reject(new TypeError("Load failed")));
    vi.stubGlobal("fetch", fetched);
    onlineManager.setOnline(false);
    const observer = new QueryObserver(new QueryClient(), messagesQuery(null, "mj-a"));
    const stop = observer.subscribe(() => {});
    await vi.waitFor(() => expect(observer.getCurrentResult()).toMatchObject({ status: "error", fetchStatus: "idle" }));
    stop();
    // Nor does it wait for good on a connection that stalls.
    expect(fetched.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });
});
