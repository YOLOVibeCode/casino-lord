import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));

/** Token values of one theme block, by name. Only hex colours are read. */
function themeTokens(css: string, selector: RegExp): Record<string, string> {
  const block = selector.exec(css)?.[1] ?? "";
  const tokens: Record<string, string> = {};
  for (const m of block.matchAll(/(--[a-z0-9-]+):\s*(#[0-9a-f]{6})\b/gi)) {
    tokens[m[1]!] = m[2]!.toLowerCase();
  }
  return tokens;
}

function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const THEMES: Array<[string, string, RegExp]> = [
  ["table-felt", "tokens.css", /:root,\s*\[data-theme="table-felt"\]\s*\{([^}]*)\}/],
  ["midnight", "themes/midnight.css", /\[data-theme="midnight"\]\s*\{([^}]*)\}/],
  ["crimson", "themes/crimson.css", /\[data-theme="crimson"\]\s*\{([^}]*)\}/],
  ["high-contrast", "themes/high-contrast.css", /\[data-theme="high-contrast"\]\s*\{([^}]*)\}/],
];

/** [foreground, background, minimum ratio, why]. */
const PAIRS: Array<[string, string, number, string]> = [
  ["--text-primary", "--panel-bg", 7, "board and panel text"],
  ["--text-primary", "--panel-raised", 7, "text on raised panels and buttons"],
  ["--text-primary", "--felt-top", 4.5, "text straight on the felt"],
  ["--text-primary", "--felt-bottom", 4.5, "text straight on the felt"],
  ["--text-secondary", "--panel-bg", 4.5, "secondary text, never faded"],
  ["--text-secondary", "--felt-top", 4.5, "secondary text on the felt"],
  ["--gold-accent", "--panel-bg", 4.5, "gold labels and links on panels"],
  ["--gold-accent", "--felt-top", 3, "large gold titles on the felt"],
  ["--text-primary", "--color-player", 3, "PLAYER label on its colour"],
  ["--text-primary", "--color-banker", 3, "BANKER label on its colour"],
  ["--text-primary", "--color-tie", 3, "TIE label on its colour"],
  ["--text-primary", "--color-red", 3, "red pocket number"],
  ["--text-primary", "--color-black", 7, "black pocket number"],
  ["--text-primary", "--color-green", 3, "zero pocket number"],
  ["--text-primary", "--color-win", 3, "WIN badge"],
  ["--text-primary", "--color-lose", 3, "LOSE badge"],
  ["--text-primary", "--color-push", 3, "PUSH badge"],
  ["--color-black-ring", "--panel-bg", 3, "ring that makes black discs visible"],
  ["--suit-red-on-dark", "--panel-bg", 4.5, "red suits in card text on panels"],
  ["--suit-red-on-dark", "--panel-raised", 4.5, "red suits in card text on buttons"],
  ["--disabled-fg", "--disabled-bg", 3, "disabled controls stay readable"],
];

const REQUIRED = [...new Set(PAIRS.flatMap(([a, b]) => [a, b]))];

describe("theme contrast", () => {
  it("computes WCAG contrast", () => {
    expect(contrast("#ffffff", "#000000")).toBeCloseTo(21, 0);
    expect(contrast("#777777", "#777777")).toBeCloseTo(1, 5);
  });

  for (const [name, file, selector] of THEMES) {
    describe(name, () => {
      const tokens = themeTokens(readFileSync(join(here, file), "utf8"), selector);

      it("defines every colour token as a solid hex value", () => {
        expect(REQUIRED.filter((t) => !tokens[t])).toEqual([]);
      });

      for (const [fg, bg, min, why] of PAIRS) {
        it(`${fg} on ${bg} ≥ ${min}:1 (${why})`, () => {
          const ratio = contrast(tokens[fg]!, tokens[bg]!);
          expect(
            ratio,
            `${tokens[fg]} on ${tokens[bg]} is ${ratio.toFixed(2)}:1`,
          ).toBeGreaterThanOrEqual(min);
        });
      }
    });
  }
});
