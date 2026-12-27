import { expect, test } from "@playwright/test";
import {
  closeBetsIfOpen,
  closeSyncedSession,
  createTable,
  displayStatValue,
  issueChipsToAll,
  openBets,
  parseBankroll,
  setupSyncedTable,
  waitForBankroll,
} from "./helpers.js";

test("sync baccarat with player buy-in, bet, and banker settlement", async ({ browser }) => {
  const landing = await browser.newPage();
  const { code, dealerToken } = await createTable(landing, {
    withPlayers: true,
    houseBank: true,
  });
  await landing.close();

  const dealer = await browser.newPage();
  const display = await browser.newPage();
  const player = await browser.newPage();

  const playerName = "Ana";

  await player.goto(`/play/${code}`);
  await player.getByTestId("player-name-input").fill(playerName);
  await player.getByTestId("color-#E53935").click();
  await player.getByTestId("join-btn").click();

  await dealer.goto(`/dealer/${code}?t=${encodeURIComponent(dealerToken)}`);
  await dealer.getByTestId("dealer-shell").waitFor();

  if (
    await player
      .getByTestId("pending-message")
      .isVisible()
      .catch(() => false)
  ) {
    await dealer.getByTestId("players-btn").click();
    await dealer.getByTestId("players-dialog").waitFor();
    await dealer.locator('[data-testid^="approve-"]').first().click();
    await player.getByTestId("player-shell").waitFor({ timeout: 10_000 });
  }

  // The buy-in arrives by itself; the dealer can still issue more, to one player or to all.
  await waitForBankroll(player, 500);
  await dealer.getByTestId("bank-btn").click();
  await dealer.getByTestId("bank-panel").waitFor();
  await dealer.getByTestId("issue-one").click();
  await dealer.getByTestId("bank-panel").locator('button[aria-label="Close"]').click();
  await waitForBankroll(player, 1000);
  await issueChipsToAll(dealer);
  await waitForBankroll(player, 1500);

  const bankrollBefore = parseBankroll(await player.getByTestId("player-bankroll").textContent());

  await display.goto(`/display/${code}`);
  await display.getByTestId("display-shell").waitFor();

  await openBets(dealer);
  await player.getByTestId("chip-denom-100").click();
  await player.getByTestId("felt-zone-banker").click();
  await player.getByTestId("bet-slip-place").click();

  await closeBetsIfOpen(dealer);
  await dealer.getByTestId("dealer-shell").click();
  await dealer.keyboard.press("B");

  await expect
    .poll(async () => parseBankroll(await player.getByTestId("player-bankroll").textContent()))
    .toBeGreaterThan(bankrollBefore);

  const strip = display.getByTestId("betting-strip");
  await expect(strip.locator(".betting-strip__status")).toContainText(
    new RegExp(`${playerName} \\+`),
    { timeout: 10_000 },
  );

  await expect(dealer.getByTestId("dealer-shell")).toContainText("Shoe 1");
  await dealer.getByTestId("menu-btn").click();
  await dealer.getByTestId("menu-new-series").click();
  await dealer.getByTestId("confirm-sheet-confirm").click();
  await expect(dealer.getByTestId("dealer-shell")).toContainText("Shoe 2");
  await expect(display.getByTestId("display-shell")).toContainText("Shoe 2");

  await dealer.close();
  await display.close();
  await player.close();
});

test("New Shoe before the first hand moves the dealer and the TV to Shoe 2", async ({
  browser,
}) => {
  const session = await setupSyncedTable(browser, { players: [] });
  const { dealer, display } = session;
  await expect(dealer.getByTestId("dealer-shell")).toContainText("Shoe 1");
  await expect(display.getByTestId("display-shell")).toContainText("Shoe 1");

  await dealer.getByTestId("menu-btn").click();
  await dealer.getByTestId("menu-new-series").click();
  await dealer.getByTestId("confirm-sheet-confirm").click();
  await expect(dealer.getByTestId("dealer-shell")).toContainText("Shoe 2");
  await expect(display.getByTestId("display-shell")).toContainText("Shoe 2");
  await closeSyncedSession(session);
});

test("a whole shoe imports at an online table, and the board shows it", async ({ browser }) => {
  const dealer = await browser.newPage();
  const { code, dealerToken } = await createTable(dealer, {});
  await dealer.goto(`/dealer/${code}?t=${encodeURIComponent(dealerToken)}`);
  await dealer.getByTestId("dealer-shell").waitFor();
  const display = await browser.newPage();
  await display.goto(`/display/${code}`);
  await display.getByTestId("display-shell").waitFor();

  const shoe = Array.from({ length: 80 }, (_, i) => "PBBPBTPPB"[i % 9]).join(" ");
  await dealer.getByTestId("menu-btn").click();
  await dealer.getByTestId("menu-import").click();
  await dealer.getByTestId("prompt-sheet-input").fill(shoe);
  await dealer.getByTestId("prompt-sheet-confirm").click();

  await expect(dealer.getByTestId("dealer-toast")).toContainText("Imported 80 results");
  await expect(dealer.getByText(/Hand 81/)).toBeVisible();
  await expect.poll(() => displayStatValue(display, "Hands this shoe")).toBe("80");
  await dealer.close();
  await display.close();
});
