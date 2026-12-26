/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it } from "vitest";
import { CardList, CardText, SuitShape, cardName, suitName } from "./SuitShape.js";

describe("cardName", () => {
  it("names cards in words", () => {
    expect(cardName("7", "H")).toBe("7 of hearts");
    expect(cardName("K", "S")).toBe("King of spades");
    expect(cardName("Q", "D")).toBe("Queen of diamonds");
    expect(cardName("J", "C")).toBe("Jack of clubs");
    expect(cardName("A", null)).toBe("Ace");
    expect(cardName("T", "H")).toBe("10 of hearts");
    expect(cardName(undefined)).toBe("Card");
    expect(suitName("X")).toBe("");
  });
});

describe("SuitShape", () => {
  afterEach(() => cleanup());

  it("draws each suit as paths, coloured by suit", () => {
    for (const [suit, colour] of [
      ["S", "black"],
      ["H", "red"],
      ["D", "red"],
      ["C", "black"],
    ] as const) {
      const { container, unmount } = render(<SuitShape suit={suit} />);
      const svg = container.querySelector("svg")!;
      expect(svg.querySelectorAll("path").length, suit).toBeGreaterThan(0);
      expect(svg.getAttribute("class"), suit).toContain(`suit-shape--${colour}`);
      expect(container.textContent, suit).toBe("");
      unmount();
    }
  });

  it("renders nothing for an unknown suit", () => {
    const { container } = render(<SuitShape suit={null} />);
    expect(container.innerHTML).toBe("");
  });
});

describe("CardText and CardList", () => {
  afterEach(() => cleanup());

  it("shows the rank as text and names the card for screen readers", () => {
    render(<CardText rank="7" suit="H" />);
    const card = screen.getByRole("img", { name: "7 of hearts" });
    expect(card.textContent).toBe("7");
  });

  it("lists cards, or the empty text when there are none", () => {
    const { rerender } = render(
      <CardList
        cards={[
          { rank: "K", suit: "S" },
          { rank: "4", suit: "D" },
        ]}
      />,
    );
    expect(screen.getByRole("img", { name: "King of spades" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "4 of diamonds" })).toBeTruthy();
    rerender(<CardList cards={[]} empty="—" />);
    expect(document.body.textContent).toBe("—");
  });
});
