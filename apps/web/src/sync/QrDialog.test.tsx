/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { qrPath } from "./qr.js";
import { QrDialog, buildQrDialogEntries } from "./QrDialog.js";

vi.mock("./qr.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("./qr.js")>();
  return { ...real, qrPath: vi.fn(real.qrPath) };
});

describe("QrDialog", () => {
  afterEach(() => cleanup());

  const baseEntries = [
    { label: "Display", url: "http://test.local/display/ABCD23" },
    { label: "Dealer", url: "http://test.local/dealer/ABCD23?t=token" },
  ];

  it("draws one code per entry, each encoding its link", () => {
    render(<QrDialog entries={[...baseEntries]} onClose={() => undefined} />);
    const codes = screen.getAllByTestId("qr-image");
    expect(codes.map((c) => c.getAttribute("data-qr-value"))).toEqual(
      baseEntries.map((e) => e.url),
    );
    expect(screen.getByRole("img", { name: "QR for Display" })).toBeTruthy();
  });

  it("does not rebuild the codes when entry URLs are unchanged", () => {
    vi.mocked(qrPath).mockClear();
    const { rerender } = render(<QrDialog entries={[...baseEntries]} onClose={() => undefined} />);
    expect(qrPath).toHaveBeenCalledTimes(2);
    vi.mocked(qrPath).mockClear();
    rerender(<QrDialog entries={[...baseEntries]} onClose={() => undefined} />);
    expect(qrPath).not.toHaveBeenCalled();
  });

  it("shows Join entry when playerModeOn and joinUrl are set", () => {
    render(
      <QrDialog
        entries={baseEntries}
        playerModeOn
        joinUrl="http://test.local/play/ABCD23"
        onClose={() => undefined}
      />,
    );
    expect(screen.getByText("Join (Player)")).toBeTruthy();
    expect(screen.getByText("http://test.local/play/ABCD23")).toBeTruthy();
  });

  it("buildQrDialogEntries prepends Join when player mode is on", () => {
    const built = buildQrDialogEntries({
      entries: baseEntries,
      playerModeOn: true,
      joinUrl: "http://test.local/play/ABCD23",
    });
    expect(built[0]?.label).toBe("Join (Player)");
    expect(built).toHaveLength(3);
  });
});
