import { useMemo } from "preact/hooks";
import { qrPath } from "./qr.js";
import "./qr-code.css";

export interface QrCodeProps {
  /** The link the code opens. */
  value: string;
  /** Accessible name, e.g. "Join QR for table ABCD12". */
  label: string;
  class?: string;
  testId?: string;
}

/**
 * A QR code drawn as one SVG path: sharp at every size, black on white with the
 * standard quiet zone. It fills the width of its box; size it with the box.
 * `data-qr-value` records what it encodes, for tests and debugging.
 */
export function QrCode({ value, label, class: extraClass, testId }: QrCodeProps) {
  const { size, d } = useMemo(() => qrPath(value), [value]);
  return (
    <svg
      class={`qr-code${extraClass ? ` ${extraClass}` : ""}`}
      viewBox={`0 0 ${size} ${size}`}
      shape-rendering="crispEdges"
      role="img"
      aria-label={label}
      data-qr-value={value}
      {...(testId ? { "data-testid": testId } : {})}
    >
      <rect class="qr-code__paper" width={size} height={size} />
      <path class="qr-code__ink" d={d} />
    </svg>
  );
}
