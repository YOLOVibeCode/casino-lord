import QRCode from "qrcode";

/** Light modules around the code. Four is the QR standard; phones scan best with it. */
export const QR_QUIET_ZONE = 4;

export interface QrPath {
  /** Modules per side, quiet zone included: the SVG viewBox is `0 0 size size`. */
  size: number;
  /** Every dark module as one path, in module units (one rectangle per run in a row). */
  d: string;
}

/**
 * The QR code for `text` as vector path data, so it stays sharp at any size: a TV
 * across the room, a phone held up to another phone, a 4K screen.
 */
export function qrPath(text: string): QrPath {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: "M" });
  const n = modules.size;
  const parts: string[] = [];
  for (let y = 0; y < n; y++) {
    let x = 0;
    while (x < n) {
      if (!modules.data[y * n + x]) {
        x++;
        continue;
      }
      const start = x;
      while (x < n && modules.data[y * n + x]) x++;
      parts.push(`M${start + QR_QUIET_ZONE} ${y + QR_QUIET_ZONE}h${x - start}v1h-${x - start}z`);
    }
  }
  return { size: n + QR_QUIET_ZONE * 2, d: parts.join("") };
}
