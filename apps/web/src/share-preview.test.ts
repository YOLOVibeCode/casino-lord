import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/** A shared link to the app shows a title, a description and a picture. */
const webDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(join(webDir, "index.html"), "utf8");

function meta(key: string): string | undefined {
  const tag = [...html.matchAll(/<meta\b[^>]*>/g)]
    .map((m) => m[0].replace(/\s+/g, " "))
    .find((t) => t.includes(`property="${key}"`) || t.includes(`name="${key}"`));
  return tag?.match(/content="([^"]*)"/)?.[1];
}

describe("link preview (Open Graph)", () => {
  it("has a title, a description and a large picture", () => {
    expect(meta("og:title")).toMatch(/Casino Lord/);
    expect(meta("og:description")).toMatch(/no real money/);
    expect(meta("description")).toMatch(/no real money/);
    expect(meta("twitter:card")).toBe("summary_large_image");
  });

  it("points at a 1200×630 PNG the app serves, at an address crawlers can fetch", () => {
    const image = meta("og:image");
    expect(image).toBe("https://casinonight.app/og-image.png");
    const png = readFileSync(join(webDir, "public", new URL(image!).pathname));
    // PNG signature, then the IHDR chunk's width and height.
    expect(png.subarray(1, 4).toString("latin1")).toBe("PNG");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    expect(meta("og:image:width")).toBe("1200");
    expect(meta("og:image:height")).toBe("630");
  });
});
