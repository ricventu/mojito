import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { THEME_COLORS, THEME_KEY } from "@/lib/theme";

// The palette of index.css, held to what DESIGN.md promises: text keeps 4.5:1 on every ground it
// stands on, focus 3:1, in both themes.
const root = join(__dirname, "..");
const css = readFileSync(join(root, "src/index.css"), "utf8");

type Rgb = [number, number, number];
type Tokens = Record<string, Rgb>;

/** oklch to gamma-encoded sRGB, clipped. */
function srgb(l: number, c: number, h: number): Rgb {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const x = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const y = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const z = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const encode = (v: number) => {
    const u = Math.min(1, Math.max(0, v));
    return u <= 0.0031308 ? 12.92 * u : 1.055 * u ** (1 / 2.4) - 0.055;
  };
  return [
    encode(4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z),
    encode(-1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z),
    encode(-0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z),
  ];
}

/** A block's opaque tokens; the hairlines, white at some alpha, carry no text. */
function tokens(block: RegExp): Tokens {
  const body = block.exec(css)?.[1] ?? "";
  return Object.fromEntries(
    [...body.matchAll(/--([\w-]+):\s*oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)/g)].map((m) => [m[1], srgb(Number(m[2]), Number(m[3]), Number(m[4]))]),
  );
}

const mix = (over: Rgb, under: Rgb, alpha: number) => over.map((v, i) => v * alpha + under[i]! * (1 - alpha)) as Rgb;

function contrast(a: Rgb, b: Rgb): number {
  const luminance = (c: Rgb) => {
    const [r, g, bl] = c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as Rgb;
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const light = tokens(/:root \{([\s\S]*?)\n\}/);
const dark = { ...light, ...tokens(/\n\.dark \{([\s\S]*?)\n\}/) };

const TEXT = ["foreground", "muted-foreground", "link", "success", "info", "warning", "danger", "destructive"];
const GROUNDS = ["background", "card", "popover", "muted", "selection", "rail"];

describe.each([
  // `pill` is the status pill's tint (StatusBadge), `ring` the focus ring's strength (`--focus`).
  { name: "light", t: light, pill: 0.15, ring: 1 },
  { name: "dark", t: dark, pill: 0.25, ring: 0.6 },
])("the $name theme", ({ t, pill, ring }) => {
  it("keeps text at 4.5:1 on every ground", () => {
    const low = GROUNDS.flatMap((g) => TEXT.map((f) => ({ pair: `${f} on ${g}`, ratio: contrast(t[f]!, t[g]!) }))).filter((p) => !(p.ratio >= 4.5));
    expect(low).toEqual([]);
  });

  it("keeps text at 4.5:1 on fills and tints", () => {
    const pairs = [
      { pair: "primary button", ratio: contrast(t["primary-foreground"]!, t.primary!) },
      { pair: "Needs you", ratio: contrast(t["attention-foreground"]!, t.attention!) },
      ...["background", "card"].flatMap((g) => [
        ...["review", "progress"].map((s) => ({ pair: `${s} on ${g}`, ratio: contrast(t[s]!, mix(t[`${s}-fill`]!, t[g]!, pill)) })),
        ...["success", "info", "danger"].map((s) => ({ pair: `${s} tint on ${g}`, ratio: contrast(t[s]!, mix(t[s]!, t[g]!, 0.1)) })),
      ]),
    ];
    expect(pairs.filter((p) => !(p.ratio >= 4.5))).toEqual([]);
  });

  it("keeps the focus ring at 3:1", () => {
    for (const g of ["background", "card"]) expect(contrast(mix(t.ring!, t[g]!, ring), t[g]!), g).toBeGreaterThanOrEqual(3);
  });
});

describe("the working dot", () => {
  it("stands out at 3:1 in both themes", () => {
    for (const g of ["background", "selection"]) {
      expect(contrast(light["success-dot"]!, light[g]!), `light ${g}`).toBeGreaterThanOrEqual(3);
      // The dark one is the text green itself.
      expect(contrast(dark.success!, dark[g]!), `dark ${g}`).toBeGreaterThanOrEqual(3);
    }
  });
});

describe("the theme outside the tokens", () => {
  it("names the page's grey to the browser", () => {
    const hex = (c: Rgb) => `#${c.map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("")}`;
    expect(THEME_COLORS).toEqual({ light: hex(light.background!), dark: hex(dark.background!) });
  });

  it("tells the browser which theme its own parts are in", () => {
    expect(css).toMatch(/:root \{[\s\S]*?color-scheme: light;/);
    expect(css).toMatch(/\n\.dark \{[\s\S]*?color-scheme: dark;/);
  });

  it("applies a light preference before the first paint", () => {
    expect(readFileSync(join(root, "index.html"), "utf8")).toContain(`localStorage.getItem("${THEME_KEY}") === "light"`);
  });

  // shadcn ships `ring-ring/50`, too faint on a light page: a re-added component must be moved to `ring-focus`.
  it("draws focus with the focus token", () => {
    const files = readdirSync(join(root, "src"), { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx"));
    expect(files.filter((f) => readFileSync(join(root, "src", f), "utf8").includes("ring-ring/50"))).toEqual([]);
  });
});
