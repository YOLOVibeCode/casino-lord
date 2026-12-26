import { expect, test, type Page } from "@playwright/test";
import {
  closeBetsIfOpen,
  closeSyncedSession,
  createTable,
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

/** What a paste gives on this page: an insecure page can't read the clipboard any other way. */
async function pasted(page: Page): Promise<string> {
  await page.evaluate(() => {
    const field = document.createElement("textarea");
    field.id = "paste-here";
    document.body.append(field);
    field.focus();
  });
  await page.keyboard.press("ControlOrMeta+V");
  const text = await page.locator("#paste-here").inputValue();
  await page.evaluate(() => document.getElementById("paste-here")?.remove());
  return text;
}

test("a plain-http address copies the table's code, links and diagnostics", async ({ page }) => {
  const { code } = await createTable(page, { withPlayers: true });
  expect(await page.evaluate(() => window.isSecureContext)).toBe(false);
  const origin = `http://${HOST}:3000`;

  const copies: Array<[string, string]> = [
    ["copy-table-code", code],
    ["copy-display-url", `${origin}/display/${code}`],
    ["copy-dealer-url", `${origin}/dealer/${code}?t=`],
    ["copy-play-url", `${origin}/play/${code}`],
  ];
  for (const [testId, expected] of copies) {
    await page.getByTestId(testId).click();
    await expect(page.getByTestId(testId)).toHaveText("Copied");
    expect(await pasted(page)).toContain(expected);
  }

  await page.goto(`/play/${code}`);
  await page.getByTestId("join-diagnostics-copy").click();
  await expect(page.getByTestId("join-diagnostics-copy")).toHaveText("Copied");
  expect(await pasted(page)).toContain(`table=${code}`);
});

test("a plain-http address copies the dealer's export", async ({ page }) => {
  await startFreshSolo(page, "baccarat");
  await recordBaccaratQuick(page, ["P", "B"]);
  const dealer = dealerPane(page);
  await dealer.getByTestId("menu-btn").click();
  await dealer.getByText("Export", { exact: true }).click();
  await expect(page.getByTestId("dealer-toast")).toContainText("Export copied");
  expect(await pasted(page)).toContain("#casino-lord v3 game=baccarat");
});
