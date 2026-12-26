/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_BACCARAT_RULES } from "../../rules.js";
import { roadsFromTokens, stateWithRoadTokens } from "../test-helpers.js";
import { BeadPlate } from "./BeadPlate.js";
import { BigRoad } from "./BigRoad.js";
import { DerivedRoad } from "./DerivedRoad.js";
import { ROAD_MARGIN_COLS, roadColumns } from "./road-scroll.js";

describe("roadColumns", () => {
  it("draws the data until the box has been measured", () => {
    expect(roadColumns(0, 0)).toBe(1);
    expect(roadColumns(7, 0)).toBe(7);
  });

  it("fills the box with empty grid while the road fits", () => {
    expect(roadColumns(0, 20)).toBe(20);
    expect(roadColumns(3, 20)).toBe(20);
    expect(roadColumns(18, 20)).toBe(20);
  });

  it("keeps two empty columns after the newest once the road outgrows the box", () => {
    expect(ROAD_MARGIN_COLS).toBe(2);
    expect(roadColumns(19, 20)).toBe(21);
    expect(roadColumns(40, 20)).toBe(42);
  });
});

/**
 * jsdom lays nothing out, so the box is given a size: 200px wide, and every road SVG is
 * 10px a row tall, so 20 cells fit across.
 */
describe("roads fill their box", () => {
  const svgRect = SVGElement.prototype.getBoundingClientRect;

  beforeEach(() => {
    Object.defineProperty(HTMLElement.prototype, "clientWidth", {
      configurable: true,
      get() {
        return (this as HTMLElement).classList.contains("road-grid") ? 200 : 0;
      },
    });
    SVGElement.prototype.getBoundingClientRect = function (this: SVGElement) {
      const rows = Number((this.getAttribute("viewBox") ?? "0 0 0 0").split(" ")[3]);
      return {
        height: rows * 10,
        width: 0,
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        x: 0,
        y: 0,
      } as DOMRect;
    };
  });

  afterEach(() => {
    cleanup();
    // Drop the override; clientWidth comes from Element.prototype again.
    delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
    SVGElement.prototype.getBoundingClientRect = svgRect;
  });

  function viewBox(testId: string): string | null {
    return screen.getByTestId(testId).querySelector("svg")!.getAttribute("viewBox");
  }

  it("draws a casino board's whole empty grid from the first hand", () => {
    const roads = roadsFromTokens("B P");
    render(<BigRoad grid={roads.bigRoad} />);
    expect(viewBox("big-road")).toBe("0 0 20 6");
    const lastCell = screen.getByTestId("big-road").querySelector('[data-row="5"][data-col="19"]');
    expect(lastCell?.getAttribute("aria-label")).toBe("Empty big road cell");

    cleanup();
    render(<BeadPlate grid={roads.beadPlate} />);
    expect(viewBox("bead-plate")).toBe("0 0 20 6");
  });

  it("marks only the predictions' own columns; the grid after them stays empty", () => {
    const rules = { ...DEFAULT_BACCARAT_RULES, predictionCells: true };
    const state = stateWithRoadTokens("B P B P B", rules);
    const predictions = state.roads.bigEyePredictions!;
    render(
      <DerivedRoad grid={state.roads.bigEyeBoy} variant="big-eye-boy" predictions={predictions} />,
    );
    const svg = screen.getByTestId("derived-road-big-eye-boy").querySelector("svg")!;
    expect(svg.getAttribute("viewBox")).toBe("0 0 20 6");
    const predictionCols = predictions.cols - state.roads.bigEyeBoy.cols;
    expect(svg.querySelectorAll(".derived-road__prediction").length).toBe(predictionCols * 6);
    expect(svg.querySelector('[data-row="0"][data-col="19"]')!.getAttribute("aria-label")).toBe(
      "Empty derived cell",
    );
  });
});
