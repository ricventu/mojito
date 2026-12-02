import { describe, expect, it } from "vitest";
import { confirmTap } from "../../src/lib/confirmTap";

describe("confirmTap", () => {
  it("arms on the first tap, ignores a double-click's second, confirms a later one", () => {
    expect(confirmTap(null, 1000)).toBe("arm");
    expect(confirmTap(1000, 1150)).toBe("ignore");
    expect(confirmTap(1000, 1299)).toBe("ignore");
    expect(confirmTap(1000, 1300)).toBe("confirm");
    expect(confirmTap(1000, 1400)).toBe("confirm");
  });
});
