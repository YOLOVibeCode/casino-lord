// Renders the PNGs that other software requires from their SVG masters: the home-screen
// icons iOS and Android need, and the link-preview image social sites need (none of them
// accept SVG). The PNGs are never drawn inside the app; edit the .svg and run `pnpm icons`.
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const pub = (name) => fileURLToPath(new URL(`../apps/web/public/${name}`, import.meta.url));

const targets = [
  ["icon.svg", "icon-192.png", 192, 192],
  ["icon.svg", "icon-512.png", 512, 512],
  ["icon-maskable.svg", "icon-512-maskable.png", 512, 512],
  ["og-image.svg", "og-image.png", 1200, 630],
];

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const [master, out, width, height] of targets) {
  const svg = readFileSync(pub(master), "utf8");
  await page.setViewportSize({ width, height });
  await page.setContent(
    `<style>html,body{margin:0}svg{display:block;width:100vw;height:100vh}</style>${svg}`,
  );
  await page.screenshot({ path: pub(out), clip: { x: 0, y: 0, width, height } });
  console.log(`${out} ← ${master} (${width}×${height})`);
}
await browser.close();
