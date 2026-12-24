import { describe, expect, it } from "vitest";
import { bottomInset } from "./bottom-inset.js";

const phone = { width: 390, height: 844 };

describe("bottomInset", () => {
  it("is the distance from the highest bottom bar to the bottom of the screen", () => {
    expect(bottomInset([{ top: 700, width: 390 }], phone)).toBe(144);
    expect(
      bottomInset(
        [
          { top: 760, width: 390 },
          { top: 600.4, width: 390 },
        ],
        phone,
      ),
    ).toBe(244);
  });

  it("skips side columns, which are not bottom bars", () => {
    const landscape = { width: 844, height: 390 };
    expect(
      bottomInset(
        [
          { top: 40, width: 320 },
          { top: 330, width: 844 },
        ],
        landscape,
      ),
    ).toBe(60);
  });

  it("is zero with no bars", () => {
    expect(bottomInset([], phone)).toBe(0);
  });
});
