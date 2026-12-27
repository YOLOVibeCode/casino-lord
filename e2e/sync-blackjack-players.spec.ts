import { expect, test } from "@playwright/test";
import {
  closeBetsIfOpen,
  closeSyncedSession,
  expectDisplaySettlement,
  openBets,
  placeFeltBet,
  recordBlackjackQuick,
  setupSyncedTable,
  waitForBankroll,
} from "./helpers.js";

test("sync blackjack with two seated players and quick-entry settlement", async ({ browser }) => {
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

  await recordBlackjackQuick(dealer, "17");

  await waitForBankroll(ana, 400);
  await waitForBankroll(ben, 400);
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

  for (const [seat, outcome] of [
    [1, "WIN"],
    [2, "LOSE"],
  ] as const) {
    await dealer.getByTestId(`seat-tab-${seat}`).click();
    await dealer.getByTestId(`seat-panel-${seat}`).getByText(outcome, { exact: true }).click();
  }
  await dealer.getByTestId("dealer-slot-0").click();
  await dealer.getByTestId("rank-K").click();
  await dealer.getByTestId("suit-S").click();
  await dealer.getByTestId("dealer-slot-1").click();
  await dealer.getByTestId("rank-7").click();
  await dealer.getByTestId("confirm-btn").click();

  await waitForBankroll(ana, 600);
  await waitForBankroll(ben, 400);
  await closeSyncedSession(session);
});
