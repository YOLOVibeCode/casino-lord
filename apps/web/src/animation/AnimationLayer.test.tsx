/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AnimationLayer, type ActiveSegment } from "./AnimationLayer.js";

function segment(
  style: ActiveSegment["style"],
  overrides: Partial<ActiveSegment> = {},
): ActiveSegment {
  return {
    id: `${style}-1`,
    style,
    color: "#D4AF37",
    intensity: 2,
    durationMs: 500,
    phase: "main",
    ...overrides,
  };
}

describe("AnimationLayer", () => {
  afterEach(() => cleanup());

  it("renders flash with style and phase attrs", () => {
    render(<AnimationLayer segments={[segment("flash")]} />);
    expect(screen.getByTestId("animation-layer")).toBeTruthy();
    expect(document.querySelector('[data-style="flash"][data-phase="main"]')).toBeTruthy();
  });

  it("renders burst as SVG, never a canvas", () => {
    render(<AnimationLayer segments={[segment("burst", { anchor: { x: 10, y: 10 } })]} />);
    expect(document.querySelector('svg[data-style="burst"]')).toBeTruthy();
    expect(document.querySelector("canvas")).toBeNull();
  });

  it("draws sparks in the overlay's own coordinates once it has a size", () => {
    const rect = vi
      .spyOn(Element.prototype, "getBoundingClientRect")
      .mockReturnValue({ width: 1920, height: 1080, top: 0, left: 0 } as DOMRect);
    try {
      render(
        <AnimationLayer
          segments={[
            segment("burst", { anchor: { x: 300, y: 400 } }),
            segment("particles", { id: "particles-1" }),
          ]}
        />,
      );
      const burst = document.querySelector('svg[data-style="burst"]')!;
      expect(burst.getAttribute("viewBox")).toBe("0 0 1920 1080");
      // Intensity 2: 40 discs, all starting at the anchor.
      const discs = burst.querySelectorAll("circle");
      expect(discs).toHaveLength(40);
      expect(discs[0]!.getAttribute("transform")).toBe("translate(300 400)");
      expect(document.querySelectorAll('svg[data-style="particles"] rect')).toHaveLength(40);
    } finally {
      rect.mockRestore();
    }
  });

  it("draws the callout as SVG in the overlay's own coordinates, words in front", () => {
    const rect = vi
      .spyOn(Element.prototype, "getBoundingClientRect")
      .mockReturnValue({ width: 1920, height: 1080, top: 0, left: 0 } as DOMRect);
    try {
      render(<AnimationLayer segments={[segment("callout", { text: "NO MORE BETS" })]} />);
      const callout = document.querySelector('svg[data-style="callout"]')!;
      expect(callout.getAttribute("viewBox")).toBe("0 0 1920 1080");
      const words = [...callout.querySelectorAll(".callout__text--face")];
      expect(words.map((word) => word.textContent)).toEqual(["NO", "MORE", "BETS"]);
      const chip = callout.querySelector(".callout__chip")!;
      const inFront = Node.DOCUMENT_POSITION_FOLLOWING;
      expect(chip.compareDocumentPosition(words[0]!) & inFront).toBeTruthy();
      expect(document.querySelector("canvas, img")).toBeNull();
    } finally {
      rect.mockRestore();
    }
  });

  it("renders sweep banner and particles", () => {
    render(
      <AnimationLayer
        segments={[
          segment("sweep"),
          segment("banner", { text: "PLAYER 9" }),
          segment("particles", { anchor: { x: 1, y: 1 } }),
        ]}
      />,
    );
    expect(document.querySelector('[data-style="sweep"]')).toBeTruthy();
    expect(document.querySelector('[data-style="banner"]')).toBeTruthy();
    expect(document.querySelector('[data-style="particles"]')).toBeTruthy();
    expect(screen.getByText("PLAYER 9")).toBeTruthy();
  });

  it("renders trail and dragon svg paths", () => {
    const path = [
      { x: 0, y: 0 },
      { x: 20, y: 10 },
    ];
    render(<AnimationLayer segments={[segment("trail", { path }), segment("dragon", { path })]} />);
    expect(document.querySelector('[data-style="trail"]')).toBeTruthy();
    expect(document.querySelector('[data-style="dragon"]')).toBeTruthy();
  });

  it("renders spin and chips segments", () => {
    render(
      <AnimationLayer
        segments={[
          segment("spin", { vars: { pocket: "17" } }),
          segment("chips", { anchor: { x: 100, y: 200 } }),
        ]}
      />,
    );
    expect(document.querySelector('[data-style="spin"][data-phase="main"]')).toBeTruthy();
    expect(document.querySelector('[data-style="chips"][data-phase="main"]')).toBeTruthy();
    expect(document.querySelectorAll("svg.animation-layer__chip").length).toBeGreaterThan(0);
  });

  it("renders shake marker and omits none", () => {
    render(<AnimationLayer segments={[segment("shake"), segment("none")]} />);
    expect(document.querySelector('[data-style="shake"]')).toBeTruthy();
    expect(document.querySelector('[data-style="none"]')).toBeNull();
  });
});
