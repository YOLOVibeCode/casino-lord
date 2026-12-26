import { expect, test } from "@playwright/test";
import {
  closeBetsIfOpen,
  closeSyncedSession,
  openBets,
  parseBankroll,
  setupSyncedTable,
  triggerVirtualShooterRoll,
  waitForDealerBetsClosed,
} from "./helpers.js";

/**
 * The dice are random. The come-out roll decides the pass line one time in three; after a
 * point each roll decides with a chance of 9/36 to 11/36. The chance of no decision in N
 * rolls is about 1 in 197 for N = 16 (this test once failed that way), and about 1 in 120
 * million for N = 60.
 */
const MAX_ROLLS = 60;

test("sync virtual craps shooter rolls until pass-line settlement", async ({ browser }) => {
  // Up to MAX_ROLLS rolls of about 2–3 s each; a decision usually comes within a few.
  test.setTimeout(300_000);

  const session = await setupSyncedTable(browser, {
    game: "craps",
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
  await expect(ana.getByTestId("shooter-prompt")).toContainText("YOU HAVE THE DICE");
  await expect(ana.getByTestId("shooter-controls")).toBeVisible();
  await expect(ben.getByTestId("shooter-controls")).toHaveCount(0);

  await openBets(dealer);
  await ana.getByTestId("chip-denom-100").click();
  await ana.getByTestId("bet-zone-pass").click();
  await ben.getByTestId("chip-denom-100").click();
  await ben.getByTestId("bet-zone-pass").click();
  const anaBefore = parseBankroll(await ana.getByTestId("player-bankroll").textContent());

  const passLineDecision =
    /Decision: (?:natural|craps|point made|seven out)|— (?:natural|craps|point made|seven out)\b/i;
  let decided = false;
  let rolls = 0;
  for (let i = 0; i < MAX_ROLLS; i += 1) {
    rolls = i + 1;
    await closeBetsIfOpen(dealer);
    await waitForDealerBetsClosed(dealer);
    await triggerVirtualShooterRoll(ana, dealer);
    const panel = (await dealer.getByTestId("virtual-last-result").textContent()) ?? "";
    if (passLineDecision.test(panel)) {
      decided = true;
      await expect
        .poll(async () => parseBankroll(await ana.getByTestId("player-bankroll").textContent()), {
          timeout: 30_000,
        })
        .not.toBe(anaBefore);
      break;
    }
  }
  test
    .info()
    .annotations.push({ type: "rolls to a pass-line decision", description: String(rolls) });
  expect(decided, `no pass-line decision in ${MAX_ROLLS} rolls`).toBe(true);

  await expect(dealer.getByTestId("virtual-last-result")).toContainText(passLineDecision);
  await expect(display.getByTestId("virtual-board-tag")).toBeVisible();
  // The TV shows the decided roll's dice. (It used to find the dealer's live dice here
  // instead: a recorded roll's live input lingered, and now it clears.)
  await expect(display.getByTestId("last-roll").getByRole("img")).toHaveCount(2);

  await closeSyncedSession(session);
});
