import { describe, expect, it } from "vitest";
import { layoutCallout } from "./callout-layout.js";

const lines = (width: number, height: number) => {
  const byLine = new Map<number, string[]>();
  for (const { text, y } of layoutCallout("NO MORE BETS", width, height).words) {
    byLine.set(y, [...(byLine.get(y) ?? []), text]);
  }
  return [...byLine.values()].map((words) => words.join(" "));
};

describe("layoutCallout", () => {
  it("says it on one line on a board, and on two on a phone held upright", () => {
    expect(lines(1920, 1080)).toEqual(["NO MORE BETS"]);
    expect(lines(844, 390)).toEqual(["NO MORE BETS"]);
    expect(lines(390, 844)).toEqual(["NO MORE", "BETS"]);
  });

  it.each([
    [1920, 1080],
    [1080, 1920],
    [844, 390],
    [360, 640],
    [2560, 1080],
  ])("fits a %d by %d screen and is big on it", (width, height) => {
    const { words, band, fontSize } = layoutCallout("NO MORE BETS", width, height);
    for (const word of words) {
      expect(word.x - word.width / 2).toBeGreaterThan(0);
      expect(word.x + word.width / 2).toBeLessThan(width);
      expect(word.y - fontSize / 2).toBeGreaterThan(band.top);
      expect(word.y + fontSize / 2).toBeLessThan(band.top + band.height);
    }
    expect(fontSize).toBeGreaterThan(Math.min(width, height) * 0.13);
  });

  it("is exactly twice as big on a 4K board as on 1080p", () => {
    const hd = layoutCallout("NO MORE BETS", 1920, 1080);
    const uhd = layoutCallout("NO MORE BETS", 3840, 2160);
    expect(uhd.fontSize).toBeCloseTo(hd.fontSize * 2);
    expect(uhd.band.height).toBeCloseTo(hd.band.height * 2);
    uhd.words.forEach((word, i) => expect(word.x).toBeCloseTo(hd.words[i]!.x * 2));
  });

  it("takes any text a dealer gives it", () => {
    expect(layoutCallout("", 1920, 1080).words).toEqual([]);
    expect(layoutCallout("  last   call ", 390, 844).words.map((w) => w.text)).toEqual([
      "last",
      "call",
    ]);
  });
});
