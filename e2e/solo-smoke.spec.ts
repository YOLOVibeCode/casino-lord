import { expect, test } from "@playwright/test";
import {
  dealerPane,
  displayStatValue,
  openBets,
  placeFeltBet,
  recordBaccaratQuick,
  startFreshSolo,
  waitForBankroll,
} from "./helpers.js";

test.describe("solo smoke", () => {
  test("baccarat records P/B/T and updates board stats", async ({ page }) => {
    await startFreshSolo(page, "baccarat");

    await recordBaccaratQuick(page, ["P", "B", "T"]);

    expect(await displayStatValue(page, "Player")).toBe("1");
    expect(await displayStatValue(page, "Banker")).toBe("1");
    expect(await displayStatValue(page, "Tie")).toBe("1");
  });

  test("roulette records three numbers", async ({ page }) => {
    await page.goto("/solo/roulette");
    await page.getByTestId("dealer-shell").waitFor();

    for (const pocket of ["17", "0", "32"]) {
      await dealerPane(page).getByTestId(`number-cell-${pocket}`).click();
      await page.getByTestId("confirm-btn").click();
    }

    const history = dealerPane(page).getByTestId("dealer-history-strip");
    await expect(history.locator(".dealer-view__chip:not(.dealer-view__chip--void)")).toHaveCount(
      3,
    );
  });

  test("craps come-out 7 then point 6 shows PUCK ON 6", async ({ page }) => {
    await page.goto("/solo/craps");
    await page.getByTestId("dealer-shell").waitFor();

    const pane = dealerPane(page);
    await pane.getByTestId("total-mode-toggle").click();
    await pane.getByTestId("outcome-chip-t7").click();
    await pane.getByTestId("outcome-chip-t6").click();

    await expect(pane.getByTestId("dealer-puck")).toHaveText(/PUCK: ON 6/);
  });

  test("blackjack resolves one hand via quick entry", async ({ page }) => {
    await page.goto("/solo/blackjack");
    await page.getByTestId("dealer-shell").waitFor();

    await dealerPane(page).getByTestId("outcome-chip-17").click();

    expect(await displayStatValue(page, "Rounds this shoe")).toBe("1");
    await expect(page.getByTestId("display-view")).toBeVisible();
  });

  test("NO MORE BETS is called out on the board, not over the dealer's controls", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await startFreshSolo(page, "roulette");
    await page.getByTestId("local-players-toggle").click();
    await openBets(page);
    const strip = page.getByTestId("betting-strip");
    const whileOpen = (await strip.boundingBox())!.height;
    await page.getByTestId("betting-toggle-btn").click();
    const callout = page.locator('[data-style="callout"]');
    await expect(callout).toBeVisible();
    const [effect, board] = await Promise.all([
      callout.boundingBox(),
      page.locator(".solo__display").boundingBox(),
    ]);
    expect(Math.round(effect!.x)).toBe(Math.round(board!.x));
    expect(Math.round(effect!.width)).toBe(Math.round(board!.width));
    await expect(callout).toHaveCount(0, { timeout: 5_000 });
    // The sign lights up in its place: a higher strip would make the board jump.
    await expect(strip).toContainText("NO MORE BETS");
    expect((await strip.boundingBox())!.height).toBe(whileOpen);
  });

  test("a local player takes a seat at blackjack and bets", async ({ page }) => {
    await startFreshSolo(page, "blackjack");
    await page.getByTestId("local-players-toggle").click();
    const playUrl = await page.getByTestId("solo-play-link").getAttribute("href");

    // Solo's players are other tabs of the same browser.
    const player = await page.context().newPage();
    await player.goto(playUrl!);
    await player.getByTestId("player-name-input").fill("Ana");
    await player.getByTestId("color-#E53935").click();
    await player.getByTestId("join-btn").click();
    await player.getByTestId("seat-pick-3").click();
    await expect(player.getByTestId("my-seat-panel")).toContainText("SEAT 3");

    await openBets(page);
    await placeFeltBet(player, "felt-zone-main");
    await waitForBankroll(player, 400);
  });
});
