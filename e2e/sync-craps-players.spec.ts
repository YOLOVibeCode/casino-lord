import { devices, expect, test } from "@playwright/test";
import {
  closeBetsIfOpen,
  closeSyncedSession,
  joinAsPlayer,
  createTable,
  expectDisplaySettlement,
  openBets,
  parseBankroll,
  recordCrapsTotal,
  setupSyncedTable,
  waitForBankroll,
} from "./helpers.js";

test("sync craps with two players, pass-line bets, and come-out 7 settlement", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const session = await setupSyncedTable(browser, {
    game: "craps",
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

  await expect(ana.getByTestId("craps-player-view")).toBeVisible();
  await expect(ben.getByTestId("craps-player-view")).toBeVisible();
  await expect(ana.getByTestId("player-status")).toContainText(/Shooter:/);

  const anaBefore = parseBankroll(await ana.getByTestId("player-bankroll").textContent());
  const benBefore = parseBankroll(await ben.getByTestId("player-bankroll").textContent());

  await openBets(dealer);
  await ana.getByTestId("chip-denom-100").click();
  await ana.getByTestId("bet-zone-pass").click();
  await ben.getByTestId("chip-denom-100").click();
  await ben.getByTestId("bet-zone-pass").click();
  await closeBetsIfOpen(dealer);

  await recordCrapsTotal(dealer, 7);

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

test("with real dice, a bet that was paid or lost doesn't play again", async ({ browser }) => {
  test.setTimeout(120_000);
  const session = await setupSyncedTable(browser, {
    game: "craps",
    withPlayers: true,
    houseBank: true,
    players: [{ name: "Ana", color: "#E53935" }],
  });
  const { dealer, players } = session;
  const [ana] = players;
  if (!ana) throw new Error("expected a player page");
  /** Records a roll and waits for the next round of betting, which opens by itself. */
  const roll = async (total: number) => {
    await recordCrapsTotal(dealer, total);
    await expect(ana.getByTestId("player-status-bar")).toContainText(/BETS OPEN/, {
      timeout: 15_000,
    });
  };

  // SPEC-CRAPS §13.3: the shooter's phone says who has the dice, and has nothing to roll with.
  await openBets(dealer);
  await expect(ana.getByTestId("shooter-prompt")).toContainText("YOU HAVE THE DICE");
  await expect(ana.getByTestId("player-status-bar")).toContainText("BETS OPEN");
  await expect(ana.getByTestId("shooter-roll")).toHaveCount(0);

  await ana.getByTestId("chip-denom-100").click();
  await ana.getByTestId("bet-zone-pass").click();
  await waitForBankroll(ana, 400);
  await roll(6);
  await roll(6);
  await waitForBankroll(ana, 600);
  await roll(11);
  await waitForBankroll(ana, 600);

  // A place bet is paid 7 to 6 and stays up until the seven.
  await roll(8);
  await ana.getByTestId("place-box-6").click();
  await waitForBankroll(ana, 500);
  await roll(6);
  await waitForBankroll(ana, 616);
  await expect(ana.getByTestId("place-box-6")).toContainText("100");
  await roll(7);
  await waitForBankroll(ana, 616);
  await expect(ana.getByTestId("place-box-6")).not.toContainText("100");
  await roll(6);
  await waitForBankroll(ana, 616);

  await closeSyncedSession(session);
});

test("editing a roll pays the pass line as the right roll would have", async ({ browser }) => {
  test.setTimeout(90_000);
  const session = await setupSyncedTable(browser, {
    game: "craps",
    withPlayers: true,
    houseBank: true,
    players: [{ name: "Ana", color: "#E53935" }],
  });
  const { dealer, players } = session;
  const [ana] = players;
  if (!ana) throw new Error("expected a player page");

  await openBets(dealer);
  await ana.getByTestId("chip-denom-100").click();
  await ana.getByTestId("bet-zone-pass").click();
  await waitForBankroll(ana, 400);
  await recordCrapsTotal(dealer, 6);
  await expect(ana.getByTestId("player-status-bar")).toContainText("BETS OPEN", {
    timeout: 15_000,
  });
  await recordCrapsTotal(dealer, 5);
  await expect(ana.getByTestId("player-status-bar")).toContainText("BETS OPEN", {
    timeout: 15_000,
  });
  await waitForBankroll(ana, 400);

  // It was a 6, the point, and by now the pass line has moved on to the next round.
  await dealer.getByTestId("menu-btn").click();
  await dealer.getByTestId("menu-history").click();
  await dealer.getByTestId("history-row-1").click();
  await dealer.getByTestId("history-edit-btn").click();
  await recordCrapsTotal(dealer, 6);
  await waitForBankroll(ana, 600);

  await closeSyncedSession(session);
});

// SPEC-CRAPS §5.3: a seven-out and the new shooter it starts are one action.
test("a seven-out recorded by mistake is taken back with the shooter it started", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const session = await setupSyncedTable(browser, {
    game: "craps",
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
  const betsOpen = () =>
    expect(ana.getByTestId("player-status-bar")).toContainText("BETS OPEN", { timeout: 15_000 });
  const shooter = async (number: number, name: string, puck: string) => {
    await expect(dealer.getByTestId("dealer-shell").locator("header").first()).toContainText(
      `Shooter ${number}`,
    );
    await expect(dealer.getByTestId("dealer-shooter-name")).toContainText(name);
    await expect(dealer.getByTestId("dealer-puck")).toContainText(puck);
    await expect(display.getByTestId("display-shell")).toContainText(`Shooter ${number}`);
  };

  await openBets(dealer);
  await ana.getByTestId("chip-denom-100").click();
  await ana.getByTestId("bet-zone-pass").click();
  await waitForBankroll(ana, 400);
  await recordCrapsTotal(dealer, 8);
  await betsOpen();
  await dealer.getByTestId("seven-out-chip").click();
  await shooter(2, "Ben", "OFF");
  await betsOpen();

  // Nobody has bet since, so Undo takes it back. It was a 5: the pass line is still up.
  await dealer.getByTestId("undo-btn").click();
  await dealer.getByTestId("undo-btn").click();
  await shooter(1, "Ana", "8");
  await recordCrapsTotal(dealer, 5);
  await betsOpen();
  await waitForBankroll(ana, 400);

  // Again, and this time Ben has bet on the next round: Undo says to use History.
  await dealer.getByTestId("seven-out-chip").click();
  await shooter(2, "Ben", "OFF");
  await betsOpen();
  await ben.getByTestId("chip-denom-100").click();
  await ben.getByTestId("bet-zone-field").click();
  await waitForBankroll(ben, 400);
  // Marked unavailable, which Playwright waits out; a tap still gets the reason.
  await dealer.getByTestId("undo-btn").click({ force: true });
  await expect(dealer.getByTestId("dealer-toast").last()).toContainText("in History");
  await dealer.getByTestId("menu-btn").click();
  await dealer.getByTestId("menu-history").click();
  await expect(dealer.getByTestId("history-series-1")).toHaveText("Shooter 1");
  await dealer.getByTestId("history-row-1-2").click();
  await dealer.getByTestId("history-edit-btn").click();
  // It was the 8, which pays the pass line. Ben's bet is still on the table.
  await recordCrapsTotal(dealer, 8);
  await shooter(1, "Ana", "OFF");
  await waitForBankroll(ana, 600);
  await waitForBankroll(ben, 400);
  await recordCrapsTotal(dealer, 9);
  await waitForBankroll(ben, 600);

  await closeSyncedSession(session);
});

// A phone sends touch events and then mouse events for the same tap; a desktop browser doesn't.
test("on a phone, one tap on a number is one bet, and a tap on the chip picks it up", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const landing = await browser.newPage();
  const table = { game: "craps", withPlayers: true, houseBank: true } as const;
  const { code, dealerToken } = await createTable(landing, table);
  const dealer = await browser.newPage();
  await dealer.goto(`/dealer/${code}?t=${encodeURIComponent(dealerToken)}`);
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = devices["Pixel 7"];
  const phone = { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch };
  const ana = await (await browser.newContext(phone)).newPage();
  await joinAsPlayer(ana, code, "Ana", "#E53935");
  await waitForBankroll(ana, 500);
  const betsOpen = () =>
    expect(ana.getByTestId("player-status-bar")).toContainText("BETS OPEN", { timeout: 15_000 });

  await openBets(dealer);
  await recordCrapsTotal(dealer, 8);
  await betsOpen();
  await ana.getByTestId("chip-denom-100").tap();
  await ana.getByTestId("place-box-6").tap();
  await expect(ana.getByTestId("place-chip-6")).toContainText("100");
  await waitForBankroll(ana, 400);
  await recordCrapsTotal(dealer, 6);
  await waitForBankroll(ana, 516);
  await betsOpen();

  await ana.getByTestId("place-chip-6").tap();
  await ana.getByTestId("working-press").tap();
  await expect(ana.getByTestId("place-chip-6")).toContainText("216");
  await waitForBankroll(ana, 400);
  await ana.getByTestId("working-take-down").tap();
  await expect(ana.getByTestId("place-chip-6")).toHaveCount(0);
  await waitForBankroll(ana, 616);

  // Holding a number opens its menu and bets nothing.
  const box = (await ana.getByTestId("place-box-4").boundingBox())!;
  const touchPoints = [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }];
  const input = await ana.context().newCDPSession(ana);
  await input.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints });
  await expect(ana.getByTestId("bet-menu-sheet")).toBeVisible();
  await input.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await ana.getByTestId("bet-menu-hard").tap();
  await waitForBankroll(ana, 516);
  await expect(ana.getByTestId("place-chip-4")).toContainText("100");

  await ana.context().close();
  await dealer.close();
  await landing.close();
});
