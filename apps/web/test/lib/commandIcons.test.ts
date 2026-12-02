import { COMMAND_ICONS } from "@mojito/shared";
import { Zap } from "lucide-react";
import { describe, expect, it } from "vitest";
import { COMMAND_ICON_COMPONENTS, commandIconComponent } from "../../src/lib/commandIcons";

describe("COMMAND_ICON_COMPONENTS", () => {
  it("has a component for every command icon", () => {
    for (const name of COMMAND_ICONS) expect(COMMAND_ICON_COMPONENTS[name], name).toBeTruthy();
    expect(Object.keys(COMMAND_ICON_COMPONENTS).sort()).toEqual([...COMMAND_ICONS].sort());
  });
});

describe("commandIconComponent", () => {
  it("answers a known icon's component, Zap for one this build lacks", () => {
    expect(commandIconComponent("rocket")).toBe(COMMAND_ICON_COMPONENTS.rocket);
    // A peer on another build can send an icon added or dropped since.
    expect(commandIconComponent("not-an-icon")).toBe(Zap);
    expect(commandIconComponent("constructor")).toBe(Zap);
  });
});
