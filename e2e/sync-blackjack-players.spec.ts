import { expect, test, type Page } from "@playwright/test";
import {
  closeBetsIfOpen,
  closeSyncedSession,
  expectDisplaySettlement,
  openBets,
  placeFeltBet,
  setupSyncedTable,
  waitForBankroll,
} from "./helpers.js";

async function enterSeat(dealer: Page, seat: number, outcome: string): Promise<void> {
  await dealer.getByTestId(`seat-tab-${seat}`).click();
  await dealer.getByTestId(`seat-panel-${seat}`).getByText(outcome, { exact: true }).click();
}

async function enterDealerSeventeen(dealer: Page): Promise<void> {
  await dealer.getByTestId("dealer-slot-0").click();
  await dealer.getByTestId("rank-K").click();
  await dealer.getByTestId("suit-S").click();
  await dealer.getByTestId("dealer-slot-1").click();
  await dealer.getByTestId("rank-7").click();
}

test("with bets down, the dealer enters each seat's result, not just a total", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const session = await setupSyncedTable(browser, {
    game: "blackjack",
    withPlayers: true,
    houseBank: true,
    players: [
      { name: "Ana", color: "#E53935" },
      { name: "Ben", color: "#FB8C00" },
    ],
  });
  const { dealer, display, players } = session;
  const [ana, ben] = players;
  if (!ana || !ben) throw new Error("expected two player pages");

  await ana.getByTestId("seat-pick-1").click();
  await ben.getByTestId("seat-pick-2").click();
  await expect(ana.getByTestId("my-seat-panel")).toContainText("SEAT 1");
  await expect(ben.getByTestId("my-seat-panel")).toContainText("SEAT 2");

  await openBets(dealer);
  await placeFeltBet(ana, "felt-zone-main");
  await placeFeltBet(ben, "felt-zone-main");
  await closeBetsIfOpen(dealer);

  // A dealer total alone can't say who won, so it records nothing here.
  await expect(dealer.getByTestId("quick-entry-note")).toContainText("Bets on seat 1, 2.");
  await expect(dealer.getByTestId("outcome-chip-BUST")).toHaveCSS("pointer-events", "none");

  // One seat entered: the round still can't be confirmed, and the button says why.
  await enterSeat(dealer, 1, "LOSE");
  await enterDealerSeventeen(dealer);
  const confirm = dealer.getByTestId("confirm-btn");
  await expect(confirm).toContainText("ENTER SEAT 2");
  await confirm.click();
  await waitForBankroll(ana, 400);
  await expect(ana.getByTestId("player-status-bar")).not.toContainText("-100");

  await enterSeat(dealer, 2, "PUSH");
  await expect(confirm).toContainText("DEALER 17 · 0W 1L 1P");
  await confirm.click();

  await waitForBankroll(ben, 500);
  await waitForBankroll(ana, 400);
  await expect(ana.getByTestId("player-status-bar")).toContainText(/-|Dealer/, { timeout: 10_000 });
  await expectDisplaySettlement(display, "Ana", "lose", ana);
  await expect(display.getByTestId("display-view")).toBeVisible();

  await closeSyncedSession(session);
});

test("a real dealer marks each seat, and the winning seat is paid", async ({ browser }) => {
  test.setTimeout(90_000);
  const session = await setupSyncedTable(browser, {
    game: "blackjack",
    withPlayers: true,
    houseBank: true,
    players: [
      { name: "Ana", color: "#E53935" },
      { name: "Ben", color: "#FB8C00" },
    ],
  });
  const { dealer, players } = session;
  const [ana, ben] = players;
  if (!ana || !ben) throw new Error("expected two player pages");
  await ana.getByTestId("seat-pick-1").click();
  await ben.getByTestId("seat-pick-2").click();
  await openBets(dealer);
  await placeFeltBet(ana, "felt-zone-main");
  await placeFeltBet(ben, "felt-zone-main");
  await closeBetsIfOpen(dealer);

  await enterSeat(dealer, 1, "WIN");
  await enterSeat(dealer, 2, "LOSE");
  await enterDealerSeventeen(dealer);
  await dealer.getByTestId("confirm-btn").click();

  await waitForBankroll(ana, 600);
  await waitForBankroll(ben, 400);
  await closeSyncedSession(session);
});
