# Casino Lord

Multi-game electronic casino table system: a dealer phone records (or virtually deals) results, a TV shows the live scoreboard, and — optionally — a room full of people join from their phones to bet with play chips.

Games: Baccarat · Roulette · Craps · Blackjack.

**Play chips only. No real money, ever.**

## How to use it

Open **[casinonight.app](https://casinonight.app)** in a browser. There is nothing to install and no account.

You bring the cards, wheel or dice, and the app keeps score. Or it can [deal for you](#let-the-app-deal).

### Try it alone first

On the start page, tap **Solo** under a game. On a wide screen the dealer's controls are on the left and the TV board is on the right. Record a few results and watch the board. Solo stays on that one device: phones can't join it.

### Host a game night

You need a TV or laptop for the board and a phone for the dealer. Players use their own phones.

1. **Create the table.** On the dealer's phone, tap **Create Table** and pick a game. Choose **With players**, tick **House bank**, and tap **Create**. You get a six-character table code. For a scoreboard with no betting, choose **Dealer only**, skip steps 4 and 5, and in step 6 just record each result.
2. **Put the board on the TV.** Open the site in the TV's browser, tap **Join**, type the code, then tap **Continue**, **Staff** and **Join as Display**. Tap the board to fill the screen.
3. **Open the dealer's controls.** Back on the dealer's phone, tap **Open Dealer here**. Keep that link and its QR code private: anyone who has them can run the table.
4. **Let players in.** They scan the code on the TV, or open the site, tap **Join** and type the table code. Each one picks a name and a colour.
5. **Check the chips.** Each player starts with 500, unless you set another buy-in when you made the table. To give more, the dealer taps **Bank**.
6. **Play a round.**
   - The dealer taps **OPEN BETS**.
   - Players tap a chip, tap where to bet, then **PLACE**. (In craps, the tap on the table is the bet. In blackjack, pick a seat first.)
   - The dealer taps **CLOSE BETS**, plays the hand, spin or roll, and [records the result](#record-a-result).
   - The app pays the winners, and the TV and every phone update.
7. **Finish.** Open **Menu** and choose **End Session**. The TV shows the final leaderboard, and the dealer gets a copy of the night's results.

### Record a result

| Game | What the dealer taps |
| --- | --- |
| Baccarat | **P**, **B** or **T** for who won. Or enter the cards one by one, then **CONFIRM**. |
| Roulette | The winning number, then **CONFIRM**. |
| Craps | The two dice, then **CONFIRM**. **Total mode** records a total with one tap. |
| Blackjack | Each seat, then how it did (**WIN**, **LOSE**, **PUSH**, **BJ**…). Then the dealer's cards, and **CONFIRM**. |

In blackjack, the dealer's total alone (17 to 21, **BJ** or **BUST**) is enough when nobody is betting. Once players have bets, the app asks how each of their seats did, so it knows who to pay.

### Let the app deal

No cards or dice? Choose **Virtual** under Outcome when you create the table. The dealer then has one button: **DEAL**, **SPIN** or **ROLL**. In craps the shooter rolls from their own phone, and in blackjack each player plays their own hand. Every virtual shoe or session can be checked afterwards on the [Verify page](https://casinonight.app/verify).

### Fix a problem

| Problem | What to do |
| --- | --- |
| Wrong result | Tap **Undo last** twice, then record the right one. For an older one: **Menu**, **History**, tap the result, then **Edit** or **Delete**. |
| New cards, or a new shooter | **Menu**, then **New Shoe**, **New Session** or **New Shooter**. |
| Someone arrives late | **Menu**, then **Show QR**. |
| A player lost their phone or their place | **Players**, then **Reissue link**. Their chips are still there. |
| A player runs out of chips | **Bank**, choose the player, then **Issue to player**. |
| You closed the dealer page | On the same phone, open the start page and look under **Your tables**. |

On a keyboard: **Enter** confirms, **Z** undoes and **N** starts a new shoe, session or shooter. In baccarat, **P**, **B** and **T** record the winner.

### Run it on your own computer

This serves the whole app from your computer to phones and TVs on the same Wi-Fi. You need Node 22 and pnpm 10 (see [Development](#development)).

```bash
pnpm install --frozen-lockfile
VITE_SYNC_URL=/ pnpm build
mkdir -p data
SQLITE_PATH=data/casino-lord.db pnpm start
```

Find your computer's address (`ipconfig getifaddr en0` on a Mac), then open `http://<that address>:3000` on every device, **including the computer**. Don't use `localhost`: the QR codes repeat the address you opened, and a phone can't reach `localhost`.

Tables are saved in `data/`. To keep nothing, start it with `PERSIST=memory pnpm start` instead.

## Status

Live: [casinonight.app](https://casinonight.app) (also served at [vegasnight.app](https://vegasnight.app) and [casinolord.app](https://casinolord.app) — same deployment, three domains). Check what's actually running with `GET /healthz` or `GET /version.json` on any of them; both are more current than any date in this file.

Milestones M1–M9 are complete; M10 (polish) is in progress.

| # | Milestone | Status |
| --- | --- | --- |
| M1 | Core + Baccarat engine | Complete |
| M2 | Solo Baccarat | Complete |
| M3 | Sync | Complete |
| M4 | Animations | Complete |
| M5 | Player Mode core | Complete |
| M6 | Virtual Dealer | Complete |
| M7 | Roulette | Complete |
| M8 | Craps | Complete |
| M9 | Blackjack | Complete |
| M10 | Polish (themes, ZH labels, PWA, device matrix, visual regression, session export) | In progress — visual regression covers every game at 720p, 1080p and 4K, its dealer, and its felt on two phone sizes, in the default layout only. |

See [`SPEC.md`](SPEC.md) §29 for full milestone scope.

## Specifications

| Document | Scope |
| --- | --- |
| [`SPEC.md`](SPEC.md) | Platform: tables, Dealer / Display / Player roles, participation modes, banks and betting rounds, virtual outcomes with commit–reveal fairness, sync protocol, game-module contract, deployment. |
| [`SPEC-BACCARAT.md`](SPEC-BACCARAT.md) | Six-slot card entry, Punto Banco engine, roads (bead plate, big road, big eye boy, small road, cockroach pig), bets, virtual shoe. |
| [`SPEC-ROULETTE.md`](SPEC-ROULETTE.md) | Number entry, results board, wheel, hot/cold and property stats, full inside/outside/call bet felt, virtual spin. |
| [`SPEC-CRAPS.md`](SPEC-CRAPS.md) | Dice entry, pass-line state machine, puck and point boxes, shooter stats, working bets, shooter-rolls-from-phone. |
| [`SPEC-BLACKJACK.md`](SPEC-BLACKJACK.md) | Multi-seat card entry, hand engine, dealer play validation, player seats and actions, virtual shoe. |
| [`SPEC-PLATFORM-v2.md`](SPEC-PLATFORM-v2.md) | Superseded 2.0 platform baseline, retained for the shell, calculator, persistence and theme behaviours that `SPEC.md` references as "v2.0". |
| [`ONBOARDING.md`](ONBOARDING.md) | Every way a person gets into a table (QR, code, reissue link, reconnect), what breaks at each step, and where the test for it lives. Not a spec — a map of the actual join/reconnect/timeout behaviour and its coverage. |

## Development

Requires Node 22 (`.nvmrc`) and pnpm 10 (`corepack enable`).

```bash
pnpm install --frozen-lockfile
pnpm check          # typecheck + lint + test — what CI runs
```

> **Node 26 gotcha:** on Node 26+ the built-in `localStorage` global shadows jsdom's, and a few unit tests that touch `localStorage` directly (`dealer-token.test.ts`, `LandingPage.test.tsx`) fail for reasons unrelated to the code under test. Use the `.nvmrc` version (Node 22) locally; CI already does.

| Command | Purpose |
| --- | --- |
| `pnpm typecheck` | `tsc --noEmit` in every package |
| `pnpm lint` / `pnpm format` | Prettier check / fix |
| `pnpm test` / `pnpm test:watch` | Vitest, all packages |
| `pnpm e2e` | Playwright end-to-end suite (`e2e/`) — boots a production-style build against an in-memory sync server |
| `pnpm e2e:update` | Same, regenerating visual-regression baselines |
| `pnpm build` | Vite web bundle, then `tsc` for sync. Set `VITE_SYNC_URL=/` for a build that can host tables. |
| `pnpm start` | Run the built sync server (`apps/sync/dist/main.js`), serving the built web app. Set `SQLITE_PATH` or `PERSIST=memory` ([example](#run-it-on-your-own-computer)): the default database folder, `/data`, is the production volume. |
| `pnpm stamp` | Write `apps/web/dist/version.json` (what `/version.json` reports in production) |

Layout is a pnpm workspace: `packages/core` (platform primitives), `packages/game-*` (one `GameModule` per game), `packages/ui` (shared inputs), `apps/web` (Preact SPA), `apps/sync` (Fastify + Socket.IO relay and Virtual Dealer), `e2e` (Playwright end-to-end tests, run against a built instance, separate from each package's own Vitest unit tests). Packages are added as milestones land.

## Contributing and agents

Work happens on feature branches with PRs into `main`; CI must pass. [`AGENTS.md`](AGENTS.md) is the onboarding document for anyone — human or Cursor Cloud Agent — making a change: where the truth is, the commands, conventions, and hard limits. `.cursor/hooks.json` enforces the git and deploy limits inside agent VMs.
