import { expect, test } from "@playwright/test";
import {
  closeBetsIfOpen,
  closeSyncedSession,
  dealerPane,
  openBets,
  parseBankroll,
  placeFeltBet,
  recordBaccaratQuick,
  setupSyncedTable,
  startFreshSolo,
} from "./helpers.js";

/**
 * A table served from a computer at home is opened as `http://<address>:3000`. Browsers treat
 * that as an insecure page and leave out some APIs there (crypto.randomUUID among them).
 * 127.0.0.1 counts as secure, so the rest of the suite can't see it: this host name can.
 */
const HOST = "casino-lan.test";

test.use({
  baseURL: `http://${HOST}:3000`,
  launchOptions: { args: [`--host-resolver-rules=MAP ${HOST} 127.0.0.1`] },
});

test("a plain-http address runs a whole betting round", async ({ browser }) => {
  const session = await setupSyncedTable(browser, {
    withPlayers: true,
    houseBank: true,
    players: [{ name: "Ana", color: "#E53935" }],
  });
  const { dealer, players } = session;
  const player = players[0]!;
  expect(await player.evaluate(() => window.isSecureContext)).toBe(false);

  await openBets(dealer);
  await placeFeltBet(player, "felt-zone-banker");
  await closeBetsIfOpen(dealer);
  await dealer.getByTestId("dealer-shell").click();
  await dealer.keyboard.press("B");

  await expect
    .poll(async () => parseBankroll(await player.getByTestId("player-bankroll").textContent()))
    .toBeGreaterThan(500);
  await closeSyncedSession(session);
});

test("a plain-http address plays solo", async ({ page }) => {
  await startFreshSolo(page, "baccarat");
  expect(await page.evaluate(() => window.isSecureContext)).toBe(false);
  await recordBaccaratQuick(page, ["P"]);
  await expect(dealerPane(page).getByText(/Hand 2/)).toBeVisible();
});
