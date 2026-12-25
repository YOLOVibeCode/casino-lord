/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it } from "vitest";
import { PlayingCard, playingCardLabel } from "./PlayingCard.js";

describe("PlayingCard", () => {
  afterEach(() => cleanup());

  it("names a face-up card in words", () => {
    render(<PlayingCard rank="7" suit="H" testId="card-7h" />);
    expect(screen.getByTestId("card-7h").getAttribute("aria-label")).toBe("7 of hearts");
    expect(playingCardLabel("7", "H")).toBe("7 of hearts");
    expect(playingCardLabel("K", "S")).toBe("King of spades");
    expect(playingCardLabel("A", null)).toBe("Ace");
  });

  it("draws the suit as vector shapes, not a character", () => {
    const { container } = render(<PlayingCard rank="7" suit="C" />);
    const text = [...container.querySelectorAll("text")].map((t) => t.textContent).join("");
    expect(text).toBe("77");
    expect(container.querySelectorAll("path").length).toBeGreaterThan(0);
  });

  it("uses the red ink for hearts and diamonds", () => {
    render(<PlayingCard rank="A" suit="D" testId="ad" />);
    expect(screen.getByTestId("ad").className).toContain("playing-card--red");
    render(<PlayingCard rank="A" suit="S" testId="as" />);
    expect(screen.getByTestId("as").className).toContain("playing-card--black");
  });

  it("renders a face-down back with a pattern id unique to each card", () => {
    render(
      <>
        <PlayingCard faceDown testId="hole" />
        <PlayingCard faceDown testId="hole-2" />
      </>,
    );
    expect(screen.getByTestId("hole").getAttribute("aria-label")).toBe("Face-down card");
    const a = screen.getByTestId("hole").querySelector("pattern")!.id;
    const b = screen.getByTestId("hole-2").querySelector("pattern")!.id;
    expect(a).toMatch(/^playing-card-lattice-/);
    expect(a).not.toBe(b);
  });

  it("renders an empty outline", () => {
    render(<PlayingCard empty testId="empty" />);
    expect(screen.getByTestId("empty").getAttribute("aria-label")).toBe("Empty card");
    expect(screen.getByTestId("empty").className).toContain("playing-card--empty");
  });

  it("sizes via class", () => {
    render(<PlayingCard rank="K" suit="S" size="lg" testId="king" />);
    expect(screen.getByTestId("king").className).toContain("playing-card--lg");
  });
});
