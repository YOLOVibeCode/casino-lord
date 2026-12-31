/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GuidePage } from "./GuidePage.js";

describe("GuidePage", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete window.NoctusoftFeedback;
  });

  it("starts a table with what a party needs, and explains every game", () => {
    render(<GuidePage />);
    expect(screen.getByTestId("guide-start").getAttribute("href")).toBe("/?party=roulette");
    for (const game of ["Roulette", "Blackjack", "Craps", "Baccarat"]) {
      expect(screen.getByRole("heading", { name: game })).toBeTruthy();
    }
    expect(document.title).toBe("How to play · Casino Lord");
  });

  it("says where to report a problem, with and without a GitHub account", () => {
    const open = vi.fn();
    window.NoctusoftFeedback = { open };
    render(<GuidePage />);
    const report = screen.getByTestId("guide-report");
    expect(report.getAttribute("href")).toBe(
      "https://github.com/YOLOVibeCode/casino-lord/issues/new/choose",
    );
    expect(report.getAttribute("rel")).toContain("noopener");
    fireEvent.click(screen.getByTestId("guide-feedback"));
    expect(open).toHaveBeenCalledOnce();
  });

  it("plays NO MORE BETS again and again, but not for people who want less motion", () => {
    const setInterval = vi.spyOn(window, "setInterval");
    const { unmount } = render(<GuidePage />);
    expect(document.querySelector('[data-style="callout"]')).toBeTruthy();
    expect(setInterval).toHaveBeenCalledOnce();
    unmount();
    setInterval.mockClear();
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({ matches: true })),
    );
    render(<GuidePage />);
    expect(document.querySelector('[data-style="callout"]')).toBeTruthy();
    expect(setInterval).not.toHaveBeenCalled();
    setInterval.mockRestore();
  });
});
