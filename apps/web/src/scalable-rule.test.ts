/**
 * Scalable graphics, hard rule (AGENTS.md → "Scalable graphics").
 *
 * 1. Every graphic is SVG: no raster images, no <canvas>, no emoji or pictographic
 *    Unicode used as an icon. Text stays text (fonts are vector).
 * 2. Every visible size comes from the screen or its box: no fixed px except hairlines
 *    (≤ 2px) and px floors inside max() or as clamp()'s first argument.
 *
 * The only raster files allowed are the home-screen PNGs that iOS and Android require,
 * each rendered from an SVG master, and Playwright's visual-regression baselines.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const BASELINE_FILE = join(ROOT, "apps/web/src/scalable-rule.baseline.json");

/** Home-screen icons → the SVG master each one is rendered from (`pnpm icons`). */
const RASTER_ALLOWED: Record<string, string> = {
  "apps/web/public/icon-192.png": "apps/web/public/icon.svg",
  "apps/web/public/icon-512.png": "apps/web/public/icon.svg",
  "apps/web/public/icon-512-maskable.png": "apps/web/public/icon-maskable.svg",
};

const RASTER_FILE = /\.(png|jpe?g|gif|webp|avif|bmp|ico|tiff?)$/i;
const SNAPSHOT = /^e2e\/.*-snapshots\//;
const SOURCE = /^(apps\/web\/src|packages\/[^/]+\/src)\/.*\.(tsx?|css)$/;
const TEST_FILE = /\.test\.tsx?$/;

/** Emoji and pictographic symbols: arrows, technical, dingbats, shapes, suits, emoji. */
const PICTOGRAPHIC =
  /[\u2190-\u21FF\u2300-\u23FF\u2460-\u27BF\u2900-\u297F\u2B00-\u2BFF\u2139\u2298\uFE0F]|[\u{1F000}-\u{1FAFF}]/gu;

const TS_RULES: Array<[RegExp, string]> = [
  [/<img\b/g, "<img> — draw it with an SVG component"],
  [/<canvas\b/g, "<canvas> — draw it with SVG"],
  [/\bgetContext\s*\(/g, "canvas getContext()"],
  [/\btoDataURL\s*\(/g, "raster data URL"],
  [/\bnew Image\s*\(/g, "raster Image()"],
  [/\bcreateImageBitmap\b/g, "createImageBitmap"],
  [/["'`][^"'`\n]*\.(png|jpe?g|gif|webp|avif)\b/gi, "raster image path"],
  [
    /<svg\b[^>]*?\s(width|height)=(?!["']?(100%|1em)["'])/g,
    "<svg> with a fixed width/height attribute — size it in CSS",
  ],
  [
    /style=\{\{[^}]*\b(width|height|fontSize|minWidth|minHeight|maxWidth|maxHeight|top|left|right|bottom|gap|padding|margin|inset)\s*:\s*-?\d/g,
    "numeric (px) size in an inline style",
  ],
];

export interface Violation {
  file: string;
  line: number;
  kind: string;
  text: string;
}

function repoFiles(): string[] {
  const out = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  return out.split("\n").filter((f) => f && !f.startsWith(".claude/") && existsSync(join(ROOT, f)));
}

/** Blank out comments but keep every newline, so indexes still map to line numbers. */
export function stripComments(text: string, css: boolean): string {
  let out = text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
  if (!css) out = out.replace(/(^|[^:"'`\w\\])\/\/[^\n]*/g, "$1");
  return out;
}

function lineOf(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i += 1) if (text.charCodeAt(i) === 10) line += 1;
  return line;
}

function lineText(text: string, line: number): string {
  return (text.split("\n")[line - 1] ?? "").trim().slice(0, 120);
}

/** px tokens a declaration value may not use: > 2px and not a floor in max()/clamp(). */
export function forbiddenPx(value: string): string[] {
  const bad: string[] = [];
  const stack: Array<{ fn: string; arg: number }> = [];
  let i = 0;
  while (i < value.length) {
    const ch = value[i]!;
    const fn = /^([a-z-]+)\(/i.exec(value.slice(i));
    if (fn) {
      stack.push({ fn: fn[1]!.toLowerCase(), arg: 0 });
      i += fn[0].length;
      continue;
    }
    if (ch === "(") {
      stack.push({ fn: "", arg: 0 });
      i += 1;
      continue;
    }
    if (ch === ")") {
      stack.pop();
      i += 1;
      continue;
    }
    if (ch === "," && stack.length) {
      stack[stack.length - 1]!.arg += 1;
      i += 1;
      continue;
    }
    const px = /^(-?\d*\.?\d+)px\b/.exec(value.slice(i));
    if (px && !/[\w.-]/.test(value[i - 1] ?? " ")) {
      const n = Math.abs(Number(px[1]));
      const isFloor = stack.some((s) => s.fn === "max" || (s.fn === "clamp" && s.arg === 0));
      if (n > 2 && !isFloor) bad.push(px[0]);
      i += px[0].length;
      continue;
    }
    i += 1;
  }
  return bad;
}

function scanCss(file: string, raw: string): Violation[] {
  const found: Violation[] = [];
  const text = stripComments(raw, true)
    .replace(/@(media|container|supports)[^{]*\{/g, (m) => m.replace(/[^\n{]/g, " "))
    // @property registers a type; its initial-value must be absolute and is never a size.
    .replace(/@property[^{]*\{[^}]*\}/g, (m) => m.replace(/[^\n]/g, " "));
  for (const m of text.matchAll(/([a-z-]+)\s*:\s*([^;{}]+)/gi)) {
    const prop = m[1]!.toLowerCase();
    const value = m[2]!;
    const line = lineOf(text, m.index ?? 0);
    for (const px of forbiddenPx(value)) {
      found.push({ file, line, kind: `fixed ${px} on ${prop}`, text: lineText(raw, line) });
    }
    if (
      /url\(/i.test(value) &&
      !/data:image\/svg\+xml/i.test(value) &&
      !/\.svg\b/i.test(value) &&
      !/^\s*#/.test(value.replace(/^.*url\(\s*["']?/i, ""))
    ) {
      found.push({ file, line, kind: "raster url() — use SVG", text: lineText(raw, line) });
    }
  }
  return found;
}

function scanPictographic(file: string, raw: string, css: boolean): Violation[] {
  const text = stripComments(raw, css);
  const found: Violation[] = [];
  for (const m of text.matchAll(PICTOGRAPHIC)) {
    const line = lineOf(text, m.index ?? 0);
    const cp = m[0].codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0");
    found.push({
      file,
      line,
      kind: `symbol U+${cp} used as text — use an SVG icon`,
      text: lineText(raw, line),
    });
  }
  return found;
}

function scanTs(file: string, raw: string): Violation[] {
  const text = stripComments(raw, false);
  const found: Violation[] = [];
  for (const [re, kind] of TS_RULES) {
    for (const m of text.matchAll(re)) {
      const line = lineOf(text, m.index ?? 0);
      found.push({ file, line, kind, text: lineText(raw, line) });
    }
  }
  for (const m of text.matchAll(/["'`]\s*(-?\d*\.?\d+)px\b/g)) {
    if (Math.abs(Number(m[1])) <= 2) continue;
    const line = lineOf(text, m.index ?? 0);
    found.push({ file, line, kind: "px size in a string", text: lineText(raw, line) });
  }
  return found;
}

export function collectViolations(): Violation[] {
  const files = repoFiles();
  const found: Violation[] = [];
  for (const file of files) {
    if (RASTER_FILE.test(file) && !SNAPSHOT.test(file)) {
      const master = RASTER_ALLOWED[file];
      if (!master) {
        found.push({ file, line: 0, kind: "raster image file", text: "" });
      } else if (!existsSync(join(ROOT, master))) {
        found.push({
          file,
          line: 0,
          kind: `home-screen PNG without its SVG master ${master}`,
          text: "",
        });
      }
      continue;
    }
    if (!SOURCE.test(file) || TEST_FILE.test(file)) continue;
    const raw = readFileSync(join(ROOT, file), "utf8");
    const css = file.endsWith(".css");
    found.push(...scanPictographic(file, raw, css));
    found.push(...(css ? scanCss(file, raw) : scanTs(file, raw)));
  }
  return found;
}

function keyOf(v: Violation): string {
  return `${v.file} :: ${v.kind}`;
}

function countByKey(list: Violation[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const v of list) counts[keyOf(v)] = (counts[keyOf(v)] ?? 0) + 1;
  return counts;
}

describe("scalable graphics rule", () => {
  it("strips comments without moving lines", () => {
    expect(stripComments("a /* x\ny */ b // c\nhttps://x", false).split("\n")).toHaveLength(3);
    expect(stripComments("const u = 'https://x';", false)).toContain("https://x");
  });

  it("allows hairlines and px floors only", () => {
    expect(forbiddenPx("1px solid red")).toEqual([]);
    expect(forbiddenPx("max(44px, 2.75rem)")).toEqual([]);
    expect(forbiddenPx("clamp(14px, 2vmin, 3rem)")).toEqual([]);
    expect(forbiddenPx("clamp(1rem, 2vmin, 24px)")).toEqual(["24px"]);
    expect(forbiddenPx("min(480px, 92vw)")).toEqual(["480px"]);
    expect(forbiddenPx("calc(100% - 16px)")).toEqual(["16px"]);
    expect(forbiddenPx("0 4px 12px rgba(0,0,0,.4)")).toEqual(["4px", "12px"]);
  });

  it("has no violations beyond the shrinking baseline", () => {
    const found = collectViolations();
    const counts = countByKey(found);

    if (process.env.UPDATE_SCALABLE_BASELINE) {
      if (found.length === 0) rmSync(BASELINE_FILE, { force: true });
      else writeFileSync(BASELINE_FILE, `${JSON.stringify(counts, null, 2)}\n`);
      return;
    }

    const baseline: Record<string, number> = existsSync(BASELINE_FILE)
      ? (JSON.parse(readFileSync(BASELINE_FILE, "utf8")) as Record<string, number>)
      : {};

    const fresh = found.filter((v) => (counts[keyOf(v)] ?? 0) > (baseline[keyOf(v)] ?? 0));
    const report = fresh.map((v) => `${v.file}:${v.line} ${v.kind}\n    ${v.text}`).join("\n");
    expect(fresh.length, `New scalable-rule violations:\n${report}`).toBe(0);

    const stale = Object.entries(baseline)
      .filter(([key, n]) => (counts[key] ?? 0) < n)
      .map(([key]) => key);
    expect(
      stale,
      "Fixed violations are still in the baseline — run UPDATE_SCALABLE_BASELINE=1 pnpm vitest run apps/web/src/scalable-rule.test.ts",
    ).toEqual([]);
  });
});
