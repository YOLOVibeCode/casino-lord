import { describe, expect, it } from "vitest";
import { contrastRatio, readableTextOn, relativeLuminance } from "./contrast.js";

describe("readableTextOn", () => {
  it("puts dark text on light chips and white text on dark ones", () => {
    expect(readableTextOn("#EDE6D6")).toBe("#111318");
    expect(readableTextOn("#D7263D")).toBe("#ffffff");
    expect(readableTextOn("#111")).toBe("#ffffff");
    expect(readableTextOn("#ffc940")).toBe("#111318");
  });

  it("keeps white for colours it cannot read", () => {
    expect(readableTextOn("var(--x)")).toBe("#ffffff");
  });

  it("measures contrast like WCAG", () => {
    expect(contrastRatio(relativeLuminance("#fff")!, relativeLuminance("#000")!)).toBeCloseTo(21);
  });
});
