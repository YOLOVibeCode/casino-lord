/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it } from "vitest";
import { NumberDisc } from "./NumberDisc.js";
import { Puck } from "./Puck.js";

describe("NumberDisc", () => {
  afterEach(() => cleanup());

  it("draws the number in SVG and names it with its colour", () => {
    render(<NumberDisc value="17" tone="black" testId="d" />);
    const disc = screen.getByTestId("d");
    expect(disc.tagName.toLowerCase()).toBe("svg");
    expect(disc.getAttribute("aria-label")).toBe("17 black");
    expect(disc.getAttribute("class")).toContain("number-disc--black");
    expect(disc.textContent).toBe("17");
  });

  it("names a void spin", () => {
    render(<NumberDisc value="—" tone="void" testId="v" />);
    expect(screen.getByTestId("v").getAttribute("aria-label")).toBe("no result");
  });
});

describe("Puck", () => {
  afterEach(() => cleanup());

  it("shows ON or OFF as SVG text", () => {
    render(<Puck on testId="p" />);
    expect(screen.getByTestId("p").textContent).toBe("ON");
    expect(screen.getByRole("img", { name: "Puck on" })).toBeTruthy();
    cleanup();
    render(<Puck on={false} testId="p" />);
    expect(screen.getByTestId("p").textContent).toBe("OFF");
  });
});
