import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { openFeedback } from "./feedback.js";

describe("openFeedback", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("opens the Noctusoft form when its script has loaded", () => {
    const open = vi.fn();
    vi.stubGlobal("window", { NoctusoftFeedback: { open } });
    expect(openFeedback()).toBe(true);
    expect(open).toHaveBeenCalledOnce();
  });

  it("does nothing when the script is missing (offline or blocked)", () => {
    vi.stubGlobal("window", {});
    expect(openFeedback()).toBe(false);
  });

  it("loads the widget with its floating button hidden", () => {
    const html = readFileSync(fileURLToPath(new URL("../index.html", import.meta.url)), "utf8");
    const tag = html.match(/<script[^>]*feedback\/widget\.js[^>]*>/)?.[0] ?? "";
    expect(tag).toContain('data-hide-button="true"');
  });
});
