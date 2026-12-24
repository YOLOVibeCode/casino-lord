import { useMemo, useRef } from "preact/hooks";
import { useDialogA11y } from "../shells/use-dialog-a11y.js";
import { QrCode } from "./QrCode.js";
import "./qr-dialog.css";

export interface QrEntry {
  label: string;
  url: string;
  warning?: string;
}

export interface QrDialogProps {
  entries: QrEntry[];
  onClose: () => void;
  playerModeOn?: boolean;
  joinUrl?: string;
}

export function buildQrDialogEntries(opts: {
  entries: QrEntry[];
  playerModeOn?: boolean;
  joinUrl?: string;
}): QrEntry[] {
  const { entries, playerModeOn, joinUrl } = opts;
  if (!playerModeOn || !joinUrl) return entries;
  const hasJoin = entries.some((e) => e.label === "Join (Player)");
  if (hasJoin) return entries;
  return [{ label: "Join (Player)", url: joinUrl }, ...entries];
}

export function QrDialog({ entries, onClose, playerModeOn, joinUrl }: QrDialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const { dialogProps } = useDialogA11y({
    panelRef,
    onClose,
    titleId: "qr-dialog-title",
  });

  const displayEntries = useMemo(() => {
    const opts: { entries: QrEntry[]; playerModeOn?: boolean; joinUrl?: string } = { entries };
    if (playerModeOn !== undefined) opts.playerModeOn = playerModeOn;
    if (joinUrl !== undefined) opts.joinUrl = joinUrl;
    return buildQrDialogEntries(opts);
  }, [entries, playerModeOn, joinUrl]);

  return (
    <div class="qr-dialog__backdrop" data-testid="qr-dialog" onClick={onClose}>
      <div ref={panelRef} class="qr-dialog" {...dialogProps} onClick={(e) => e.stopPropagation()}>
        <h2 id="qr-dialog-title">Table QR codes</h2>
        {displayEntries.map((entry) => (
          <section key={entry.label} class="qr-dialog__entry">
            <h3>{entry.label}</h3>
            {entry.warning && <p class="qr-dialog__warning">{entry.warning}</p>}
            {entry.url && (
              <div class="qr-dialog__code">
                <QrCode value={entry.url} label={`QR for ${entry.label}`} testId="qr-image" />
              </div>
            )}
            <code class="qr-dialog__url">{entry.url}</code>
          </section>
        ))}
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
