import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const scaleCss = readFileSync(join(here, "scale.css"), "utf8");
const tokensCss = readFileSync(join(here, "tokens.css"), "utf8");

describe("TV board scale unit", () => {
  it("registers --u as an inherited length so it is computed once on the shell", () => {
    expect(scaleCss).toMatch(/@property --u\s*\{[^}]*syntax:\s*"<length>"[^}]*inherits:\s*true/);
  });

  it("scales to the screen, then to its own box where container units exist", () => {
    expect(scaleCss).toMatch(/\.display-shell\s*\{[^}]*--u:\s*1vmin/);
    expect(scaleCss).toMatch(
      /@supports \(width: 1cqmin\)\s*\{\s*\.display-shell\s*\{\s*--u:\s*1cqmin/,
    );
    expect(scaleCss).toMatch(/\.display-page,\s*\.solo__display\s*\{\s*container-type:\s*size/);
  });

  it("keeps the smallest board text at or above 2% of the short side", () => {
    const min = /--t-min:\s*calc\(var\(--u\) \* ([\d.]+)\)/.exec(scaleCss);
    expect(Number(min?.[1])).toBeGreaterThanOrEqual(2);
  });

  it("has no ceiling: every board size is a plain multiple of --u", () => {
    const block = /\.display-shell\s*\{([^}]*)\}/.exec(scaleCss)?.[1] ?? "";
    expect(block).not.toMatch(/\bmin\(|clamp\(/);
  });

  it("loads with the theme tokens, and the phone root size respects the reader's setting", () => {
    expect(tokensCss).toContain('@import "./scale.css";');
    expect(tokensCss).toMatch(/--font-size-base:\s*clamp\(1rem,/);
  });
});
