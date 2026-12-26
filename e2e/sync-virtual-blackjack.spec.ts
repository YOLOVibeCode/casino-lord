import { expect, test } from "@playwright/test";
import {
  closeBetsIfOpen,
  closeSyncedSession,
  expectDisplaySettlement,
  openBets,
  placeFeltBet,
  playVirtualBlackjackRound,
  setupSyncedTable,
  waitForVirtualResult,
} from "./helpers.js";

test("sync virtual blackjack deals every seated player, who each play their own turn", async ({
  browser,
}) => {
  test.setTimeout(150_000);

  const session = await setupSyncedTable(browser, {
    game: "blackjack",
    withPlayers: true,
    houseBank: true,
    virtual: true,
    players: [
      { name: "Ana", color: "#E53935" },
      { name: "Ben", color: "#FB8C00" },
    ],
  });
  const { dealer, display, players } = session;
  const [ana, ben] = players;
  if (!ana || !ben) throw new Error("expected two player pages");

  await expect(display.getByTestId("virtual-board-tag")).toHaveText("VIRTUAL");
  await expect(dealer.getByTestId("deal-btn")).toHaveText("DEAL");

  await ana.getByTestId("seat-pick-1").click();
  await ben.getByTestId("seat-pick-2").click();
  await expect(ana.getByTestId("my-seat-panel")).toContainText("SEAT 1");

  await openBets(dealer);
  await placeFeltBet(ana, "felt-zone-main");
  await placeFeltBet(ben, "felt-zone-main");
  await closeBetsIfOpen(dealer);

  const anaSettled = expectDisplaySettlement(display, "Ana", "any", ana, 120_000);
  const benSettled = expectDisplaySettlement(display, "Ben", "any", ben, 120_000);
  const stands = await playVirtualBlackjackRound(dealer, [ana, ben]);
  await waitForVirtualResult(dealer);
  await anaSettled;
  await benSettled;
  // Both seats were dealt (SPEC-BLACKJACK §13.4), and the TV shows each one's cards.
  for (const seat of [1, 2]) {
    await expect(display.getByTestId(`seat-${seat}-hand-0`).getByRole("img")).not.toHaveCount(0);
  }
  test.info().annotations.push({ type: "stands (Ana, Ben)", description: stands.join(", ") });
  await expect(display.getByTestId("virtual-board-tag")).toBeVisible();
  await expect(display.getByTestId("display-view")).toBeVisible();

  await closeSyncedSession(session);
});
