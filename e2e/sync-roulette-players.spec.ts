import { expect, test } from "@playwright/test";
import {
  closeBetsIfOpen,
  closeSyncedSession,
  deleteResult,
  expectDisplaySettlement,
  openBets,
  parseBankroll,
  placeFeltBet,
  recordRoulettePocket,
  setupSyncedTable,
  waitForBankroll,
} from "./helpers.js";

test("sync roulette with two players, red bets, and physical 32 settlement", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const session = await setupSyncedTable(browser, {
    game: "roulette",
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

  await expect(ana.getByTestId("roulette-player-view")).toBeVisible();
  await expect(ben.getByTestId("roulette-player-view")).toBeVisible();

  const anaBefore = parseBankroll(await ana.getByTestId("player-bankroll").textContent());
  const benBefore = parseBankroll(await ben.getByTestId("player-bankroll").textContent());

  await openBets(dealer);
  await placeFeltBet(ana, "felt-zone-red");
  await placeFeltBet(ben, "felt-zone-red");
  await closeBetsIfOpen(dealer);

  await recordRoulettePocket(dealer, "32");

  await expect
    .poll(async () => parseBankroll(await ana.getByTestId("player-bankroll").textContent()))
    .toBeGreaterThan(anaBefore);
  await expect
    .poll(async () => parseBankroll(await ben.getByTestId("player-bankroll").textContent()))
    .toBeGreaterThan(benBefore);

  await expectDisplaySettlement(display, "Ana", "win");
  await expectDisplaySettlement(display, "Ben", "win");
  await expect(display.getByTestId("display-view")).toBeVisible();

  await closeSyncedSession(session);
});

test("numbers and dozens cost their stake, win or lose", async ({ browser }) => {
  test.setTimeout(90_000);
  const session = await setupSyncedTable(browser, {
    game: "roulette",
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

  await openBets(dealer);
  await ana.getByTestId("chip-denom-100").click();
  await ana.getByTestId("felt-hit-straight:17").click();
  await waitForBankroll(ana, 400);
  await ben.getByTestId("chip-denom-100").click();
  await ben.getByTestId("felt-zone-dozen:1").click();
  await waitForBankroll(ben, 400);
  // The racetrack: 17 and two neighbours each side, a 5 chip on each of the five.
  await ben.getByTestId("chip-denom-5").click();
  await ben.getByTestId("racetrack-toggle").click();
  await ben.getByTestId("racetrack-pocket-17").click();
  await waitForBankroll(ben, 375);
  await closeBetsIfOpen(dealer);
  await recordRoulettePocket(dealer, "17");

  // SPEC-ROULETTE.md §13.1: a number pays 35 to 1, with the stake back.
  await waitForBankroll(ana, 400 + 100 * 36);
  await waitForBankroll(ben, 375 + 5 * 36);
  await closeSyncedSession(session);
});

test("bets count when the dealer closes the betting and opens it again", async ({ browser }) => {
  test.setTimeout(90_000);
  const session = await setupSyncedTable(browser, {
    game: "roulette",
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

  await openBets(dealer);
  await placeFeltBet(ana, "felt-zone-red");
  await waitForBankroll(ana, 400);
  await closeBetsIfOpen(dealer);

  // Ben asks for a moment longer.
  await openBets(dealer);
  await placeFeltBet(ben, "felt-zone-red");
  await waitForBankroll(ben, 400);
  await expect(dealer.getByTestId("betting-bar")).toContainText("2 bets");
  await closeBetsIfOpen(dealer);

  await recordRoulettePocket(dealer, "32");
  await waitForBankroll(ana, 600);
  await waitForBankroll(ben, 600);

  await closeSyncedSession(session);
});

test("a deleted spin gives back its bets and leaves the round in play alone", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const session = await setupSyncedTable(browser, {
    game: "roulette",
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

  await openBets(dealer);
  await ana.getByTestId("chip-denom-100").click();
  await ana.getByTestId("felt-hit-straight:17").click();
  await placeFeltBet(ben, "felt-zone-red");
  await waitForBankroll(ana, 400);
  await waitForBankroll(ben, 400);
  await closeBetsIfOpen(dealer);
  await recordRoulettePocket(dealer, "17");
  await waitForBankroll(ana, 4000);

  // The next round opens by itself, and Ana has bet on it when the dealer sees the mistake.
  await expect(ana.getByTestId("player-status-bar")).toContainText("BETS OPEN", {
    timeout: 15_000,
  });
  await ana.getByTestId("felt-hit-straight:17").click();
  await waitForBankroll(ana, 3900);
  await deleteResult(dealer, 0);

  await waitForBankroll(ana, 400);
  await waitForBankroll(ben, 500);
  await expect(ben.getByTestId("player-toast")).toContainText("100 chips returned");
  await expect(display.getByTestId("history-toast")).toContainText("2 bets affected");

  await closeBetsIfOpen(dealer);
  await recordRoulettePocket(dealer, "17");
  await waitForBankroll(ana, 4000);
  await waitForBankroll(ben, 500);

  await closeSyncedSession(session);
});
