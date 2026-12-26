import "./number-disc.css";

export type DiscTone = "red" | "black" | "green" | "void";

export interface NumberDiscProps {
  /** The number shown; "—" for a void spin. */
  value: string;
  tone: DiscTone;
  /** Spoken name. Default: "17 black". */
  label?: string;
  class?: string;
  testId?: string;
}

const TONE_NAME: Record<DiscTone, string> = {
  red: "red",
  black: "black",
  green: "green",
  void: "no result",
};

/**
 * A result disc (roulette spins): a filled circle in the pocket's colour with its number,
 * drawn as SVG so the number grows with the disc. Black discs get a light ring so they
 * stand out on dark panels. Size it with --disc-size (default 2.5em).
 */
export function NumberDisc({ value, tone, label, class: extraClass, testId }: NumberDiscProps) {
  const fontSize = value.length > 1 ? 16 : 19;
  return (
    <svg
      class={`number-disc number-disc--${tone}${extraClass ? ` ${extraClass}` : ""}`}
      viewBox="0 0 40 40"
      role="img"
      aria-label={label ?? (tone === "void" ? TONE_NAME.void : `${value} ${TONE_NAME[tone]}`)}
      {...(testId ? { "data-testid": testId } : {})}
    >
      <circle class="number-disc__face" cx="20" cy="20" r="19" />
      <circle class="number-disc__ring" cx="20" cy="20" r="16.4" fill="none" />
      <text
        class="number-disc__value"
        x="20"
        y="20"
        dy="0.35em"
        text-anchor="middle"
        font-size={fontSize}
        aria-hidden="true"
      >
        {value}
      </text>
    </svg>
  );
}
