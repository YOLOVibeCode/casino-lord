import "./icon.css";

/**
 * The app's icons, drawn on a 24×24 grid. Every symbol in the UI is one of these (or a
 * SuitShape): no emoji or Unicode pictographs, so icons look the same on every device
 * and scale with the text around them (1em by default).
 */
interface IconShape {
  /** Outlined paths, drawn with a 2-unit round stroke in currentColor. */
  stroke?: readonly string[];
  /** Solid paths, filled with currentColor. */
  fill?: readonly string[];
}

/** A circle as a path, so every shape is one kind of element. */
function circle(cx: number, cy: number, r: number): string {
  return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
}

const GEAR =
  "M10.59 4.74L10.87 2.06L13.13 2.06L13.41 4.74A7.4 7.4 0 0 1 16.14 5.87L18.23 4.17L19.83 5.77L18.13 7.86A7.4 7.4 0 0 1 19.26 10.59L21.94 10.87L21.94 13.13L19.26 13.41A7.4 7.4 0 0 1 18.13 16.14L19.83 18.23L18.23 19.83L16.14 18.13A7.4 7.4 0 0 1 13.41 19.26L13.13 21.94L10.87 21.94L10.59 19.26A7.4 7.4 0 0 1 7.86 18.13L5.77 19.83L4.17 18.23L5.87 16.14A7.4 7.4 0 0 1 4.74 13.41L2.06 13.13L2.06 10.87L4.74 10.59A7.4 7.4 0 0 1 5.87 7.86L4.17 5.77L5.77 4.17L7.86 5.87A7.4 7.4 0 0 1 10.59 4.74Z";

const SPADE =
  "M12 2.5C12 2.5 3.5 9 3.5 13.6C3.5 16 5.4 17.9 7.8 17.9C9.3 17.9 10.6 17.2 11.3 16.1C11.1 18.3 10.2 20 8.5 21.5H15.5C13.8 20 12.9 18.3 12.7 16.1C13.4 17.2 14.7 17.9 16.2 17.9C18.6 17.9 20.5 16 20.5 13.6C20.5 9 12 2.5 12 2.5Z";

export const ICONS = {
  close: { stroke: ["M6 6l12 12M18 6L6 18"] },
  back: { stroke: ["M20 12H5M11 5l-7 7 7 7"] },
  backspace: { stroke: ["M9 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6-7z", "M12 9l6 6M18 9l-6 6"] },
  players: {
    stroke: [
      circle(9, 8, 3.5),
      "M2.5 20a6.5 6.5 0 0 1 13 0",
      "M15.5 4.6a3.5 3.5 0 0 1 0 6.8M18 14.2a6.5 6.5 0 0 1 3.5 5.8",
    ],
  },
  bank: { stroke: ["M3 9.5L12 4l9 5.5M4 9.5h16M6 12v5M10 12v5M14 12v5M18 12v5M3 20h18"] },
  settings: { stroke: [GEAR, circle(12, 12, 3)] },
  history: { stroke: [circle(12, 12, 9), "M12 7v5l3.5 2"] },
  trophy: {
    stroke: [
      "M8 4h8v6a4 4 0 0 1-8 0z",
      "M8 6H4.5v1A3.5 3.5 0 0 0 8 10.5M16 6h3.5v1A3.5 3.5 0 0 1 16 10.5",
      "M12 14v3M8 20h8M9.5 17h5",
    ],
  },
  rules: {
    stroke: [
      "M9 4H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2",
      "M9 3h6v3H9z",
      "M9 11h6M9 15h4",
    ],
  },
  info: { stroke: [circle(12, 12, 9), "M12 11v6"], fill: [circle(12, 7.6, 1.3)] },
  "chevron-down": { stroke: ["M6 9l6 6 6-6"] },
  "chevron-up": { stroke: ["M6 15l6-6 6 6"] },
  "chevron-right": { stroke: ["M9 6l6 6-6 6"] },
  "chevron-left": { stroke: ["M15 6l-6 6 6 6"] },
  play: { fill: ["M8 5.5v13l10.5-6.5z"] },
  check: { stroke: ["M4.5 12.5l5 5L19.5 7"] },
  plus: { stroke: ["M12 5v14M5 12h14"] },
  minus: { stroke: ["M5 12h14"] },
  ban: { stroke: [circle(12, 12, 9), "M5.6 5.6l12.8 12.8"] },
  dot: { fill: [circle(12, 12, 6)] },
  ring: { stroke: [circle(12, 12, 6)] },
  chip: {
    stroke: [
      circle(12, 12, 9),
      circle(12, 12, 4.5),
      "M12 3v3.5M12 17.5V21M3 12h3.5M17.5 12H21M5.6 5.6l2.5 2.5M15.9 15.9l2.5 2.5M18.4 5.6l-2.5 2.5M8.1 15.9l-2.5 2.5",
    ],
  },
  feedback: {
    stroke: ["M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H10l-6 4z", "M8 9h8M8 12.5h5"],
  },
  copy: {
    stroke: [
      "M10 8h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z",
      "M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2",
    ],
  },
  expand: { stroke: ["M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"] },
  reload: { stroke: ["M20 11a8 8 0 1 0-2.3 5.7", "M20 4v7h-7"] },
  undo: { stroke: ["M9 14L4 9l5-5", "M4 9h11a5 5 0 0 1 0 10h-3"] },
  menu: { stroke: ["M4 7h16M4 12h16M4 17h16"] },
  qr: {
    stroke: ["M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4z"],
    fill: ["M14 14h3v3h-3zM17 17h3v3h-3zM14 18.5h1.5V20H14zM18.5 14H20v1.5h-1.5z"],
  },
  spade: { fill: [SPADE] },
} as const satisfies Record<string, IconShape>;

export type IconName = keyof typeof ICONS;

export interface IconProps {
  name: IconName;
  /** Accessible name. Without one the icon is decorative and hidden from screen readers. */
  label?: string;
  class?: string;
}

export function Icon({ name, label, class: extraClass }: IconProps) {
  const shape: IconShape = ICONS[name];
  return (
    <svg
      class={`icon icon--${name}${extraClass ? ` ${extraClass}` : ""}`}
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      focusable="false"
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": "true" })}
    >
      {shape.stroke?.map((d) => (
        <path key={d} d={d} />
      ))}
      {shape.fill?.map((d) => (
        <path key={d} d={d} fill="currentColor" stroke="none" />
      ))}
    </svg>
  );
}
