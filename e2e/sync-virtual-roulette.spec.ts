import { expect, test } from "@playwright/test";
import {
  closeBetsIfOpen,
  closeSyncedSession,
  expectDisplaySettlement,
  openBets,
  parseBankroll,
  placeFeltBet,
  setupSyncedTable,
  triggerVirtualDeal,
  waitForBankroll,
  waitForVirtualResult,
} from "./helpers.js";

test("sync virtual roulette with two players settles a red spin", async ({ browser }) => {
  test.setTimeout(90_000);
  const session = await setupSyncedTable(browser, {
    game: "roulette",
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
  await expect(dealer.getByTestId("deal-btn")).toHaveText("SPIN");

  await openBets(dealer);
  await placeFeltBet(ana, "felt-zone-red");
  await placeFeltBet(ben, "felt-zone-red");
  await closeBetsIfOpen(dealer);

  const settlement = expectDisplaySettlement(display, "Ana", "any", ana, 30_000);
  await triggerVirtualDeal(dealer);
  await waitForVirtualResult(dealer);
  await settlement;
  await expect
    .poll(async () => parseBankroll(await ana.getByTestId("player-bankroll").textContent()))
    .toBeGreaterThanOrEqual(400);
  await expect(display.getByTestId("virtual-board-tag")).toBeVisible();
  await expect(display.getByTestId("display-view")).toBeVisible();

  await closeSyncedSession(session);
});

// SPEC.md §9.1: betting closes when the dealer requests a virtual deal.
test("SPIN closes the betting, and the bets that are up count", async ({ browser }) => {
  test.setTimeout(90_000);
  const session = await setupSyncedTable(browser, {
    game: "roulette",
    withPlayers: true,
    houseBank: true,
    virtual: true,
    players: [{ name: "Ana", color: "#E53935" }],
  });
  const { dealer, players } = session;
  const [ana] = players;
  if (!ana) throw new Error("expected a player page");
  const status = ana.getByTestId("player-status-bar");

  await openBets(dealer);
  await placeFeltBet(ana, "felt-zone-red");
  await placeFeltBet(ana, "felt-zone-black");
  await waitForBankroll(ana, 300);
  await dealer.getByTestId("deal-btn").click();
  await expect(status).not.toContainText("BETS OPEN");
  await dealer.getByTestId("betting-toggle-btn").click();
  await expect(dealer.getByTestId("dealer-toast").last()).toContainText("after this spin");

  await waitForVirtualResult(dealer);
  const spin = (await dealer.getByTestId("virtual-last-result").textContent()) ?? "";
  // Red or black wins what the other one loses; on zero both lose.
  await waitForBankroll(ana, /green/i.test(spin) ? 300 : 500);
  await expect(status).toContainText("BETS OPEN", { timeout: 15_000 });

  await closeSyncedSession(session);
});
