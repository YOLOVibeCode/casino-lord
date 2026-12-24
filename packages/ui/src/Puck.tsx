import "./puck.css";

export interface PuckProps {
  on: boolean;
  class?: string;
  testId?: string;
}

/**
 * The craps puck: white "ON" over the point, black "OFF" between points. SVG, so the label
 * grows with the puck. Size it with --puck-size (default 1.75em).
 */
export function Puck({ on, class: extraClass, testId }: PuckProps) {
  return (
    <svg
      class={`puck puck--${on ? "on" : "off"}${extraClass ? ` ${extraClass}` : ""}`}
      viewBox="0 0 40 40"
      role="img"
      aria-label={on ? "Puck on" : "Puck off"}
      {...(testId ? { "data-testid": testId } : {})}
    >
      <circle class="puck__rim" cx="20" cy="20" r="19" />
      <circle class="puck__face" cx="20" cy="20" r="15.5" />
      <text
        class="puck__label"
        x="20"
        y="20"
        dy="0.35em"
        text-anchor="middle"
        font-size={on ? 14 : 12}
        aria-hidden="true"
      >
        {on ? "ON" : "OFF"}
      </text>
    </svg>
  );
}
