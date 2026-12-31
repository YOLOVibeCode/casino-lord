/**
 * @vitest-environment jsdom
 */
import { act, cleanup, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useCountUp } from "./use-count-up.js";

function Probe({ value }: { value: number }) {
  const display = useCountUp(value);
  return <span data-testid="display">{display}</span>;
}

describe("useCountUp", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("counts back when the value returns before it has got there", () => {
    vi.useFakeTimers();
    const shown = () => screen.getByTestId("display").textContent;
    const { rerender } = render(<Probe value={600} />);
    // A bet of 100 goes down, and is refused a moment later.
    rerender(<Probe value={500} />);
    act(() => vi.advanceTimersByTime(100));
    expect(Number(shown())).toBeGreaterThan(500);
    expect(Number(shown())).toBeLessThan(600);
    rerender(<Probe value={600} />);
    act(() => vi.advanceTimersByTime(1_000));
    expect(shown()).toBe("600");
  });

  it("returns the target value immediately when prefers-reduced-motion is set", () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: query === "(prefers-reduced-motion: reduce)",
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );

    render(<Probe value={500} />);
    expect(screen.getByTestId("display").textContent).toBe("500");
  });
});
