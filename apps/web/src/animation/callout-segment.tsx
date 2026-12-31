import { useId, useRef } from "preact/hooks";
import { layoutCallout } from "./callout-layout.js";
import { useEffectBox } from "./effect-box.js";
import "./callout.css";

const RAYS = 20;
/** Eight edge spots on a chip: its ring (2π × 9) in 16 equal dashes and gaps. */
const SPOT_DASH = `${(Math.PI * 18) / 16} ${(Math.PI * 18) / 16}`;

export interface CalloutSegmentProps {
  text: string;
  color: string;
  intensity: 1 | 2 | 3;
  durationMs: number;
}

function wedge(radius: number, index: number): string {
  const half = Math.PI / RAYS / 2;
  const angle = (index / RAYS) * Math.PI * 2;
  const point = (a: number) => `${Math.cos(a) * radius} ${Math.sin(a) * radius}`;
  return `M0 0L${point(angle - half)}L${point(angle + half)}Z`;
}

/**
 * A casino marquee that slams together over the board: two halves meet in the middle, chips fly
 * out, rays turn behind it, bulbs chase along its edges and the words land one after the other.
 */
export function CalloutSegment({ text, color, intensity, durationMs }: CalloutSegmentProps) {
  const ref = useRef<SVGSVGElement>(null);
  const box = useEffectBox(ref);
  const id = useId();
  const style = { "--anim-color": color, "--anim-duration": `${durationMs}ms` };
  if (!box) {
    return (
      <svg class="animation-layer__svg" data-style="callout" ref={ref} aria-hidden="true">
        <text>{text}</text>
      </svg>
    );
  }

  const { width, height } = box;
  const { words, fontSize, band, radius } = layoutCallout(text, width, height);
  const edge = fontSize * 0.13;
  const bulb = edge * 0.34;
  // Wider than the box: the marquee is tilted, and the halves overshoot as they meet.
  const reach = width * 0.68;
  const bulbs = Math.floor(reach / (edge * 1.5));
  const chips = 6 + intensity * 6;
  const chipSize = fontSize * 0.4;

  return (
    <svg
      class="animation-layer__svg callout"
      data-style="callout"
      ref={ref}
      aria-hidden="true"
      viewBox={`0 0 ${width} ${height}`}
      style={style}
    >
      <defs>
        <linearGradient id={`${id}-band`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" class="callout__band-light" />
          <stop offset="0.5" class="callout__band-mid" />
          <stop offset="1" class="callout__band-dark" />
        </linearGradient>
        <linearGradient id={`${id}-gold`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#fff6cf" />
          <stop offset="0.45" stop-color="#ffd34d" />
          <stop offset="1" stop-color="#d98a00" />
        </linearGradient>
        <linearGradient id={`${id}-text`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0.25" stop-color="#ffffff" />
          <stop offset="0.8" stop-color="#ffe9a3" />
        </linearGradient>
      </defs>

      <rect class="callout__veil" width={width} height={height} />

      <g transform={`translate(${width / 2} ${height / 2})`}>
        <g class="callout__rays">
          {Array.from({ length: RAYS }, (_, i) => (
            <path
              key={i}
              d={wedge(radius * 1.05, i)}
              class={i % 2 ? "callout__ray callout__ray--gold" : "callout__ray"}
            />
          ))}
        </g>
        <circle class="callout__ring" r={radius} stroke-width={fontSize * 0.5} />
      </g>

      {/* Under the marquee: they fly out from behind it, and never cover a word. */}
      {Array.from({ length: chips }, (_, i) => {
        const angle = ((i + 0.5) / chips) * Math.PI * 2;
        const far = radius * (0.62 + 0.3 * ((i * 7) % 5) * 0.25);
        return (
          <g key={i} transform={`translate(${width / 2} ${height / 2})`}>
            <g
              class={`callout__chip callout__chip--${i % 4}`}
              style={{
                "--callout-x": `${Math.cos(angle) * far}px`,
                "--callout-y": `${Math.sin(angle) * far}px`,
                "--callout-spin": `${(i % 2 ? 1 : -1) * (360 + 60 * (i % 4))}deg`,
              }}
            >
              <g transform={`scale(${chipSize / 24}) translate(-12 -12)`}>
                <circle class="callout__chip-face" cx="12" cy="12" r="11" />
                <circle
                  class="callout__chip-spots"
                  cx="12"
                  cy="12"
                  r="9"
                  stroke-width="3.2"
                  stroke-dasharray={SPOT_DASH}
                />
                <circle class="callout__chip-inlay" cx="12" cy="12" r="5.5" stroke-width="0.8" />
              </g>
            </g>
          </g>
        );
      })}

      <g class="callout__marquee">
        <g transform={`rotate(-3 ${width / 2} ${height / 2})`}>
          {(["left", "right"] as const).map((side) => (
            <g key={side} class={`callout__half callout__half--${side}`}>
              <rect
                x={side === "left" ? width / 2 - reach : width / 2 - 1}
                y={band.top}
                width={reach + 1}
                height={band.height}
                fill={`url(#${id}-band)`}
              />
              {[band.top - edge / 2, band.top + band.height - edge / 2].map((y, row) => (
                <g key={row}>
                  <rect
                    x={side === "left" ? width / 2 - reach : width / 2 - 1}
                    y={y}
                    width={reach + 1}
                    height={edge}
                    fill={`url(#${id}-gold)`}
                  />
                  {Array.from({ length: bulbs }, (_, i) => (
                    <circle
                      key={i}
                      class={`callout__bulb callout__bulb--${i % 3}`}
                      cx={width / 2 + (side === "left" ? -1 : 1) * (i + 0.5) * edge * 1.5}
                      cy={y + edge / 2}
                      r={bulb}
                    />
                  ))}
                </g>
              ))}
            </g>
          ))}

          {words.map((word, i) => (
            <g key={i} class="callout__word" style={{ "--callout-step": String(i) }}>
              {(["shade", "face"] as const).map((layer) => (
                <text
                  key={layer}
                  class={`callout__text callout__text--${layer}`}
                  x={word.x}
                  y={word.y + (layer === "shade" ? fontSize * 0.055 : 0)}
                  dy="0.36em"
                  text-anchor="middle"
                  font-size={fontSize}
                  textLength={word.width}
                  lengthAdjust="spacingAndGlyphs"
                  stroke-width={fontSize * 0.07}
                  {...(layer === "face" ? { fill: `url(#${id}-text)` } : {})}
                >
                  {word.text}
                </text>
              ))}
            </g>
          ))}
        </g>
      </g>
    </svg>
  );
}
