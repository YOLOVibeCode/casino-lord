import { QrCode } from "./QrCode.js";

export interface QrBadgeProps {
  url: string;
  title?: string;
  tableCode?: string;
  caption?: string;
}

export function QrBadge({ url, title = "Display QR", tableCode, caption }: QrBadgeProps) {
  const ariaLabel = tableCode ? `Join QR for table ${tableCode}` : title;

  return (
    <span class="qr-badge" data-testid="display-qr-badge" title={title}>
      <span class="qr-badge__image">
        <QrCode value={url} label={ariaLabel} />
      </span>
      {(caption ?? tableCode) && <span class="qr-badge__code">{caption ?? tableCode}</span>}
    </span>
  );
}
