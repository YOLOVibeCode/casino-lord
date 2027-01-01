import { Chip, Icon } from "@casino-lord/ui";
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { GameId } from "@casino-lord/core";
import { AnimationLayer } from "../animation/AnimationLayer.js";
import { openFeedback } from "../feedback.js";
import { QrCode } from "../sync/QrCode.js";
import { tableUrl } from "../sync/urls.js";
import { GameArt } from "./GameArt.js";
import "./guide.css";

const REPO = "https://github.com/YOLOVibeCode/casino-lord";
/** Opens the start page's form with what a party needs already chosen. */
const START_URL = "/?party=roulette";
const SAMPLE_CODE = "K7X2PQ";
const CALLOUT_EVERY_MS = 5_000;
const CALLOUT_MS = 2_600;

/** The game's own NO MORE BETS, played again and again on a small TV. */
function CalloutDemo() {
  const [run, setRun] = useState(0);
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => setRun((n) => n + 1), CALLOUT_EVERY_MS);
    return () => clearInterval(timer);
  }, []);
  return (
    <AnimationLayer
      segments={[
        {
          id: `callout-${run}`,
          style: "callout",
          color: "#e0142b",
          intensity: 1,
          durationMs: CALLOUT_MS,
          text: "NO MORE BETS",
          phase: "main",
        },
      ]}
    />
  );
}

function Tv({ children }: { children: ComponentChildren }) {
  return (
    <div class="guide-tv">
      <div class="guide-tv__screen">{children}</div>
    </div>
  );
}

function Step({
  number,
  title,
  art,
  children,
}: {
  number: number;
  title: string;
  art: ComponentChildren;
  children: ComponentChildren;
}) {
  return (
    <li class="guide__step">
      <div class="guide__step-text">
        <h3>
          <span class="guide__number">{number}</span>
          {title}
        </h3>
        {children}
      </div>
      <div class="guide__art" aria-hidden="true">
        {art}
      </div>
    </li>
  );
}

const GAMES: { id: GameId; name: string; how: ComponentChildren }[] = [
  {
    id: "roulette",
    name: "Roulette",
    how: (
      <>
        <p>
          <strong>The easiest to start with.</strong> Bet on <b>RED</b> or <b>BLACK</b> and you win
          as much as you bet.
        </p>
        <p>
          Feeling lucky? A single number pays 35 times your bet. It is placed the moment you tap it.
        </p>
      </>
    ),
  },
  {
    id: "blackjack",
    name: "Blackjack",
    how: (
      <>
        <p>
          <strong>Pick a seat, then bet.</strong> Get closer to 21 than the dealer without going
          over.
        </p>
        <p>
          On your turn, tap <b>Hit</b> for another card or <b>Stand</b> to stop.
        </p>
      </>
    ),
  },
  {
    id: "craps",
    name: "Craps",
    how: (
      <>
        <p>
          <strong>
            Bet on <b>PASS LINE</b>, then somebody rolls.
          </strong>{" "}
          A 7 or 11 wins. A 2, 3 or 12 loses.
        </p>
        <p>
          Any other number is the point: it has to come again before a 7. Here every tap is a bet,
          without <b>PLACE</b>.
        </p>
      </>
    ),
  },
  {
    id: "baccarat",
    name: "Baccarat",
    how: (
      <>
        <p>
          <strong>Guess which hand ends closer to 9:</strong> <b>PLAYER</b> or <b>BANKER</b>.
        </p>
        <p>
          <b>TIE</b> pays 8 times your bet, but it is rare.
        </p>
      </>
    ),
  },
];

/** For somebody who got the link from a friend and has never seen the app. */
export function GuidePage(_props: { path?: string }) {
  useEffect(() => {
    const before = document.title;
    document.title = "How to play · Casino Lord";
    return () => {
      document.title = before;
    };
  }, []);

  return (
    <main class="guide" data-testid="guide-page">
      <a class="guide__home with-icon" href="/">
        <Icon name="back" />
        <span>Casino Lord</span>
      </a>

      <header class="guide__hero">
        <div>
          <h1>Casino night in two minutes</h1>
          <p class="guide__lead">
            Your phone runs the table. Your TV shows the board. Your friends bet from their own
            phones.
          </p>
          <p>Free, with nothing to install and no sign-up. Play chips only, never real money.</p>
          <div class="guide__actions">
            <a class="guide__button guide__button--main" href={START_URL} data-testid="guide-start">
              Start a table
            </a>
            <a class="guide__button" href="#bet">
              I'm a guest
            </a>
          </div>
        </div>
        <figure class="guide__scan">
          <QrCode value={tableUrl("/guide")} label="QR code that opens this page on your phone" />
          <figcaption>Scan to open this on your phone</figcaption>
        </figure>
      </header>

      <section aria-labelledby="host">
        <h2 id="host">Host a table</h2>
        <ol class="guide__steps">
          <Step
            number={1}
            title="Create a table on your phone"
            art={
              <div class="guide-phone">
                <span class="guide-phone__choice">Roulette</span>
                <span class="guide-phone__choice">With players</span>
                <span class="guide-phone__choice">Virtual</span>
                <span class="guide-phone__button">Create</span>
              </div>
            }
          >
            <p>
              Tap <a href={START_URL}>Start a table</a>, pick a game and tap <b>Create</b>. The app
              deals the cards, rolls the dice and spins the wheel.
            </p>
            <p class="guide__note">
              Starting from the home page? Choose <b>With players</b> and <b>Virtual</b> yourself.
            </p>
          </Step>
          <Step
            number={2}
            title="Put the board on your TV"
            art={
              <Tv>
                <GameArt game="roulette" />
                <span class="guide-tv__code">{SAMPLE_CODE}</span>
              </Tv>
            }
          >
            <p>
              In the TV's browser, open <b>{new URL(tableUrl("/")).host}</b>. Tap <b>Join</b> and
              type the code from your phone. Then tap <b>Continue</b>, <b>Staff</b> and{" "}
              <b>Join as Display</b>.
            </p>
            <p class="guide__note">No TV? A laptop works too, or skip this step.</p>
          </Step>
          <Step
            number={3}
            title="Let your friends in"
            art={
              <Tv>
                <span class="guide-tv__qr">
                  <QrCode value={tableUrl("/guide")} label="" />
                </span>
                <span class="guide-tv__players">
                  <span>Ana 500</span>
                  <span>Ben 500</span>
                </span>
              </Tv>
            }
          >
            <p>
              They point their camera at the code on the TV and pick a name. Everybody starts with
              500 chips.
            </p>
            <p class="guide__note">
              They can also tap <b>Join</b> on their phone and type the table code.
            </p>
          </Step>
          <Step
            number={4}
            title="Open the bets, then spin"
            art={
              <Tv>
                <GameArt game="roulette" />
                <CalloutDemo />
              </Tv>
            }
          >
            <p>
              On your phone, tap <b>Open Dealer here</b>, then <b>OPEN BETS</b>. When everybody has
              bet, tap <b>SPIN</b>, <b>DEAL</b> or <b>ROLL</b>.
            </p>
            <p>The app pays the winners, and the next round opens by itself.</p>
          </Step>
        </ol>
      </section>

      <section aria-labelledby="bet">
        <h2 id="bet">How to bet</h2>
        <p class="guide__bet-line">
          <span>
            Wait for <b>BETS OPEN</b>
          </span>
          <span>
            <Chip denom={25} size="sm" /> Tap a chip
          </span>
          <span>Tap where to bet</span>
          <span>
            Tap <b>PLACE</b>
          </span>
        </p>
        <div class="guide__games">
          {GAMES.map((game) => (
            <article key={game.id} class="guide__game">
              <GameArt game={game.id} />
              <h3>{game.name}</h3>
              {game.how}
            </article>
          ))}
        </div>
      </section>

      <section aria-labelledby="dealer">
        <h2 id="dealer">When you are the dealer</h2>
        <dl class="guide__tips">
          <div>
            <dt>Somebody is out of chips</dt>
            <dd>
              Tap <b>Bank</b>, choose them, then <b>Issue to player</b>.
            </dd>
          </div>
          <div>
            <dt>Somebody comes late</dt>
            <dd>
              The code stays on the TV. It is also under <b>Menu</b>, <b>Show QR</b>.
            </dd>
          </div>
          <div>
            <dt>You have real cards, dice or a wheel</dt>
            <dd>
              Choose <b>Physical</b> when you create the table, and tap in each result. Wrong one?
              Tap <b>Undo last</b> twice, and the app pays again.
            </dd>
          </div>
          <div>
            <dt>The night is over</dt>
            <dd>
              Tap <b>Menu</b>, then <b>End Session</b>. The TV shows who won.
            </dd>
          </div>
        </dl>
      </section>

      <section class="guide__help" aria-labelledby="help">
        <h2 id="help">Something not right?</h2>
        <p>
          This app is new, and your night is how it gets better. Tell us what you tapped, what you
          expected and what happened.
        </p>
        <div class="guide__actions">
          <a
            class="guide__button guide__button--main"
            href={`${REPO}/issues/new/choose`}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="guide-report"
          >
            Report it on GitHub
          </a>
          <button
            type="button"
            class="guide__button"
            data-testid="guide-feedback"
            onClick={() => openFeedback()}
          >
            Send feedback
          </button>
        </div>
        <p class="guide__note">
          GitHub needs a free account; feedback doesn't. Never share the dealer's link: anyone who
          has it can run your table.
        </p>
      </section>

      <footer class="guide__footer">
        <a href={`${REPO}#how-to-use-it`} target="_blank" rel="noopener noreferrer">
          Everything in detail: the full guide
        </a>
      </footer>
    </main>
  );
}
