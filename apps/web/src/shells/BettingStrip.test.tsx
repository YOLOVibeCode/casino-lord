/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it } from "vitest";
import { BettingStrip } from "./BettingStrip.js";

describe("BettingStrip", () => {
  afterEach(() => cleanup());

  it("shows ~50% bar width at half time", () => {
    render(
      <BettingStrip
        round={{
          id: "r1",
          status: "open",
          openedAt: "2026-01-01T00:00:00.000Z",
          closesAt: "2026-01-01T00:01:00.000Z",
        }}
        betsView={{ summaries: [] }}
        countdownSec={30}
        settlementTicker=""
        betTimerSec={60}
      />,
    );

    const fill = screen.getByTestId("betting-strip").querySelector(".betting-strip__bar-fill");
    expect(fill).toBeTruthy();
    const width = (fill as HTMLElement).style.width;
    expect(width).toBe("50%");
  });

  it("counts a round that was opened again down from the full time", () => {
    const round = {
      id: "r1",
      status: "open" as const,
      openedAt: "2026-01-01T00:00:00.000Z",
      closesAt: "2026-01-01T00:05:00.000Z",
    };
    render(
      <BettingStrip
        round={round}
        betsView={{ round, openBets: [], summaries: [] }}
        countdownSec={60}
        settlementTicker=""
        betTimerSec={60}
      />,
    );
    const fill = screen.getByTestId("betting-strip").querySelector(".betting-strip__bar-fill");
    expect((fill as HTMLElement).style.width).toBe("100%");
  });
});
