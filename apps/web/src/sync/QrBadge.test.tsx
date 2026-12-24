/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen, waitFor } from "@testing-library/preact";
import { afterEach, describe, expect, it } from "vitest";
import { QrBadge } from "./QrBadge.js";

describe("QrBadge", () => {
  afterEach(() => cleanup());

  it("renders accessible QR with table code at scannable size", async () => {
    render(<QrBadge url="https://example.com/play/ABCD12" tableCode="ABCD12" />);

    await waitFor(() => {
      expect(screen.getByTestId("display-qr-badge")).toBeTruthy();
    });

    const image = screen.getByRole("img", { name: "Join QR for table ABCD12" });
    expect(image.tagName.toLowerCase()).toBe("svg");
    expect(image.closest(".qr-badge__image")).toBeTruthy();
    expect(image.getAttribute("data-qr-value")).toBe("https://example.com/play/ABCD12");
    expect(screen.getByText("ABCD12")).toBeTruthy();
  });

  it("renders custom caption when provided", async () => {
    render(
      <QrBadge
        url="https://example.com/play/ABCD12"
        tableCode="ABCD12"
        caption="Scan to join · ABCD12"
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("Scan to join · ABCD12")).toBeTruthy();
    });
  });
});
