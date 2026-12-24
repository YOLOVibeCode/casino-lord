/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it } from "vitest";
import { Icon, ICONS, type IconName } from "./Icon.js";

describe("Icon", () => {
  afterEach(() => cleanup());

  it("is decorative unless labelled", () => {
    const { container } = render(<Icon name="close" />);
    const svg = container.querySelector("svg")!;
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(svg.getAttribute("role")).toBeNull();
  });

  it("gets an accessible name from its label", () => {
    render(<Icon name="players" label="Players" />);
    expect(screen.getByRole("img", { name: "Players" })).toBeTruthy();
  });

  it("scales with the surrounding text", () => {
    const { container } = render(<Icon name="check" />);
    const svg = container.querySelector("svg")!;
    expect(svg.getAttribute("width")).toBe("1em");
    expect(svg.getAttribute("height")).toBe("1em");
    expect(svg.getAttribute("viewBox")).toBe("0 0 24 24");
  });

  it("draws every icon with at least one path and no text", () => {
    for (const name of Object.keys(ICONS) as IconName[]) {
      const { container, unmount } = render(<Icon name={name} />);
      expect(container.querySelectorAll("path").length, name).toBeGreaterThan(0);
      expect(container.querySelector("text"), name).toBeNull();
      unmount();
    }
  });
});
