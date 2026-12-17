import { describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { applyEvent } from "@/hooks/useEvents";
import { qk, touchKeysMutationKey } from "@/lib/queryKeys";

describe("settings.updated while touch keys writes are queued (RIC-659)", () => {
  it("leaves the settings alone: a refetch could show an older order and be the next move's base", async () => {
    const qc = new QueryClient();
    qc.setQueryData(qk.settings, { touchKeys: null });
    let release: (() => void) | null = null;
    const write = qc.getMutationCache().build(qc, {
      mutationKey: touchKeysMutationKey,
      mutationFn: () => new Promise<void>((r) => (release = r)),
    });
    const done = write.execute(undefined);
    applyEvent(qc, { type: "settings.updated" });
    expect(qc.getQueryState(qk.settings)?.isInvalidated).toBe(false);
    await vi.waitFor(() => expect(release).not.toBeNull());
    release!();
    await done;
    applyEvent(qc, { type: "settings.updated" });
    expect(qc.getQueryState(qk.settings)?.isInvalidated).toBe(true);
  });
});
