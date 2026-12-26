import jsQR from "jsqr";
import QRCode from "qrcode";
import { describe, expect, it } from "vitest";
import { QR_QUIET_ZONE, qrPath } from "./qr.js";

/** The dark cells a path draws, read back from its `M x y h w v1 h-w z` rectangles. */
function cellsOf(d: string): Set<string> {
  const cells = new Set<string>();
  for (const m of d.matchAll(/M(\d+) (\d+)h(\d+)v1h-\3z/g)) {
    const [x, y, w] = [Number(m[1]), Number(m[2]), Number(m[3])];
    for (let i = 0; i < w; i++) cells.add(`${x + i},${y}`);
  }
  return cells;
}

/** Paint the path's cells into an RGBA image, `scale` pixels per module, like a screen. */
function rasterize(size: number, cells: Set<string>, scale = 4): Uint8ClampedArray {
  const px = size * scale;
  const rgba = new Uint8ClampedArray(px * px * 4).fill(255);
  for (const key of cells) {
    const [cx, cy] = key.split(",").map(Number) as [number, number];
    for (let y = cy * scale; y < (cy + 1) * scale; y++) {
      for (let x = cx * scale; x < (cx + 1) * scale; x++) {
        const i = (y * px + x) * 4;
        rgba[i] = rgba[i + 1] = rgba[i + 2] = 0;
      }
    }
  }
  return rgba;
}

describe("qrPath", () => {
  const url = "https://casinonight.app/play/ABCD23";

  it("draws exactly the library's dark modules, inside a quiet zone", () => {
    const { size, d } = qrPath(url);
    const { modules } = QRCode.create(url, { errorCorrectionLevel: "M" });
    expect(size).toBe(modules.size + QR_QUIET_ZONE * 2);
    const cells = cellsOf(d);
    let dark = 0;
    for (let y = 0; y < modules.size; y++) {
      for (let x = 0; x < modules.size; x++) {
        const on = modules.data[y * modules.size + x] === 1;
        if (on) dark++;
        expect(cells.has(`${x + QR_QUIET_ZONE},${y + QR_QUIET_ZONE}`)).toBe(on);
      }
    }
    expect(cells.size).toBe(dark);
  });

  it("scans back to the same link", () => {
    for (const link of [url, "http://192.168.1.20:4410/dealer/ABCD23?t=a%2Fb%3Dc"]) {
      const { size, d } = qrPath(link);
      const scale = 4;
      const decoded = jsQR(rasterize(size, cellsOf(d), scale), size * scale, size * scale);
      expect(decoded?.data).toBe(link);
    }
  });
});
