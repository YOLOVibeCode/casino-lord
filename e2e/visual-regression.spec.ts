import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  admitIfPending,
  createTable,
  dismissCardPicker,
  joinAsPlayer,
  prepareForScreenshot,
  recordBaccaratQuick,
  recordBlackjackQuick,
  recordCrapsTotal,
  recordRoulettePocket,
  screenshotOptions,
  startFreshSolo,
} from "./helpers.js";

/** SPEC.md §28: every game's TV board at 720p, 1080p and 4K, and its felt on two phones. */
const TV_SIZES = [
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
  { width: 3840, height: 2160 },
] as const;
const DEALER_SIZE = { width: 390, height: 844 } as const;
const PLAYER_SIZES = [
  { width: 360, height: 780 },
  { width: 430, height: 930 },
] as const;

type Size = { width: number; height: number };

/** A few results per game, recorded on Solo's dealer pane, so the TV board has something on it. */
const SEEDS = {
  baccarat: async (page: Page) => {
    await recordBaccaratQuick(page, ["P", "B", "P", "B", "T", "B"]);
  },
  roulette: async (page: Page) => {
    for (const pocket of ["17", "0", "32"]) await recordRoulettePocket(page, pocket);
    // The board counts a spin once the wheel has landed.
    await expect(page.getByTestId("display-shell").getByText("Spins 3")).toBeVisible();
  },
  craps: async (page: Page) => {
    for (const total of [7, 4, 9]) await recordCrapsTotal(page, total);
  },
  blackjack: async (page: Page) => {
    await recordBlackjackQuick(page, "20");
    // The picker opens by itself for the next hand and would cover Solo's display pane.
    await dismissCardPicker(page);
  },
};
type Game = keyof typeof SEEDS;
const GAMES = Object.keys(SEEDS) as Game[];

async function expectShot(
  page: Page,
  shell: "display" | "dealer" | "player",
  game: Game,
  { width, height }: Size,
): Promise<void> {
  await prepareForScreenshot(page);
  // Baccarat came first, so its screenshots carry no game name.
  const name = game === "baccarat" ? shell : `${shell}-${game}`;
  await expect(page.getByTestId(`${shell}-shell`)).toHaveScreenshot(
    `${name}-${width}x${height}.png`,
    screenshotOptions(page),
  );
}

/** A player who has just joined a table with a house bank, and the dealer who let them in. */
async function joinTable(
  browser: Browser,
  game: Game,
  size: Size,
): Promise<{ player: Page; dealer: Page }> {
  const landing = await browser.newPage();
  const { code, dealerToken } = await createTable(landing, {
    game,
    withPlayers: true,
    houseBank: true,
  });
  await landing.close();

  const player = await browser.newPage();
  await player.setViewportSize(size);
  await joinAsPlayer(player, code, "Ana", "#E53935");
  const dealer = await browser.newPage();
  await dealer.goto(`/dealer/${code}?t=${encodeURIComponent(dealerToken)}`);
  await admitIfPending(player, dealer);
  return { player, dealer };
}

test.describe("visual regression", () => {
  for (const game of GAMES) {
    for (const size of TV_SIZES) {
      test(`${game} display shell at ${size.width}x${size.height}`, async ({ page }) => {
        await page.setViewportSize(size);
        await page.emulateMedia({ reducedMotion: "reduce" });
        await startFreshSolo(page, game);
        await SEEDS[game](page);
        await page.getByTestId("display-shell").waitFor();
        await expectShot(page, "display", game, size);
      });
    }

    test(`${game} dealer shell at 390x844`, async ({ page }) => {
      await page.setViewportSize(DEALER_SIZE);
      await startFreshSolo(page, game);
      await expectShot(page, "dealer", game, DEALER_SIZE);
    });

    for (const size of PLAYER_SIZES) {
      test(`${game} player shell at ${size.width}x${size.height}`, async ({ browser }) => {
        const { player, dealer } = await joinTable(browser, game, size);
        await expectShot(player, "player", game, size);
        await player.close();
        await dealer.close();
      });
    }
  }
});
