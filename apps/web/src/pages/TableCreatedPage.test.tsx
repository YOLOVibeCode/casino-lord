/**
 * @vitest-environment jsdom
 */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocationProvider, Router } from "preact-iso";
import { TableCreatedPage } from "./TableCreatedPage.js";
import { UiProviders } from "../ui/test-providers.js";

vi.mock("../sync/config.js", () => ({
  getSyncBaseUrl: () => "http://test.local",
}));

vi.mock("../sync/api.js", () => ({
  getTableMeta: vi.fn(async () => ({
    exists: true,
    participation: { playerMode: "on", bank: "house", outcomeSource: "physical" },
  })),
}));

const saveDealerTokenMock = vi.fn();
vi.mock("../sync/dealer-token.js", () => ({
  saveDealerToken: (...args: unknown[]) => saveDealerTokenMock(...args),
}));

const writeTextMock = vi.fn(async () => undefined);

import { getTableMeta } from "../sync/api.js";

function renderPage(path: string) {
  window.history.replaceState({}, "", path);
  return render(
    <UiProviders>
      <LocationProvider>
        <Router>
          <TableCreatedPage path="/created/:code" />
        </Router>
      </LocationProvider>
    </UiProviders>,
  );
}

describe("TableCreatedPage", () => {
  beforeEach(() => {
    saveDealerTokenMock.mockReset();
    writeTextMock.mockReset();
    vi.mocked(getTableMeta).mockResolvedValue({
      exists: true,
      participation: { playerMode: "on", bank: "house", outcomeSource: "physical" },
    });
    Object.assign(navigator, {
      clipboard: { writeText: writeTextMock },
    });
  });

  afterEach(() => cleanup());

  it("shows code, QR images, and open links", async () => {
    renderPage("/created/ABCD23?t=secret-token");

    expect(screen.getByTestId("table-code").textContent).toBe("ABCD23");

    await waitFor(() => {
      expect(screen.getByTestId("display-qr")).toBeTruthy();
      expect(screen.getByTestId("dealer-qr")).toBeTruthy();
      expect(screen.getByTestId("play-qr")).toBeTruthy();
    });

    // Links are built from the page origin, not the sync URL: the sync host can be
    // one only this device can reach, and a QR built from it scans to a dead address.
    const displayLink = screen.getByTestId("open-display") as HTMLAnchorElement;
    expect(displayLink.getAttribute("href")).toBe(`${window.location.origin}/display/ABCD23`);
    expect(displayLink.getAttribute("href")).not.toContain("test.local");

    const dealerLink = screen.getByTestId("open-dealer") as HTMLAnchorElement;
    expect(dealerLink.getAttribute("href")).toBe(
      `${window.location.origin}/dealer/ABCD23?t=secret-token`,
    );

    const playLink = screen.getByTestId("open-play") as HTMLAnchorElement;
    expect(playLink.getAttribute("href")).toBe(`${window.location.origin}/play/ABCD23`);
  });

  it("encodes the join URL in the player QR, not just next to it", async () => {
    renderPage("/created/ABCD23?t=secret-token");

    const playQr = await screen.findByTestId("play-qr");
    const joinUrl = `${window.location.origin}/play/ABCD23`;
    // QrCode records what it encodes; qr.test.ts proves the drawing matches it.
    expect(playQr.getAttribute("data-qr-value")).toBe(joinUrl);
  });

  it("saves dealer token with game metadata", () => {
    renderPage("/created/ABCD23?t=secret-token&game=baccarat");
    expect(saveDealerTokenMock).toHaveBeenCalledWith("ABCD23", "secret-token", {
      game: "baccarat",
    });
  });

  it("strips dealer token from the URL after saving", async () => {
    renderPage("/created/ABCD23?t=secret-token&game=baccarat");
    await waitFor(() => {
      expect(window.location.search).toBe("?game=baccarat");
    });
  });

  it("shows next steps including player join when player mode is on", async () => {
    renderPage("/created/ABCD23?t=secret-token");
    await waitFor(() => {
      expect(screen.getByText("Players scan Join")).toBeTruthy();
    });
    expect(screen.getByText("Open Display on the TV")).toBeTruthy();
  });

  it("hides player QR and join step when player mode is off", async () => {
    vi.mocked(getTableMeta).mockResolvedValueOnce({
      exists: true,
      participation: { playerMode: "off", bank: "none", outcomeSource: "physical" },
    });
    renderPage("/created/ABCD23?t=secret-token");

    await waitFor(() => {
      expect(screen.getByTestId("display-qr")).toBeTruthy();
      expect(screen.getByTestId("dealer-qr")).toBeTruthy();
    });

    expect(screen.queryByTestId("play-qr")).toBeNull();
    expect(screen.queryByText("Players scan Join")).toBeNull();
  });

  it("shows QR headings and dealer private warning", async () => {
    renderPage("/created/ABCD23?t=secret-token");

    await waitFor(() => {
      expect(screen.getByText("Display QR")).toBeTruthy();
      expect(screen.getByText("Dealer QR")).toBeTruthy();
      expect(screen.getByText("Player QR")).toBeTruthy();
    });

    expect(screen.getByTestId("dealer-private-warning").textContent).toBe(
      "Anyone with this link can control the table.",
    );
  });

  it("copies code and URLs with feedback", async () => {
    renderPage("/created/ABCD23?t=secret-token");

    await waitFor(() => {
      expect(screen.getByTestId("play-qr")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("copy-table-code"));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith("ABCD23");
      expect(screen.getByTestId("copy-table-code").textContent).toBe("Copied");
    });

    fireEvent.click(screen.getByTestId("copy-display-url"));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith(`${window.location.origin}/display/ABCD23`);
    });

    fireEvent.click(screen.getByTestId("copy-dealer-url"));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith(
        `${window.location.origin}/dealer/ABCD23?t=secret-token`,
      );
    });

    fireEvent.click(screen.getByTestId("copy-play-url"));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith(`${window.location.origin}/play/ABCD23`);
    });
  });

  it("shows the text to copy by hand when the browser can't copy", async () => {
    Object.assign(navigator, { clipboard: undefined });
    renderPage("/created/ABCD23?t=secret-token");

    fireEvent.click(await screen.findByTestId("copy-play-url"));
    const input = (await screen.findByTestId("prompt-sheet-input")) as HTMLInputElement;
    expect(input.value).toBe(`${window.location.origin}/play/ABCD23`);
    expect(screen.getByTestId("copy-play-url").textContent).toBe("Copy Join URL");
  });

  it("enlarges QR on tap and dismisses lightbox", async () => {
    renderPage("/created/ABCD23?t=secret-token");

    await waitFor(() => {
      expect(screen.getByTestId("display-qr")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("display-qr").closest("button")!);
    expect(screen.getByTestId("qr-lightbox")).toBeTruthy();

    fireEvent.click(screen.getByTestId("qr-lightbox"));
    expect(screen.queryByTestId("qr-lightbox")).toBeNull();
  });
});
