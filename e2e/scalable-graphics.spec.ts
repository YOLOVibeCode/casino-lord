/**
 * Scalable graphics, hard rule (AGENTS.md → "Scalable graphics, hard rule"): the browser half.
 * The static half is apps/web/src/scalable-rule.test.ts.
 *
 * Every game, on the screens people use (small and large phones, phones on their side, a
 * tablet, a laptop, and 720p, 1080p, 4K and portrait TVs):
 * - graphics are vector: no <img>, <canvas>, raster backgrounds or emoji;
 * - nothing is wider than the screen, and the TV never scrolls;
 * - the main controls are on screen and nothing covers them;
 * - phone text is at least 14px, TV text at least 2% of the screen's short side;
 * - the TV board grows with the screen (4K is twice 1080p, 720p two thirds of it), and its
 *   QR, wheel, cards and dice keep a minimum share of the screen;
 * - a tap on the roulette felt lands on the number drawn under the finger;
 * - baccarat roads draw their whole grid across their box, and keep the newest column in view.
 */
import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  admitIfPending,
  closeBetsIfOpen,
  createTable,
  dealerPane,
  dismissCardPicker,
  joinAsPlayer,
  openBets,
  placeFeltBet,
  enterBlackjackSeat,
  enterDealerSeventeen,
  recordRoulettePocket,
  startFreshSolo,
  triggerVirtualDeal,
  waitForBankroll,
  waitForVirtualReveal,
} from "./helpers.js";

type Game = "baccarat" | "roulette" | "craps" | "blackjack";
type Size = readonly [width: number, height: number];

const GAMES: Game[] = ["baccarat", "roulette", "craps", "blackjack"];
const PHONES: Size[] = [
  [360, 640],
  [390, 844],
  [844, 390],
];
const TABLET: Size = [820, 1180];
const LAPTOP: Size = [1440, 900];
const TV_720: Size = [1280, 720];
const TV_1080: Size = [1920, 1080];
const TV_4K: Size = [3840, 2160];
const TV_PORTRAIT: Size = [1080, 1920];

/** Phone text floor (px), and TV text floor as a share of the screen's short side. */
const PHONE_TEXT_MIN = 14;
const TV_TEXT_MIN = 0.02;

interface Probe {
  raster: string[];
  pictographs: string[];
  overflowX: number;
  overflowY: number;
  minText: { px: number; text: string; where: string };
}

/** Vector-only, overflow and smallest-text readings for the page as it stands. */
async function probe(page: Page): Promise<Probe> {
  return page.evaluate(() => {
    const PICT =
      /[\u2190-\u21ff\u2300-\u23ff\u2460-\u27bf\u2900-\u297f\u2b00-\u2bff\u{1F000}-\u{1FAFF}]/u;
    const where = (el: Element) =>
      `${el.tagName.toLowerCase()}.${(el.getAttribute("class") ?? "").split(" ")[0]}`;
    const shown = (el: Element) => {
      const r = el.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) return false;
      for (let n: Element | null = el; n; n = n.parentElement) {
        const s = getComputedStyle(n);
        if (s.display === "none" || s.visibility === "hidden" || s.opacity === "0") return false;
      }
      return true;
    };

    const raster: string[] = [];
    for (const el of document.querySelectorAll("img, canvas, picture, video")) {
      if (shown(el)) raster.push(where(el));
    }
    for (const el of document.querySelectorAll("body *")) {
      const bg = getComputedStyle(el).backgroundImage;
      if (bg.includes("url(") && !bg.includes("svg"))
        raster.push(`${where(el)} ${bg.slice(0, 48)}`);
    }

    const pictographs: string[] = [];
    let minText = { px: Number.POSITIVE_INFINITY, text: "", where: "" };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = (n.textContent ?? "").trim();
      const el = n.parentElement;
      if (!text || !el || !shown(el)) continue;
      if (PICT.test(text)) pictographs.push(`${where(el)} "${text.slice(0, 24)}"`);
      // Text inside an SVG graphic scales with the graphic (card ranks, road letters).
      if (el.closest("svg")) continue;
      const px = parseFloat(getComputedStyle(el).fontSize);
      if (px < minText.px) minText = { px, text: text.slice(0, 32), where: where(el) };
    }

    const doc = document.documentElement;
    return {
      raster,
      pictographs,
      overflowX: doc.scrollWidth - innerWidth,
      overflowY: doc.scrollHeight - innerHeight,
      minText,
    };
  });
}

/**
 * Controls whose centre is not on screen, or is covered by something else.
 * With `scroll`, each control is scrolled into view first (for controls in a page's flow);
 * without it, the control must already be on screen (for pinned bars and sheets).
 */
async function blockedControls(page: Page, selectors: string[], scroll = false): Promise<string[]> {
  return page.evaluate(
    ({ selectors, scroll }) => {
      const where = (el: Element) =>
        `${el.tagName.toLowerCase()}.${(el.getAttribute("class") ?? "").split(" ")[0]}`;
      const bad: string[] = [];
      for (const selector of selectors) {
        const els = [...document.querySelectorAll(selector)];
        if (els.length === 0) bad.push(`${selector}: missing`);
        for (const el of els) {
          if (scroll) el.scrollIntoView({ block: "center", inline: "center" });
          const r = el.getBoundingClientRect();
          const x = r.left + r.width / 2;
          const y = r.top + r.height / 2;
          if (r.width < 1 || x < 0 || y < 0 || x > innerWidth || y > innerHeight) {
            bad.push(`${selector}: off screen`);
            continue;
          }
          const hit = document.elementFromPoint(x, y);
          if (!hit || !(hit === el || el.contains(hit))) {
            bad.push(`${selector}: covered by ${hit ? where(hit) : "nothing"}`);
          }
        }
      }
      return bad;
    },
    { selectors, scroll },
  );
}

async function resize(page: Page, [width, height]: Size): Promise<void> {
  await page.setViewportSize({ width, height });
  // Container queries apply at once; ResizeObserver layouts on the next frames.
  await page.waitForTimeout(350);
}

function expectVector(p: Probe, label: string): void {
  expect(p.raster, `${label}: raster graphics`).toEqual([]);
  expect(p.pictographs, `${label}: emoji or pictographic symbols`).toEqual([]);
  expect(p.overflowX, `${label}: wider than the screen`).toBeLessThanOrEqual(1);
}

function expectPhoneText(p: Probe, label: string): void {
  expect(
    p.minText.px,
    `${label}: "${p.minText.text}" (${p.minText.where}) is ${p.minText.px}px`,
  ).toBeGreaterThanOrEqual(PHONE_TEXT_MIN);
}

/**
 * A phone, tablet or laptop page at one size: vector, fits, readable, controls reachable.
 * `required` controls must be on screen; `optional` ones are checked when the page shows them.
 */
async function checkHandheld(
  page: Page,
  size: Size,
  label: string,
  required: string[],
  optional: string[] = [],
): Promise<void> {
  await resize(page, size);
  const where = `${label} ${size[0]}×${size[1]}`;
  const p = await probe(page);
  expectVector(p, where);
  expectPhoneText(p, where);
  const shown: string[] = [];
  for (const selector of optional) {
    if (await page.locator(selector).first().isVisible()) shown.push(selector);
  }
  expect(await blockedControls(page, [...required, ...shown]), `${where}: controls`).toEqual([]);
}

async function newPage(browser: Browser, [width, height]: Size, scale = 1): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: scale,
  });
  return context.newPage();
}

/** One bet and one result, so the roads, history, stats, cards and dice have something to draw. */
async function playOneRound(game: Game, dealer: Page, player: Page, tv: Page): Promise<void> {
  await openBets(dealer);
  if (game === "baccarat") {
    await placeFeltBet(player, "felt-zone-banker");
    await closeBetsIfOpen(dealer);
    await triggerVirtualDeal(dealer);
    await waitForVirtualReveal(dealer);
    await waitForVirtualReveal(tv);
    await expect(
      tv.locator('[data-testid="current-hand-panel"] .playing-card').first(),
    ).toBeVisible({
      timeout: 20_000,
    });
  } else if (game === "roulette") {
    await placeFeltBet(player, "felt-zone-red");
    await closeBetsIfOpen(dealer);
    await recordRoulettePocket(dealer, "17");
  } else if (game === "craps") {
    await player.getByTestId("chip-denom-100").click();
    await player.getByTestId("bet-zone-pass").click();
    await closeBetsIfOpen(dealer);
    await dealer.getByTestId("die-a-5").click();
    await dealer.getByTestId("die-b-2").click();
    const confirm = dealer.getByTestId("confirm-btn");
    await expect(confirm).toBeEnabled({ timeout: 10_000 });
    await confirm.click();
    // The TV shows the roll (or the dealer's next pick, which starts from it).
    await expect(tv.locator(".craps-display__live .die").first()).toBeVisible({ timeout: 10_000 });
  } else {
    const seat = player.getByTestId("seat-pick-1");
    if (await seat.isVisible().catch(() => false)) await seat.click();
    await placeFeltBet(player, "felt-zone-main");
    await closeBetsIfOpen(dealer);
    await enterBlackjackSeat(dealer, 1, "WIN");
    await enterDealerSeventeen(dealer);
    const confirm = dealer.getByTestId("confirm-btn");
    await expect(confirm).toBeEnabled({ timeout: 10_000 });
    await confirm.click();
  }
}

/** TV elements that must grow with the screen, measured by the dimension their content sets. */
const TV_KEYS: Record<Game, Record<string, { selector: string; dim: "w" | "h" }>> = {
  baccarat: {
    cards: { selector: '[data-testid="current-hand-panel"] .playing-card', dim: "h" },
  },
  roulette: { wheel: { selector: ".wheel-graphic", dim: "w" } },
  craps: { dice: { selector: ".craps-display__live .die", dim: "w" } },
  blackjack: { label: { selector: ".display-view__dealer-label", dim: "h" } },
};
const TV_SHARED = {
  header: { selector: ".display-shell__header", dim: "h" },
  qr: { selector: '[data-testid="display-qr-badge"] svg', dim: "w" },
  tile: { selector: '[data-testid="stat-tiles"] > *', dim: "h" },
} as const;

/** Minimum share of the screen's short side, at 1080p and on a portrait TV. */
const TV_FLOORS: Record<string, number> = { qr: 0.15, wheel: 0.6, cards: 0.18, dice: 0.12 };

async function readTv(page: Page, game: Game): Promise<Record<string, number>> {
  const keys = { ...TV_SHARED, ...TV_KEYS[game] };
  return page.evaluate((keys) => {
    const out: Record<string, number> = {};
    for (const [name, { selector, dim }] of Object.entries(keys)) {
      const el = document.querySelector(selector);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      out[name] = dim === "w" ? r.width : r.height;
    }
    return out;
  }, keys);
}

/** TV sizes once they hold still: results animate (the wheel spins, cards deal in). */
async function measureTv(page: Page, game: Game): Promise<Record<string, number>> {
  let last = await readTv(page, game);
  for (let i = 0; i < 20; i += 1) {
    await page.waitForTimeout(250);
    const next = await readTv(page, game);
    const same =
      Object.keys(next).length === Object.keys(last).length &&
      Object.entries(next).every(([k, v]) => Math.abs(v - (last[k] ?? -1)) < 0.5);
    if (same) return next;
    last = next;
  }
  return last;
}

/**
 * Baccarat roads, as on a casino board: each draws its whole grid across its box (within one
 * cell), and the newest marked column is inside the visible part of the box.
 */
async function roadProblems(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll(".baccarat-display .road-grid")].flatMap((grid, i) => {
      const svg = grid.querySelector("svg");
      const name =
        grid.getAttribute("data-testid") ??
        grid.parentElement?.getAttribute("data-testid") ??
        `road ${i}`;
      if (!svg) return [`${name}: no SVG`];
      const rows = Number((svg.getAttribute("viewBox") ?? "").split(" ")[3]);
      const drawn = svg.getBoundingClientRect();
      const cell = drawn.height / rows;
      const problems: string[] = [];
      if (drawn.width < grid.clientWidth - cell - 1) {
        problems.push(
          `${name}: grid is ${Math.round(drawn.width)}px of a ${grid.clientWidth}px box`,
        );
      }
      const marked = [...svg.querySelectorAll<SVGGElement>('[data-cell="occupied"]')];
      const newestCol = Math.max(-1, ...marked.map((g) => Number(g.dataset.col)));
      const newest = marked.find((g) => Number(g.dataset.col) === newestCol);
      if (newest) {
        const box = grid.getBoundingClientRect();
        const r = newest.getBoundingClientRect();
        if (r.left < box.left - 1 || r.right > box.left + grid.clientWidth + 1) {
          problems.push(`${name}: newest column (${newestCol}) is scrolled out of view`);
        }
      }
      return problems;
    }),
  );
}

async function checkTv(browser: Browser, tv: Page, code: string, game: Game): Promise<void> {
  const sizes: Record<string, Record<string, number>> = {};
  for (const [name, size] of [
    ["720p", TV_720],
    ["4k", TV_4K],
    ["portrait", TV_PORTRAIT],
    ["1080p", TV_1080],
  ] as const) {
    await resize(tv, size);
    const where = `${game} TV ${name}`;
    const p = await probe(tv);
    expectVector(p, where);
    expect(p.overflowY, `${where}: the board scrolls`).toBeLessThanOrEqual(1);
    const short = Math.min(size[0], size[1]);
    expect(
      p.minText.px,
      `${where}: "${p.minText.text}" (${p.minText.where}) is ${p.minText.px}px`,
    ).toBeGreaterThanOrEqual(TV_TEXT_MIN * short - 0.01);
    sizes[name] = await measureTv(tv, game);
    if (game === "baccarat") {
      expect(await roadProblems(tv), `${where}: roads`).toEqual([]);
    }
    if (name === "1080p" || name === "portrait") {
      for (const [key, share] of Object.entries(TV_FLOORS)) {
        const px = sizes[name][key];
        if (px === undefined) continue;
        expect(px, `${where}: ${key} is ${Math.round(px)}px`).toBeGreaterThanOrEqual(share * short);
      }
    }
  }

  test
    .info()
    .annotations.push({ type: `${game} TV sizes (px)`, description: JSON.stringify(sizes) });
  const base = sizes["1080p"];
  const expected = Object.keys({ ...TV_SHARED, ...TV_KEYS[game] });
  expect(Object.keys(base).sort(), `${game} TV: elements to measure`).toEqual(expected.sort());
  for (const key of expected) {
    const at4k = sizes["4k"][key] / base[key];
    const at720 = sizes["720p"][key] / base[key];
    expect(at4k, `${game} TV ${key}: 4K is ${at4k.toFixed(3)}× 1080p`).toBeGreaterThanOrEqual(1.9);
    expect(at4k, `${game} TV ${key}: 4K is ${at4k.toFixed(3)}× 1080p`).toBeLessThanOrEqual(2.1);
    expect(at720, `${game} TV ${key}: 720p is ${at720.toFixed(3)}× 1080p`).toBeGreaterThanOrEqual(
      0.62,
    );
    expect(at720, `${game} TV ${key}: 720p is ${at720.toFixed(3)}× 1080p`).toBeLessThanOrEqual(
      0.72,
    );
  }

  // A 2× pixel-density TV lays out exactly like a 1× one: sizes are CSS, never device pixels.
  // It also joins mid-session, after the dealer's live input (the late-joiner case).
  const sharp = await newPage(browser, TV_1080, 2);
  await sharp.goto(`/display/${code}`);
  await sharp.getByTestId("display-shell").waitFor({ timeout: 15_000 });
  const dense = await measureTv(sharp, game);
  for (const key of ["header", "qr", "tile"]) {
    const ratio = dense[key] / base[key];
    expect(ratio, `${game} TV ${key} at 2× density`).toBeGreaterThan(0.98);
    expect(ratio, `${game} TV ${key} at 2× density`).toBeLessThan(1.02);
  }
  expectVector(await probe(sharp), `${game} TV 1080p@2x`);
  await sharp.context().close();
}

/**
 * Every drawn number (0-36) covers exactly its straight tap zone, and both are at least
 * `minPx` on each side: 48px on phones (SPEC.md §22), the 44px tap size on a tablet.
 */
async function checkRouletteCells(player: Page, size: Size, minPx: number): Promise<void> {
  await resize(player, size);
  const where = `roulette felt ${size[0]}×${size[1]}`;
  const cells = await player.evaluate(() =>
    Array.from({ length: 37 }, (_, n) => {
      const box = (sel: string) => {
        const r = document.querySelector(sel)?.getBoundingClientRect();
        return r ? [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10) : null;
      };
      return {
        n,
        drawn: box(`[data-testid="player-felt-number-${n}"]`),
        zone: box(`[data-testid="felt-hit-straight:${n}"]`),
      };
    }),
  );
  for (const { n, drawn, zone } of cells) {
    expect(drawn, `${where}: number ${n} is drawn`).not.toBeNull();
    expect(zone, `${where}: number ${n} has a tap zone`).not.toBeNull();
    const [, , w = 0, h = 0] = drawn ?? [];
    expect(Math.min(w, h), `${where}: number ${n} is ${w}×${h}px`).toBeGreaterThanOrEqual(minPx);
    drawn?.forEach((v, i) => {
      expect(
        Math.abs(v - (zone?.[i] ?? Number.NaN)),
        `${where}: number ${n} drawn ${drawn} vs tap zone ${zone}`,
      ).toBeLessThanOrEqual(1);
    });
  }
}

/**
 * Taps on the felt land on what is drawn under the finger: the centre of 0, 17 and 36, the
 * line between two numbers, the corner of four. Phones get the vertical table, tablets the
 * horizontal one; both are checked.
 */
async function checkRouletteTaps(player: Page, size: Size, vertical: boolean): Promise<void> {
  await resize(player, size);
  const where = `roulette felt ${size[0]}×${size[1]}`;
  const result = await player.evaluate(() => {
    const cell = (n: string) => document.querySelector(`[data-testid="player-felt-number-${n}"]`);
    const centre = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    };
    const hitAt = (x: number, y: number) =>
      document
        .elementFromPoint(x, y)
        ?.closest("[data-testid^='felt-hit-']")
        ?.getAttribute("data-testid") ?? "nothing";
    const out: Record<string, string> = {};
    for (const n of ["0", "17", "36"]) {
      const el = cell(n);
      if (!el) {
        out[n] = "missing";
        continue;
      }
      el.scrollIntoView({ block: "center" });
      const c = centre(el);
      out[n] = hitAt(c.x, c.y);
    }
    const a = cell("17");
    const right = cell("18");
    const next = cell("20");
    const diagonal = cell("21");
    if (!a || !right || !next || !diagonal) return { out, vertical: null };
    a.scrollIntoView({ block: "center" });
    const [ca, cr, cn, cd] = [a, right, next, diagonal].map(centre);
    out["17|18"] = hitAt((ca.x + cr.x) / 2, (ca.y + cr.y) / 2);
    out["17|20"] = hitAt((ca.x + cn.x) / 2, (ca.y + cn.y) / 2);
    out["17+21"] = hitAt((ca.x + cd.x) / 2, (ca.y + cd.y) / 2);
    return { out, vertical: Math.abs(cn.y - ca.y) > Math.abs(cn.x - ca.x) };
  });
  expect(result.vertical, `${where}: table direction`).toBe(vertical);
  expect(result.out, `${where}: what each tap lands on`).toEqual({
    "0": "felt-hit-straight:0",
    "17": "felt-hit-straight:17",
    "36": "felt-hit-straight:36",
    "17|18": "felt-hit-split:17-18",
    "17|20": "felt-hit-split:17-20",
    "17+21": "felt-hit-corner:17-18-20-21",
  });

  // A real tap stakes the number under it.
  await player.getByTestId("chip-denom-100").click();
  const seventeen = player.getByTestId("player-felt-number-17");
  await seventeen.scrollIntoViewIfNeeded();
  const box = await seventeen.boundingBox();
  if (!box) throw new Error(`${where}: 17 has no box`);
  await player.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(player.getByTestId("felt-hit-straight:17"), `${where}: stake on 17`).toContainText(
    /\d/,
  );
  await player.getByTestId("chip-tray-clear").click();
}

/** Confirm on a physical table, Deal on a virtual one. */
const DEALER_CONTROLS = [
  '[data-testid="menu-btn"]',
  '[data-testid="confirm-btn"], [data-testid="deal-btn"]',
];
const DEALER_OPTIONAL = ['[data-testid="undo-btn"]'];
const PLAYER_CONTROLS = [".player-shell__tab"];
const PLAYER_OPTIONAL = ['[data-testid="bet-slip-place"]'];

for (const game of GAMES) {
  test(`${game}: dealer, player and TV stay vector, fit and scale`, async ({ browser }) => {
    test.setTimeout(180_000);
    const landing = await newPage(browser, [390, 844]);
    const { code, dealerToken } = await createTable(landing, {
      game,
      withPlayers: true,
      houseBank: true,
      // The virtual dealer deals real cards, so the TV shows a baccarat hand to measure.
      virtual: game === "baccarat",
    });
    await landing.context().close();

    const dealer = await newPage(browser, [390, 844]);
    await dealer.goto(`/dealer/${code}?t=${encodeURIComponent(dealerToken)}`);
    await dealer.getByTestId("dealer-shell").waitFor();
    const player = await newPage(browser, [390, 844]);
    await joinAsPlayer(player, code, "Ana", "#E53935");
    await admitIfPending(player, dealer);
    await waitForBankroll(player, 500);
    const tv = await newPage(browser, TV_1080);
    await tv.goto(`/display/${code}`);
    await tv.getByTestId("display-shell").waitFor();

    await test.step("one round", () => playOneRound(game, dealer, player, tv));
    await test.step("TV at 720p, 1080p, 4K, portrait and 2× density", () =>
      checkTv(browser, tv, code, game));
    await test.step("dealer on phones, a tablet and a laptop", async () => {
      await openBets(dealer);
      await dismissCardPicker(dealer);
      for (const size of [...PHONES, TABLET, LAPTOP]) {
        await checkHandheld(dealer, size, `${game} dealer`, DEALER_CONTROLS, DEALER_OPTIONAL);
      }
    });
    await test.step("player on phones and a tablet", async () => {
      for (const size of [...PHONES, TABLET]) {
        await checkHandheld(player, size, `${game} player`, PLAYER_CONTROLS, PLAYER_OPTIONAL);
      }
    });
    if (game === "roulette") {
      await test.step("roulette taps land on the number drawn", async () => {
        for (const size of PHONES) await checkRouletteCells(player, size, 48);
        await checkRouletteCells(player, TABLET, 44);
        await checkRouletteTaps(player, [390, 844], true);
        await checkRouletteTaps(player, TABLET, false);
      });
    }

    for (const page of [dealer, player, tv]) await page.context().close();
  });
}

test("start, create, table-created and join pages fit phones", async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await newPage(browser, [390, 844]);
  await page.goto("/");
  await page.getByTestId("landing-feedback").waitFor();
  for (const size of PHONES) {
    await resize(page, size);
    const where = `start page ${size[0]}×${size[1]}`;
    const p = await probe(page);
    expectVector(p, where);
    expectPhoneText(p, where);
    expect(
      await blockedControls(
        page,
        [".landing__host-actions button", '[data-testid="landing-feedback"]'],
        true,
      ),
      `${where}: controls`,
    ).toEqual([]);
  }

  await page.goto("/guide");
  await page.getByTestId("guide-page").waitFor();
  for (const size of [...PHONES, TABLET, LAPTOP]) {
    await resize(page, size);
    const where = `guide ${size[0]}×${size[1]}`;
    const p = await probe(page);
    expectVector(p, where);
    expectPhoneText(p, where);
    expect(await blockedControls(page, [".guide__button"], true), `${where}: buttons`).toEqual([]);
  }
  await page.goto("/");

  for (const size of [PHONES[0], PHONES[2]] as Size[]) {
    await resize(page, size);
    await page.evaluate(() => scrollTo(0, 0));
    await page.getByRole("button", { name: "Create Table" }).click();
    await page.getByTestId("landing-sheet").waitFor();
    const where = `create sheet ${size[0]}×${size[1]}`;
    expect(
      await blockedControls(page, [
        ".landing__sheet-actions .landing__primary",
        ".landing__sheet-close",
      ]),
      `${where}: Create and Cancel stay on screen`,
    ).toEqual([]);
    const rows = await page
      .locator(".landing__option")
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
    expect(Math.min(...rows), `${where}: choice rows are full-size taps`).toBeGreaterThanOrEqual(
      44,
    );
    await page.locator(".landing__sheet-close").click();
  }

  await resize(page, [390, 844]);
  const { code } = await createTable(page, { game: "roulette", withPlayers: true });
  const created = await probe(page);
  expectVector(created, "table-created page");
  expectPhoneText(created, "table-created page");
  const copyHeights = await page
    .locator(".table-created__copy")
    .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
  expect(Math.min(...copyHeights), "copy buttons are full-size taps").toBeGreaterThanOrEqual(44);

  const join = await newPage(browser, [360, 640]);
  await join.goto(`/play/${code}`);
  await join.getByTestId("player-name-input").waitFor();
  for (const size of [PHONES[0], PHONES[2]] as Size[]) {
    await checkHandheld(join, size, "join page", ['[data-testid="join-btn"]']);
  }
  await join.context().close();
  await page.context().close();
});

/** Hot, cold and percentage entries of the roulette board that aren't drawn whole. */
async function cutOffStats(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const wheel = document.querySelector(".wheel-graphic")!.getBoundingClientRect();
    const entries = document.querySelectorAll(".display-view__hotcold-row, .display-view__pct");
    if (entries.length !== 23) return [`${entries.length} entries, not 10 numbers + 13 shares`];
    return [...entries].flatMap((entry) => {
      const r = entry.getBoundingClientRect();
      const name = [...entry.children].map((part) => part.textContent).join(" ");
      if (r.left < wheel.right && r.right > wheel.left && r.top < wheel.bottom - 1) {
        if (r.bottom > wheel.top) return [`${name} overlaps the wheel`];
      }
      if (entry.scrollWidth > entry.clientWidth + 1) return [`${name} is wider than its box`];
      for (let box = entry.parentElement; box; box = box.parentElement) {
        const { display, overflowY } = getComputedStyle(box);
        if (overflowY === "visible" || display === "contents") continue;
        const b = box.getBoundingClientRect();
        if (r.bottom > b.bottom + 1 || r.right > b.right + 1) return [`${name} is cut off`];
      }
      return [];
    });
  });
}

/**
 * Solo's display pane is nearly square, so its tiles go below the board and leave a board
 * wider than tall: the board still gets a big wheel beside every number and percentage, and the
 * baccarat board and each of its roads fit their areas.
 */
async function expectSoloBoard(page: Page, game: Game, size: Size): Promise<void> {
  const where = `${game} Solo board ${size.join("×")}`;
  if (game === "roulette") {
    const share = await page.evaluate(() => {
      const pane = document.querySelector(".solo__display")?.getBoundingClientRect();
      const wheel = document.querySelector(".wheel-graphic")?.getBoundingClientRect();
      if (!pane || !wheel) return 0;
      return Math.min(wheel.width, wheel.height) / Math.min(pane.width, pane.height);
    });
    expect(share, `${where}: wheel size / pane short side`).toBeGreaterThanOrEqual(0.35);
    expect(await cutOffStats(page), `${where}: stats cut off or under the wheel`).toEqual([]);
  }
  if (game === "baccarat") {
    const spills = await page.evaluate(() =>
      [
        ".baccarat-display",
        ".display-view__bead",
        ".display-view__big-road-wrap",
        ".display-view__eye",
        ".display-view__small",
        ".display-view__pig",
      ].flatMap((sel) => {
        const el = document.querySelector(sel);
        if (!el) return [`${sel} missing`];
        return el.scrollHeight > el.clientHeight + 1
          ? [`${sel} ${el.scrollHeight}px in ${el.clientHeight}px`]
          : [];
      }),
    );
    expect(spills, `${where}: the board or a road spilling out of its area`).toEqual([]);
  }
}

test("every item of the dealer menu can be reached", async ({ browser }) => {
  test.setTimeout(60_000);
  // With players, the Players and Bank buttons move the Menu button along the toolbar.
  for (const options of [{}, { withPlayers: true, houseBank: true }]) {
    const landing = await browser.newPage();
    const { code, dealerToken } = await createTable(landing, options);
    await landing.close();
    const dealer = await browser.newPage();
    await dealer.goto(`/dealer/${code}?t=${encodeURIComponent(dealerToken)}`);
    await dealer.getByTestId("dealer-shell").waitFor();
    await dealer.getByTestId("menu-btn").click();
    for (const [width, height] of [...PHONES, TABLET, TV_720, LAPTOP]) {
      await resize(dealer, [width, height]);
      const items = dealer.getByTestId("dealer-menu-panel").locator("button, a");
      expect(await items.count()).toBeGreaterThan(5);
      for (const item of await items.all()) {
        await item.scrollIntoViewIfNeeded();
        await expect(item, `menu item at ${width}×${height}`).toBeInViewport({ ratio: 0.95 });
      }
    }
    await dealer.close();
  }
});

test("Solo stays vector and fits a phone and a laptop", async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await newPage(browser, [390, 844]);
  for (const game of GAMES) {
    await resize(page, [390, 844]);
    await startFreshSolo(page, game);
    for (const size of [[390, 844], TV_720, LAPTOP, TV_1080, TV_4K] as Size[]) {
      await resize(page, size);
      expectVector(await probe(page), `${game} Solo ${size[0]}×${size[1]}`);
      if (size[0] >= TV_720[0]) await expectSoloBoard(page, game, size);
    }
  }
  await page.context().close();
});

/** A long shoe: 70 hands that alternate, so the big road outgrows any box. */
const LONG_SHOE = Array.from({ length: 70 }, (_, i) => (i % 9 === 4 ? "T" : i % 2 ? "P" : "B"));

test("baccarat roads fill their boxes and keep the newest column in view", async ({ browser }) => {
  test.setTimeout(90_000);
  const page = await newPage(browser, LAPTOP);
  await startFreshSolo(page, "baccarat");
  for (const size of [LAPTOP, TV_1080] as Size[]) {
    await resize(page, size);
    expect(await roadProblems(page), `empty shoe ${size.join("×")}`).toEqual([]);
  }

  await dismissCardPicker(page);
  await dealerPane(page).getByTestId("menu-btn").click();
  await page.getByTestId("menu-import").click();
  await page.getByTestId("prompt-sheet-input").fill(LONG_SHOE.join(" "));
  await page.getByTestId("prompt-sheet-confirm").click();
  await expect(
    page.locator('[data-testid="big-road"] [data-cell="occupied"]').first(),
  ).toBeVisible();
  await dismissCardPicker(page);

  for (const size of [TV_1080, LAPTOP] as Size[]) {
    await resize(page, size);
    const where = `long shoe ${size.join("×")}`;
    const overflow = await page.evaluate(() => {
      const grid = document.querySelector('[data-testid="big-road"]');
      return grid ? grid.scrollWidth - grid.clientWidth : 0;
    });
    expect(overflow, `${where}: the big road outgrows its box`).toBeGreaterThan(0);
    expect(await roadProblems(page), where).toEqual([]);
  }
  await page.context().close();
});

/** More results than the roulette board has room for. */
const MANY_SPINS = "17 0 32 5 17 20 8 11 30 2 35 9 14 22 31 7 18 25 3 36";

/** The LAST discs the board shows: how many are whole, and how many are cut by its edge. */
async function lastDiscs(page: Page): Promise<{ whole: number; cut: number }> {
  return page.evaluate(() => {
    const box = document.querySelector(".display-view__history-col")!.getBoundingClientRect();
    const counts = { whole: 0, cut: 0 };
    for (const disc of document.querySelectorAll(
      ".display-view__history-col .display-view__chip",
    )) {
      const r = disc.getBoundingClientRect();
      if (r.top >= box.bottom - 1 || r.left >= box.right - 1) continue;
      const whole = r.bottom <= box.bottom + 1 && r.right <= box.right + 1;
      counts[whole ? "whole" : "cut"] += 1;
    }
    return counts;
  });
}

test("a long roulette session shows whole discs and every percentage", async ({ browser }) => {
  test.setTimeout(120_000);
  const importSpins = async (dealer: Page) => {
    await dealer.getByTestId("menu-btn").click();
    await dealer.getByTestId("menu-import").click();
    await dealer.getByTestId("prompt-sheet-input").fill(MANY_SPINS);
    await dealer.getByTestId("prompt-sheet-confirm").click();
  };
  const expectBoard = async (page: Page, where: string, atLeast: number) => {
    await expect(page.locator(".display-view__header")).toContainText("Spins 20");
    const discs = await lastDiscs(page);
    expect(discs.cut, `${where}: discs cut in half`).toBe(0);
    expect(discs.whole, `${where}: whole discs`).toBeGreaterThanOrEqual(atLeast);
    expect(await cutOffStats(page), `${where}: stats cut off or under the wheel`).toEqual([]);
  };

  // Solo, without and then with players on this device, whose bets add a line under the board.
  const solo = await newPage(browser, TV_1080);
  await startFreshSolo(solo, "roulette");
  await importSpins(solo);
  for (const players of [false, true]) {
    if (players) await solo.getByTestId("local-players-toggle").locator("input").check();
    for (const size of [TV_720, LAPTOP, TV_1080, TV_4K] as Size[]) {
      await resize(solo, size);
      const where = `Solo ${size.join("×")}${players ? " with players" : ""}`;
      await expectBoard(solo, where, 3);
    }
  }
  await solo.context().close();

  const host = await newPage(browser, LAPTOP);
  const { code, dealerToken } = await createTable(host, { game: "roulette" });
  await host.goto(`/dealer/${code}?t=${encodeURIComponent(dealerToken)}`);
  await importSpins(host);
  const tv = await newPage(browser, TV_1080);
  await tv.goto(`/display/${code}`);
  for (const size of [TV_720, TV_1080, TV_PORTRAIT] as Size[]) {
    await resize(tv, size);
    await expectBoard(tv, `TV ${size.join("×")}`, 10);
  }
  await host.context().close();
  await tv.context().close();
});

/** The board's height on each page of the "more stats" panel, which changes every 6 seconds. */
async function boardHeights(page: Page): Promise<number[]> {
  const heights: number[] = [];
  for (let turn = 0; turn < 5; turn += 1) {
    if (turn > 0) await page.clock.runFor(6_000);
    const box = await page.locator(".display-shell__module").boundingBox();
    heights.push(Math.round(box?.height ?? 0));
  }
  return heights;
}

test("the board keeps its size while the extra stats change", async ({ browser }) => {
  test.setTimeout(120_000);
  const solo = await newPage(browser, LAPTOP);
  await solo.clock.install();
  for (const game of GAMES) {
    await startFreshSolo(solo, game);
    for (const size of [[1280, 720], TV_1080] as Size[]) {
      await resize(solo, size);
      const heights = await boardHeights(solo);
      expect(new Set(heights).size, `${game} Solo ${size.join("×")}: ${heights}`).toBe(1);
    }
  }
  await solo.context().close();

  // With players, their list sits under the stats, so it would push the board too.
  const tv = await newPage(browser, TV_PORTRAIT);
  await tv.clock.install();
  for (const game of GAMES) {
    const host = await newPage(browser, LAPTOP);
    const { code, dealerToken } = await createTable(host, { game, withPlayers: true });
    await host.goto(`/dealer/${code}?t=${encodeURIComponent(dealerToken)}`);
    await host.getByTestId("dealer-shell").waitFor();
    await tv.goto(`/display/${code}`);
    await tv.getByTestId("display-shell").waitFor();
    // Until the TV hears that the dealer is here, a strip above the board says so.
    await expect(tv.getByTestId("dealer-waiting")).toBeHidden();
    for (const [name, color] of [
      ["", ""],
      ["Ana", "#E53935"],
      ["Ben", "#1E88E5"],
      ["Cy", "#43A047"],
    ] as const) {
      if (name) {
        const player = await newPage(browser, PHONES[0]!);
        await joinAsPlayer(player, code, name, color);
        await admitIfPending(player, host);
        await expect(tv.getByTestId("display-shell")).toContainText(name);
        await player.context().close();
      }
      const heights = await boardHeights(tv);
      expect(new Set(heights).size, `${game} portrait TV, last in "${name}": ${heights}`).toBe(1);
    }
    await host.context().close();
  }
  await tv.context().close();
});
