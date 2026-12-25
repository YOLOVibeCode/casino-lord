import { describe, expect, it } from "vitest";
import {
  isValidPlayerColor,
  PLAYER_COLOR_NAMES,
  PLAYER_COLORS,
  validatePlayerName,
} from "./player-colors.js";

describe("player-colors", () => {
  it("has 12 colours", () => {
    expect(PLAYER_COLORS).toHaveLength(12);
  });

  it("validates palette membership", () => {
    expect(isValidPlayerColor(PLAYER_COLORS[0]!)).toBe(true);
    expect(isValidPlayerColor("#000000")).toBe(false);
  });

  it("validates player names", () => {
    expect(validatePlayerName("  Ana  ")).toEqual({ ok: true, name: "Ana" });
    expect(validatePlayerName("A").ok).toBe(false);
    expect(validatePlayerName("<script>").ok).toBe(false);
  });
});

describe("PLAYER_COLOR_NAMES", () => {
  it("names every palette colour, each name once", () => {
    const names = PLAYER_COLORS.map((c) => PLAYER_COLOR_NAMES[c]);
    expect(names.every(Boolean)).toBe(true);
    expect(new Set(names).size).toBe(PLAYER_COLORS.length);
    expect(PLAYER_COLOR_NAMES["#1E88E5"]).toBe("Blue");
    expect(PLAYER_COLOR_NAMES["#FB8C00"]).toBe("Orange");
  });
});
