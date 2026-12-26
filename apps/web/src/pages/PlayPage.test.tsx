/**
 * @vitest-environment jsdom
 */
import "fake-indexeddb/auto";
import { cleanup, fireEvent, render, screen } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocationProvider, Router } from "preact-iso";

vi.mock("../sync/config.js", () => ({
  isSyncConfigured: () => true,
  getSyncBaseUrl: () => "http://test",
}));

let mockTableGame: "baccarat" | "roulette" = "baccarat";

vi.mock("../sync/api.js", () => ({
  getTableMeta: vi.fn(async () => ({
    exists: true,
    game: mockTableGame,
    participation: { playerMode: "on", bank: "none", outcomeSource: "physical" },
    joiningOpen: true,
  })),
  joinTablePlayer: vi.fn(),
}));

const loadPlayerToken = vi.fn(() => null as string | null);
const savePlayerToken = vi.fn();
const clearPlayerToken = vi.fn();

vi.mock("../sync/player-token.js", () => ({
  loadPlayerToken: () => loadPlayerToken(),
  savePlayerToken: (...args: unknown[]) => savePlayerToken(...args),
  clearPlayerToken: (...args: unknown[]) => clearPlayerToken(...args),
}));

const createSyncedTableStore = vi.fn();
const waitForSyncReady = vi.fn(async (store: { getRejectReason: () => string | null }) => {
  const reason = store.getRejectReason();
  if (reason) {
    throw new Error(reason);
  }
});

vi.mock("../table/synced-store.js", async (importOriginal) => {
  const orig = await importOriginal<typeof import("../table/synced-store.js")>();
  return {
    ...orig,
    waitForSyncReady: (...args: unknown[]) => waitForSyncReady(...args),
    createSyncedTableStore: (...args: unknown[]) => createSyncedTableStore(...args),
  };
});

import { PLAYER_COLORS } from "@casino-lord/core";
import { houseSettings } from "@casino-lord/core/testing";
import { baccaratModule, DEFAULT_BACCARAT_RULES } from "@casino-lord/game-baccarat";
import { rouletteModule, DEFAULT_ROULETTE_RULES } from "@casino-lord/game-roulette";
import { getTableMeta, joinTablePlayer } from "../sync/api.js";
import { describeSyncError, SYNC_JOIN_TIMEOUT } from "../sync/error-copy.js";
import { PlayPage } from "./PlayPage.js";
import { UiProviders } from "../ui/test-providers.js";
import { createTableStore } from "../table/store.js";
import { asUntypedModule } from "../table/module-types.js";

function buildMockStore(options?: {
  rejectToken?: boolean;
  connection?: "connected" | "reconnecting" | "offline";
}) {
  const isRoulette = mockTableGame === "roulette";
  const module = asUntypedModule(isRoulette ? rouletteModule : baccaratModule);
  const store = createTableStore({
    game: mockTableGame,
    module,
    rules: isRoulette ? DEFAULT_ROULETTE_RULES : DEFAULT_BACCARAT_RULES,
    rng: () => 0,
    now: () => "2026-01-01T00:00:00.000Z",
    id: () => "id-1",
  });
  store.emit({ type: "PARTICIPATION_CHANGED", participation: houseSettings().participation });
  store.emit({
    type: "PLAYER_JOINED",
    player: {
      id: "p1",
      name: "Ana",
      color: "#f00",
      status: "active",
      joinedAt: "2026-01-01T00:00:01.000Z",
    },
  });

  const rejectReason = options?.rejectToken ? "BAD_TOKEN" : null;
  const connection = options?.connection ?? (rejectReason ? "reconnecting" : "connected");

  return {
    ...store,
    getPlayerId: () => "p1",
    getConnectionState: () => connection,
    getRejectReason: () => rejectReason,
    getModule: () => module,
    destroy: vi.fn(),
    subscribe: store.subscribe,
  };
}

function renderPlayPage(path = "/play/K7X2PQ") {
  window.history.replaceState({}, "", path);
  render(
    <UiProviders>
      <LocationProvider>
        <Router>
          <PlayPage path="/play/:code" />
        </Router>
      </LocationProvider>
    </UiProviders>,
  );
}

describe("PlayPage", () => {
  beforeEach(() => {
    mockTableGame = "baccarat";
    loadPlayerToken.mockReturnValue(null);
    createSyncedTableStore.mockImplementation(
      (opts: { token?: string; onJoinError?: (code: string) => void }) => {
        const rejectToken = opts.token === "bad-token";
        if (rejectToken && opts.onJoinError) {
          queueMicrotask(() => opts.onJoinError!("BAD_TOKEN"));
        }
        return buildMockStore({ rejectToken });
      },
    );
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    mockTableGame = "baccarat";
    loadPlayerToken.mockReturnValue(null);
  });

  it("renders player shell when stored token exists", async () => {
    loadPlayerToken.mockReturnValue("token-abc");
    renderPlayPage("/play/K7X2PQ");
    await vi.waitFor(() => {
      expect(screen.getByTestId("player-shell")).toBeTruthy();
    });
    expect(createSyncedTableStore).toHaveBeenCalledWith(
      expect.objectContaining({ token: "token-abc" }),
    );
  });

  it("renders join form when no stored token", async () => {
    renderPlayPage("/play/K7X2PQ");
    await vi.waitFor(() => {
      expect(screen.getByTestId("play-page")).toBeTruthy();
      expect(screen.getByTestId("player-name-input")).toBeTruthy();
      expect(screen.getByTestId("join-btn")).toBeTruthy();
    });
  });

  it("connects with ?t= query token and strips it from the URL", async () => {
    renderPlayPage("/play/K7X2PQ?t=reissued-token");
    await vi.waitFor(() => {
      expect(screen.getByTestId("player-shell")).toBeTruthy();
    });
    expect(savePlayerToken).toHaveBeenCalledWith("K7X2PQ", "reissued-token");
    expect(createSyncedTableStore).toHaveBeenCalledWith(
      expect.objectContaining({ token: "reissued-token" }),
    );
    expect(window.location.search).not.toContain("t=");
  });

  it("prefers ?t= over stored token", async () => {
    loadPlayerToken.mockReturnValue("old-token");
    renderPlayPage("/play/K7X2PQ?t=new-token");
    await vi.waitFor(() => {
      expect(screen.getByTestId("player-shell")).toBeTruthy();
    });
    expect(createSyncedTableStore).toHaveBeenCalledWith(
      expect.objectContaining({ token: "new-token" }),
    );
  });

  it("shows join form with message when ?t= token is invalid", async () => {
    renderPlayPage("/play/K7X2PQ?t=bad-token");
    await vi.waitFor(() => {
      expect(screen.getByTestId("player-name-input")).toBeTruthy();
    });
    expect(clearPlayerToken).toHaveBeenCalledWith("K7X2PQ");
    expect(screen.getByText(describeSyncError("PLAYER_BAD_TOKEN").body)).toBeTruthy();
  });

  it("shows name counter and disables join for short names", async () => {
    renderPlayPage("/play/K7X2PQ");
    const input = await screen.findByTestId("player-name-input");
    fireEvent.input(input, { target: { value: "A" } });
    expect(screen.getByTestId("name-counter").textContent).toBe("1/16");
    expect(screen.getByTestId("join-btn")).toHaveProperty("disabled", true);
    expect(screen.getByTestId("join-disabled-reason").textContent).toMatch(/2–16/);
  });

  it("enables join when name is valid", async () => {
    renderPlayPage("/play/K7X2PQ");
    const input = await screen.findByTestId("player-name-input");
    fireEvent.input(input, { target: { value: "Ana" } });
    expect(screen.getByTestId("name-counter").textContent).toBe("3/16");
    expect(screen.getByTestId("join-btn")).toHaveProperty("disabled", false);
  });

  it("disables taken colours and selects first available", async () => {
    vi.mocked(getTableMeta).mockResolvedValueOnce({
      exists: true,
      game: "baccarat",
      participation: { playerMode: "on", bank: "none", outcomeSource: "physical" },
      joiningOpen: true,
      takenColors: [PLAYER_COLORS[0]!],
    });
    renderPlayPage("/play/K7X2PQ");
    const takenSwatch = await screen.findByTestId(`color-${PLAYER_COLORS[0]}`);
    expect(takenSwatch).toHaveProperty("disabled", true);
    expect(screen.getByText("taken")).toBeTruthy();
    const availableSwatch = screen.getByTestId(`color-${PLAYER_COLORS[1]}`);
    expect(availableSwatch.className).toContain("play-page__swatch--selected");
  });

  it("shows join diagnostics on the name form", async () => {
    renderPlayPage("/play/K7X2PQ");
    await vi.waitFor(() => {
      expect(screen.getByTestId("join-diagnostics")).toBeTruthy();
    });
    expect(screen.getByTestId("join-diagnostics-text").textContent).toMatch(/table=K7X2PQ/);
  });

  it("enters the table when HTTP join succeeds but the socket times out", async () => {
    vi.mocked(joinTablePlayer).mockResolvedValueOnce({
      playerId: "p1",
      playerToken: "tok-join",
      pending: false,
    });
    waitForSyncReady.mockRejectedValueOnce(new Error(SYNC_JOIN_TIMEOUT));
    createSyncedTableStore.mockImplementationOnce(() =>
      buildMockStore({ rejectToken: false, connection: "reconnecting" }),
    );

    renderPlayPage("/play/K7X2PQ");
    const input = await screen.findByTestId("player-name-input");
    fireEvent.input(input, { target: { value: "Ana" } });
    fireEvent.click(screen.getByTestId("join-btn"));

    await vi.waitFor(() => {
      expect(screen.getByTestId("player-shell")).toBeTruthy();
    });
    expect(screen.getByTestId("entered-on-timeout")).toBeTruthy();
    expect(screen.getByTestId("join-diagnostics-text").textContent).toMatch(/enter-without-ready/);
  });

  it("renders roulette player view without baccarat felt zones", async () => {
    mockTableGame = "roulette";
    vi.mocked(getTableMeta).mockResolvedValueOnce({
      exists: true,
      game: "roulette",
      participation: { playerMode: "on", bank: "none", outcomeSource: "physical" },
      joiningOpen: true,
    });
    loadPlayerToken.mockReturnValue("token-roulette");
    renderPlayPage("/play/K7X2PQ");
    await vi.waitFor(() => {
      expect(screen.getByTestId("player-shell")).toBeTruthy();
    });
    expect(screen.getByTestId("roulette-player-view")).toBeTruthy();
    expect(screen.queryByTestId("felt-zone-banker")).toBeNull();
  });
  it("shows NOT_FOUND when the scanned code is not a live table", async () => {
    vi.mocked(getTableMeta).mockResolvedValueOnce({ exists: false });
    renderPlayPage("/play/K7X2PQ");

    await vi.waitFor(() => {
      expect(screen.getByTestId("play-error-code").textContent).toBe("NOT_FOUND");
    });
    expect(screen.getByText(describeSyncError("NOT_FOUND").title)).toBeTruthy();
  });

  it("shows PLAYERS_DISABLED when the QR points at a dealer-only table", async () => {
    vi.mocked(getTableMeta).mockResolvedValueOnce({
      exists: true,
      game: "baccarat",
      participation: { playerMode: "off", bank: "none", outcomeSource: "physical" },
    });
    renderPlayPage("/play/K7X2PQ");

    await vi.waitFor(() => {
      expect(screen.getByTestId("play-error-code").textContent).toBe("PLAYERS_DISABLED");
    });
    // Offer the display as the way out, not a dead end.
    expect(screen.getByTestId("play-error-action-display")).toBeTruthy();
  });

  it("shows INVALID_TABLE_CODE for a malformed code in the URL", async () => {
    renderPlayPage("/play/nope");

    await vi.waitFor(() => {
      expect(screen.getByTestId("play-error-code").textContent).toBe("INVALID_TABLE_CODE");
    });
  });

  it("reports TABLE_LOOKUP_FAILED only when the lookup itself fails", async () => {
    vi.mocked(getTableMeta).mockRejectedValueOnce(new Error("network down"));
    renderPlayPage("/play/K7X2PQ");

    await vi.waitFor(() => {
      expect(screen.getByTestId("play-error-code").textContent).toBe("TABLE_LOOKUP_FAILED");
    });
    expect(screen.getByTestId("join-diagnostics-text").textContent).toMatch(/lookup-failed/);
  });

  it("surfaces the socket's own reason instead of mislabelling it a lookup failure", async () => {
    // A stored token reconnecting into a table whose session has since ended.
    loadPlayerToken.mockReturnValue("token-abc");
    createSyncedTableStore.mockImplementationOnce(() => ({
      ...buildMockStore(),
      getConnectionState: () => "reconnecting" as const,
      getRejectReason: () => "SESSION_ENDED",
    }));
    waitForSyncReady.mockRejectedValueOnce(new Error("SESSION_ENDED"));

    renderPlayPage("/play/K7X2PQ");

    await vi.waitFor(() => {
      expect(screen.getByTestId("play-error-code").textContent).toBe("SESSION_ENDED");
    });
    expect(screen.getByText(describeSyncError("SESSION_ENDED").title)).toBeTruthy();
  });

  it("keeps the player on the form and explains a closed table", async () => {
    vi.mocked(joinTablePlayer).mockRejectedValueOnce(new Error("JOINING_CLOSED"));
    renderPlayPage("/play/K7X2PQ");

    const input = await screen.findByTestId("player-name-input");
    fireEvent.input(input, { target: { value: "Ana" } });
    fireEvent.click(screen.getByTestId("join-btn"));

    await vi.waitFor(() => {
      expect(screen.getByTestId("play-join-error-code").textContent).toBe("JOINING_CLOSED");
    });
    expect(screen.getByText(describeSyncError("JOINING_CLOSED").body)).toBeTruthy();
    expect(screen.getByTestId("join-btn")).toHaveProperty("disabled", false);
  });

  it("explains a full table and a rate-limited room", async () => {
    vi.mocked(joinTablePlayer).mockRejectedValueOnce(new Error("TABLE_FULL"));
    renderPlayPage("/play/K7X2PQ");

    const input = await screen.findByTestId("player-name-input");
    fireEvent.input(input, { target: { value: "Ana" } });
    fireEvent.click(screen.getByTestId("join-btn"));
    await vi.waitFor(() => {
      expect(screen.getByTestId("play-join-error-code").textContent).toBe("TABLE_FULL");
    });

    vi.mocked(joinTablePlayer).mockRejectedValueOnce(new Error("rate limit exceeded"));
    fireEvent.click(screen.getByTestId("join-btn"));
    await vi.waitFor(() => {
      expect(screen.getByTestId("play-join-error-code").textContent).toBe("rate limit exceeded");
    });
    expect(screen.getByText(describeSyncError("rate limit exceeded").body)).toBeTruthy();
  });

  it("waits for dealer approval when the table requires it", async () => {
    vi.mocked(joinTablePlayer).mockResolvedValueOnce({
      playerId: "p-new",
      playerToken: "tok-pending",
      pending: true,
    });
    createSyncedTableStore.mockImplementationOnce(() => ({
      ...buildMockStore(),
      getPlayerId: () => "p-new",
    }));

    renderPlayPage("/play/K7X2PQ");
    const input = await screen.findByTestId("player-name-input");
    fireEvent.input(input, { target: { value: "Ana" } });
    fireEvent.click(screen.getByTestId("join-btn"));

    await vi.waitFor(() => {
      expect(screen.getByTestId("pending-message").textContent).toMatch(/approve/i);
    });
    expect(savePlayerToken).toHaveBeenCalledWith("K7X2PQ", "tok-pending");
  });

  it("shows the declined page when the dealer rejects the join", async () => {
    let reason: string | null = null;
    loadPlayerToken.mockReturnValue("token-abc");
    const declining = {
      ...buildMockStore(),
      getRejectReason: () => reason,
    };
    createSyncedTableStore.mockImplementationOnce(() => declining);

    renderPlayPage("/play/K7X2PQ");
    await vi.waitFor(() => {
      expect(screen.getByTestId("player-shell")).toBeTruthy();
    });

    reason = "DECLINED";
    declining.emit({ type: "SETTINGS_CHANGED", patch: {} });

    await vi.waitFor(() => {
      expect(screen.getByTestId("play-error-code").textContent).toBe("DECLINED");
    });
  });
});
