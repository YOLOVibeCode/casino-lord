/**
 * @vitest-environment jsdom
 */
import type { StatRow } from "@casino-lord/core";
import { act, cleanup, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GAMES } from "../table/games.js";
import { AllStats, RotatingStats, StatTiles, isWideValue, splitStats } from "./DisplayStats.js";

const rows: StatRow[] = [
  { label: "Player", value: 3, key: true },
  { label: "Banker", value: 4, key: true },
  { label: "Player %", value: "43%" },
  { label: "Banker %", value: "57%" },
  { label: "Naturals", value: 2 },
  { label: "Player pairs", value: 1 },
  { label: "Banker pairs", value: 0 },
];

describe("display stats", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("every game marks 4 to 6 headline stats for the TV tiles", () => {
    for (const game of GAMES) {
      const module = game.module!;
      const state = module.initialState(module.defaultRules);
      const keyed = module.stats(state, module.defaultRules).filter((r) => r.key);
      expect(keyed.length, game.id).toBeGreaterThanOrEqual(4);
      expect(keyed.length, game.id).toBeLessThanOrEqual(6);
    }
  });

  it("splits headline stats from the rest, falling back to the first four", () => {
    expect(splitStats(rows).tiles.map((r) => r.label)).toEqual(["Player", "Banker"]);
    expect(splitStats(rows).more).toHaveLength(5);
    const plain = rows.map(({ label, value }) => ({ label, value }));
    expect(splitStats(plain).tiles).toHaveLength(4);
    expect(splitStats(plain).more).toHaveLength(3);
  });

  it("gives long values a full-width tile", () => {
    expect(isWideValue("57%")).toBe(false);
    expect(isWideValue("BANKER × 5")).toBe(true);
  });

  it("draws headline tiles hidden from screen readers", () => {
    render(<StatTiles rows={splitStats(rows).tiles} language="EN" />);
    const tiles = screen.getByTestId("stat-tiles");
    expect(tiles.getAttribute("aria-hidden")).toBe("true");
    expect(tiles.querySelectorAll(".display-stats__tile")).toHaveLength(2);
  });

  it("rotates the other stats every few seconds and wraps around", () => {
    vi.useFakeTimers();
    render(<RotatingStats rows={splitStats(rows).more} language="EN" intervalMs={6000} />);
    const shown = () =>
      Array.from(document.querySelectorAll(".display-stats__row")).map((r) =>
        r.getAttribute("data-stat"),
      );
    expect(shown()).toEqual(["Player %", "Banker %", "Naturals", "Player pairs"]);
    expect(screen.getByText("1–4/5")).toBeTruthy();
    act(() => vi.advanceTimersByTime(6000));
    expect(shown()).toEqual(["Banker pairs"]);
    expect(screen.getByText("5/5")).toBeTruthy();
    act(() => vi.advanceTimersByTime(6000));
    expect(shown()[0]).toBe("Player %");
  });

  it("shows only the rows that fit whole, and brings the rest up next", () => {
    vi.useFakeTimers();
    // A panel 100 units tall with rows 40 units apart: two rows fit.
    const spy = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element,
    ) {
      if (this.classList.contains("display-stats__list")) {
        return DOMRect.fromRect({ x: 0, y: 0, width: 300, height: 100 });
      }
      const index = Array.from(this.parentElement?.children ?? []).indexOf(this);
      return DOMRect.fromRect({ x: 0, y: index * 40, width: 300, height: 36 });
    });
    try {
      render(<RotatingStats rows={splitStats(rows).more} language="EN" intervalMs={6000} />);
      const first = () => document.querySelector(".display-stats__row")?.getAttribute("data-stat");
      expect(first()).toBe("Player %");
      expect(screen.getByText("1–2/5")).toBeTruthy();
      act(() => vi.advanceTimersByTime(6000));
      expect(first()).toBe("Naturals");
      act(() => vi.advanceTimersByTime(6000));
      expect(first()).toBe("Banker pairs");
      act(() => vi.advanceTimersByTime(6000));
      expect(first()).toBe("Player %");
    } finally {
      spy.mockRestore();
    }
  });

  it("hides the panel when not even one row fits", () => {
    const spy = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element,
    ) {
      if (this.classList.contains("display-stats__list")) {
        return DOMRect.fromRect({ x: 0, y: 0, width: 300, height: 10 });
      }
      return DOMRect.fromRect({ x: 0, y: 0, width: 300, height: 36 });
    });
    try {
      render(<RotatingStats rows={splitStats(rows).more} language="EN" />);
      expect(screen.getByTestId("stat-rotator").className).toContain("display-stats__more--empty");
    } finally {
      spy.mockRestore();
    }
  });

  it("lists every stat for screen readers as label: value", () => {
    render(<AllStats rows={rows} language="EN" />);
    const list = screen.getByTestId("display-stats");
    expect(list.textContent).toContain("Player: 3");
    expect(list.textContent).toContain("Banker pairs: 0");
  });
});
