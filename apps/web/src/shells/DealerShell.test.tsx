/**
 * @vitest-environment jsdom
 */
import "fake-indexeddb/auto";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocationProvider } from "preact-iso";
import { DEFAULT_TABLE_SETTINGS, type TableEvent } from "@casino-lord/core";
import { createStubModule, STUB_RULES } from "@casino-lord/core/testing";
import { crapsModule, DEFAULT_CRAPS_RULES } from "@casino-lord/game-craps";
import { DEFAULT_ROULETTE_RULES, rouletteModule } from "@casino-lord/game-roulette";
import { baccaratModule, DEFAULT_BACCARAT_RULES } from "@casino-lord/game-baccarat";
import { asUntypedModule } from "../table/module-types.js";
import { DEFAULT_DEVICE_SETTINGS } from "../settings/device-settings.js";
import { createTableStore, type TableStore } from "../table/store.js";
import { UiProviders } from "../ui/test-providers.js";
import { DealerShell } from "./DealerShell.js";

vi.mock("../sync/urls.js", () => ({
  tableUrl: (path: string) => `http://127.0.0.1:3000${path}`,
}));

function renderDealerShell(props: Parameters<typeof DealerShell>[0]) {
  return render(
    <UiProviders>
      <LocationProvider>
        <DealerShell {...props} />
      </LocationProvider>
    </UiProviders>,
  );
}

function openDealerMenu(): void {
  fireEvent.click(screen.getByTestId("menu-btn"));
}

describe("DealerShell", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("renders header and action bar with stub module", () => {
    const module = asUntypedModule(createStubModule());
    const store = createTableStore({
      game: "baccarat",
      module,
      rules: STUB_RULES,
      rng: () => 0,
      now: () => "2026-01-01T00:00:00.000Z",
      id: () => "s1",
    });

    renderDealerShell({
      store,
      module,
      rules: STUB_RULES,
      deviceSettings: DEFAULT_DEVICE_SETTINGS,
      onDeviceSettingsChange: () => {},
    });

    expect(screen.getByTestId("dealer-shell")).toBeTruthy();
    expect(screen.getByTestId("undo-btn")).toBeTruthy();
    expect(screen.getByTestId("confirm-btn")).toBeTruthy();
    expect(screen.getByText(store.code)).toBeTruthy();
  });

  it("virtual table shows DEAL button, commitment prefix, and emits virtual op", () => {
    const module = asUntypedModule(createStubModule());
    const baseStore = createTableStore({
      game: "baccarat",
      module,
      rules: STUB_RULES,
      rng: () => 0,
      now: () => "2026-01-01T00:00:00.000Z",
      id: () => "s1",
    });
    const sendVirtual = vi.fn();
    const events: TableEvent[] = [
      {
        seq: 1,
        at: "2026-01-01T00:00:00.000Z",
        type: "TABLE_CREATED",
        game: "baccarat",
        participation: { playerMode: "off", bank: "none", outcomeSource: "virtual" },
        settings: DEFAULT_TABLE_SETTINGS,
      },
      {
        seq: 2,
        at: "2026-01-01T00:00:01.000Z",
        type: "SERIES_STARTED",
        seriesId: "s1",
        commit: "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789",
      },
    ];
    const store: TableStore = {
      ...baseStore,
      get events() {
        return events;
      },
      getComposed: () => ({
        ...baseStore.getComposed(),
        platform: {
          ...baseStore.getComposed().platform,
          participation: { playerMode: "off", bank: "none", outcomeSource: "virtual" },
        },
      }),
      sendVirtual,
    };

    renderDealerShell({
      store,
      module,
      rules: STUB_RULES,
      deviceSettings: DEFAULT_DEVICE_SETTINGS,
      onDeviceSettingsChange: () => {},
    });

    expect(screen.getByTestId("deal-btn")).toBeTruthy();
    expect(screen.getByTestId("virtual-commit").textContent).toContain("abcdef01");
    fireEvent.click(screen.getByTestId("deal-btn"));
    expect(sendVirtual).toHaveBeenCalledWith("trigger");
  });

  it("shows assigned shooter name for craps table", () => {
    const module = asUntypedModule(crapsModule);
    const store = createTableStore({
      game: "craps",
      module,
      rules: DEFAULT_CRAPS_RULES,
      rng: () => 0,
      now: () => "2026-01-01T00:00:00.000Z",
      id: () => "s1",
    });
    store.emit({
      type: "PLAYER_JOINED",
      player: {
        id: "p1",
        name: "Ana",
        color: "#E53935",
        status: "active",
        joinedAt: "2026-01-01T00:00:00.000Z",
      },
    });

    renderDealerShell({
      store,
      module,
      rules: DEFAULT_CRAPS_RULES,
      deviceSettings: DEFAULT_DEVICE_SETTINGS,
      onDeviceSettingsChange: () => {},
    });

    expect(screen.getByTestId("dealer-shooter-name").textContent).toBe("Shooter: Ana");
  });

  it("import shows player and bet counts from export envelope", async () => {
    const module = asUntypedModule(createStubModule());
    const store = createTableStore({
      game: "baccarat",
      module,
      rules: STUB_RULES,
      rng: () => 0,
      now: () => "2026-01-01T00:00:00.000Z",
      id: () => "s1",
    });
    const exportText = [
      "#casino-lord v3 game=baccarat table=TEST01 series=1 started=2026-01-01T00:00:00.000Z source=physical rules=eyJ0aHJlc2hvbGQiOjEwfQ",
      "15",
      "#players",
      "p1 Ana issued=500 net=0 final=500",
      "#bets",
      "r1 p1 high 100 win 100",
    ].join("\n");

    renderDealerShell({
      store,
      module,
      rules: STUB_RULES,
      deviceSettings: DEFAULT_DEVICE_SETTINGS,
      onDeviceSettingsChange: () => {},
    });

    openDealerMenu();
    fireEvent.click(screen.getByTestId("menu-import"));
    fireEvent.input(screen.getByTestId("prompt-sheet-input"), { target: { value: exportText } });

    await waitFor(() => {
      expect(screen.getByTestId("prompt-sheet-preview").textContent).toBe(
        "1 players, 1 bets — not imported",
      );
    });

    fireEvent.click(screen.getByTestId("prompt-sheet-confirm"));

    await waitFor(() => {
      expect(store.events.filter((e) => e.type === "RESULT_RECORDED")).toHaveLength(1);
      expect(screen.getByTestId("dealer-toast").textContent).toContain(
        "Imported 1 result. 1 players, 1 bets in this export — not imported",
      );
    });
  });

  // SPEC.md §18, betting.autoCloseOnEntry.
  it.each([
    ["closes the betting and pays the winner", true, { bankroll: 600, round: "settled" }],
    ["leaves the bets alone with auto-close off", false, { bankroll: 400, round: "open" }],
  ])("a one-tap result with bets open %s", (_what, autoCloseOnEntry, expected) => {
    let n = 0;
    const module = asUntypedModule(baccaratModule);
    const store = createTableStore({
      game: "baccarat",
      module,
      rules: DEFAULT_BACCARAT_RULES,
      rng: () => 0,
      now: () => "2026-01-01T00:00:00.000Z",
      id: () => `id-${++n}`,
      participation: { playerMode: "on", bank: "house", outcomeSource: "physical" },
    });
    store.emit({
      type: "SETTINGS_CHANGED",
      patch: { betting: { betTimerSec: 0, autoOpenDelayMs: 0, autoCloseOnEntry } },
    });
    store.emit({
      type: "PLAYER_JOINED",
      player: {
        id: "p1",
        name: "Ana",
        color: "#f00",
        status: "active",
        joinedAt: "2026-01-01T00:00:00.000Z",
      },
    });
    store.emit({ type: "BANK_ISSUED", playerId: "p1", amount: 500, reason: "buyin" });
    store.emit({ type: "BETS_OPENED", roundId: "r1" });
    store.emit({
      type: "BET_PLACED",
      bet: {
        id: "b1",
        playerId: "p1",
        roundId: "r1",
        type: "player",
        amount: 100,
        declared: false,
        working: false,
        placedAt: "2026-01-01T00:00:00.000Z",
        originRoundId: "r1",
      },
    });
    renderDealerShell({
      store,
      module,
      rules: DEFAULT_BACCARAT_RULES,
      deviceSettings: DEFAULT_DEVICE_SETTINGS,
      onDeviceSettingsChange: () => {},
    });

    const chip = screen.getByTestId("outcome-chip-P");
    fireEvent.pointerDown(chip, { pointerId: 1 });
    fireEvent.pointerUp(chip, { pointerId: 1 });

    const { platform } = store.getComposed();
    expect(platform.currentSeriesResults).toHaveLength(1);
    expect({ bankroll: platform.bankrolls.p1, round: platform.rounds[0]?.status }).toEqual(
      expected,
    );
  });

  it("opens no new round while an undone one waits for its result", () => {
    let n = 0;
    const module = asUntypedModule(baccaratModule);
    const store = createTableStore({
      game: "baccarat",
      module,
      rules: DEFAULT_BACCARAT_RULES,
      rng: () => 0,
      now: () => new Date(Date.UTC(2026, 0, 1, 0, 0, ++n)).toISOString(),
      id: () => `id-${++n}`,
      participation: { playerMode: "on", bank: "house", outcomeSource: "physical" },
    });
    renderDealerShell({
      store,
      module,
      rules: DEFAULT_BACCARAT_RULES,
      deviceSettings: DEFAULT_DEVICE_SETTINGS,
      onDeviceSettingsChange: () => {},
    });
    const record = (outcome: "P" | "B") => {
      const chip = screen.getByTestId(`outcome-chip-${outcome}`);
      fireEvent.pointerDown(chip, { pointerId: 1 });
      fireEvent.pointerUp(chip, { pointerId: 1 });
    };
    const statuses = () => store.getComposed().platform.rounds.map((r) => r.status);
    const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

    fireEvent.click(screen.getByTestId("betting-toggle-btn"));
    record("P");
    wait(3_500);
    expect(statuses()).toEqual(["settled", "open"]);
    record("P");
    fireEvent.click(screen.getByTestId("undo-btn"));
    fireEvent.click(screen.getByTestId("undo-btn"));
    wait(10_000);
    expect(statuses()).toEqual(["settled", "closed"]);
    record("B");
    wait(3_500);
    expect(statuses()).toEqual(["settled", "settled", "open"]);
  });

  it("keeps the bets that are up when the dealer opens the betting again", () => {
    let n = 0;
    const module = asUntypedModule(baccaratModule);
    const store = createTableStore({
      game: "baccarat",
      module,
      rules: DEFAULT_BACCARAT_RULES,
      rng: () => 0,
      now: () => new Date(Date.UTC(2026, 0, 1, 0, 0, ++n)).toISOString(),
      id: () => `id-${++n}`,
      participation: { playerMode: "on", bank: "house", outcomeSource: "physical" },
    });
    renderDealerShell({
      store,
      module,
      rules: DEFAULT_BACCARAT_RULES,
      deviceSettings: DEFAULT_DEVICE_SETTINGS,
      onDeviceSettingsChange: () => {},
    });
    const toggle = () => fireEvent.click(screen.getByTestId("betting-toggle-btn"));
    const rounds = () => store.getComposed().platform.rounds.map((r) => [r.id, r.status]);

    toggle();
    const [[id]] = rounds() as [[string, string]];
    toggle();
    expect(rounds()).toEqual([[id, "closed"]]);
    toggle();
    expect(rounds()).toEqual([[id, "open"]]);
    fireEvent.pointerDown(screen.getByTestId("outcome-chip-P"), { pointerId: 1 });
    fireEvent.pointerUp(screen.getByTestId("outcome-chip-P"), { pointerId: 1 });
    expect(rounds()).toEqual([[id, "settled"]]);
  });

  // SPEC.md §13.1: the next round opens after the result, by itself or by the dealer.
  it("opens no betting while the app plays a hand", async () => {
    const module = asUntypedModule(rouletteModule);
    const store = createTableStore({
      game: "roulette",
      module,
      rules: DEFAULT_ROULETTE_RULES,
      rng: () => 0,
      participation: { playerMode: "on", bank: "house", outcomeSource: "virtual" },
    });
    const virtual = { ...store.getComposed().platform.settings.virtual, wheelSpinMs: 5_000 };
    store.emit({ type: "SETTINGS_CHANGED", patch: { virtual } });
    renderDealerShell({
      store,
      module,
      rules: DEFAULT_ROULETTE_RULES,
      deviceSettings: DEFAULT_DEVICE_SETTINGS,
      onDeviceSettingsChange: () => {},
    });
    const statuses = () => store.getComposed().platform.rounds.map((r) => r.status);
    const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

    fireEvent.click(screen.getByTestId("betting-toggle-btn"));
    fireEvent.click(screen.getByTestId("deal-btn"));
    await wait(1_000);
    expect(statuses()).toEqual(["closed"]);
    fireEvent.click(screen.getByTestId("betting-toggle-btn"));
    expect(statuses()).toEqual(["closed"]);
    expect(screen.getByTestId("dealer-toast").textContent).toContain("after this spin");
    await wait(5_000);
    expect(statuses()).toEqual(["settled"]);

    // The dealer spins again before the next round has opened by itself: it waits for that spin.
    fireEvent.click(screen.getByTestId("deal-btn"));
    await wait(4_500);
    expect(statuses()).toEqual(["settled"]);
    await wait(4_500);
    expect(store.events.filter((e) => e.type === "RESULT_RECORDED")).toHaveLength(2);
    expect(statuses()).toEqual(["settled", "open"]);
  });

  it("goes on opening rounds after one was undone with the next already open", () => {
    let n = 0;
    const module = asUntypedModule(baccaratModule);
    const store = createTableStore({
      game: "baccarat",
      module,
      rules: DEFAULT_BACCARAT_RULES,
      rng: () => 0,
      now: () => new Date(Date.UTC(2026, 0, 1, 0, 0, ++n)).toISOString(),
      id: () => `id-${++n}`,
      participation: { playerMode: "on", bank: "house", outcomeSource: "physical" },
    });
    renderDealerShell({
      store,
      module,
      rules: DEFAULT_BACCARAT_RULES,
      deviceSettings: DEFAULT_DEVICE_SETTINGS,
      onDeviceSettingsChange: () => {},
    });
    const record = (outcome: "P" | "B") => {
      const chip = screen.getByTestId(`outcome-chip-${outcome}`);
      fireEvent.pointerDown(chip, { pointerId: 1 });
      fireEvent.pointerUp(chip, { pointerId: 1 });
    };
    const statuses = () => store.getComposed().platform.rounds.map((r) => r.status);
    const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

    fireEvent.click(screen.getByTestId("betting-toggle-btn"));
    record("P");
    wait(3_500);
    fireEvent.click(screen.getByTestId("undo-btn"));
    fireEvent.click(screen.getByTestId("undo-btn"));
    record("B");
    wait(3_500);
    expect(statuses()).toEqual(["settled", "open"]);
    record("P");
    wait(3_500);
    expect(statuses()).toEqual(["settled", "settled", "open"]);
  });

  describe("putting a craps result right", () => {
    function setupCraps() {
      let n = 0;
      const module = asUntypedModule(crapsModule);
      const store = createTableStore({
        game: "craps",
        module,
        rules: DEFAULT_CRAPS_RULES,
        rng: () => 0,
        now: () => new Date(Date.UTC(2026, 0, 1, 0, 0, ++n)).toISOString(),
        id: () => `id-${++n}`,
        participation: { playerMode: "on", bank: "house", outcomeSource: "physical" },
      });
      renderDealerShell({
        store,
        module,
        rules: DEFAULT_CRAPS_RULES,
        deviceSettings: DEFAULT_DEVICE_SETTINGS,
        onDeviceSettingsChange: () => {},
      });
      const tap = (testId: string) => {
        const el = screen.getByTestId(testId);
        fireEvent.pointerDown(el, { pointerId: 1 });
        fireEvent.pointerUp(el, { pointerId: 1 });
        fireEvent.click(el);
      };
      const totals = () =>
        store
          .getComposed()
          .platform.currentSeriesResults.map((r) => (r.data as { total: number }).total);
      return { store, tap, totals };
    }

    it("a one-tap total changes the roll being edited instead of adding one", () => {
      const { tap, totals } = setupCraps();
      fireEvent.click(screen.getByTestId("total-mode-toggle"));
      tap("outcome-chip-t4");
      tap("outcome-chip-t9");
      expect(totals()).toEqual([4, 9]);

      openDealerMenu();
      fireEvent.click(screen.getByTestId("menu-history"));
      fireEvent.click(screen.getByTestId("history-row-1"));
      fireEvent.click(screen.getByTestId("history-edit-btn"));
      tap("outcome-chip-t8");
      expect(totals()).toEqual([4, 8]);
    });

    // SPEC.md §8.6: a seven-out raises SERIES_STARTED { auto: true }.
    it("a one-tap seven-out starts the next shooter, and only a seven-out does", () => {
      const { store, tap } = setupCraps();
      const shooters = () => store.events.filter((e) => e.type === "SERIES_STARTED");
      fireEvent.click(screen.getByTestId("total-mode-toggle"));
      tap("outcome-chip-t7");
      tap("outcome-chip-t4");
      expect(shooters()).toHaveLength(1);
      tap("outcome-chip-t7");
      expect(shooters()).toHaveLength(2);
      expect(shooters().at(-1)).toMatchObject({ auto: true });
    });

    // SPEC-CRAPS §5.3: undoing a seven-out also takes back the shooter it started.
    it("a seven-out can be undone, and the shooter it started goes with it", () => {
      const { tap, totals } = setupCraps();
      const header = () => screen.getByTestId("dealer-shell").querySelector("header")!.textContent;
      const undo = screen.getByTestId<HTMLButtonElement>("undo-btn");
      fireEvent.click(screen.getByTestId("total-mode-toggle"));
      tap("outcome-chip-t4");
      tap("outcome-chip-t7");
      expect(header()).toContain("Shooter 2");
      expect(totals()).toEqual([]);

      expect(undo.disabled).toBe(false);
      fireEvent.click(undo);
      expect(undo.textContent).toBe("Tap again to undo Roll 2");
      fireEvent.click(undo);
      expect(header()).toContain("Shooter 1");
      expect(totals()).toEqual([4]);
      expect(screen.getByTestId("dealer-puck").textContent).toContain("4");
    });

    it("a seven-out can be edited after the next shooter has rolled", () => {
      const { tap, totals } = setupCraps();
      fireEvent.click(screen.getByTestId("total-mode-toggle"));
      tap("outcome-chip-t4");
      tap("outcome-chip-t7");
      tap("outcome-chip-t11");
      expect(totals()).toEqual([11]);

      openDealerMenu();
      fireEvent.click(screen.getByTestId("menu-history"));
      expect(screen.getByTestId("history-series-1").textContent).toBe("Shooter 1");
      fireEvent.click(screen.getByTestId("history-row-1-1"));
      fireEvent.click(screen.getByTestId("history-edit-btn"));
      expect(screen.getByTestId("edit-banner").textContent).toContain("Editing Roll 2");
      tap("outcome-chip-t8");
      expect(totals()).toEqual([4, 8, 11]);

      // One shooter's rolls again, numbered in order.
      openDealerMenu();
      fireEvent.click(screen.getByTestId("menu-history"));
      expect(screen.queryByTestId("history-series-1")).toBeNull();
      const rows = [...screen.getByTestId("history-list").querySelectorAll("button")];
      expect(rows.map((row) => row.dataset.testid)).toEqual([
        "history-row-2",
        "history-row-1",
        "history-row-0",
      ]);
    });
  });

  it("says why when an import fails", async () => {
    const module = asUntypedModule(createStubModule());
    const store = createTableStore({
      game: "baccarat",
      module,
      rules: STUB_RULES,
      rng: () => 0,
      now: () => "2026-01-01T00:00:00.000Z",
      id: () => "s1",
    });
    store.importResults = () => Promise.reject(new Error("MIXED_SERIES"));

    renderDealerShell({
      store,
      module,
      rules: STUB_RULES,
      deviceSettings: DEFAULT_DEVICE_SETTINGS,
      onDeviceSettingsChange: () => {},
    });
    openDealerMenu();
    fireEvent.click(screen.getByTestId("menu-import"));
    fireEvent.input(screen.getByTestId("prompt-sheet-input"), { target: { value: "15" } });
    fireEvent.click(screen.getByTestId("prompt-sheet-confirm"));

    await waitFor(() => {
      expect(screen.getByTestId("dealer-toast").textContent).toContain(
        "Import failed — the app is dealing at this table",
      );
    });
  });

  it("disconnect navigates away without ending session", () => {
    const module = asUntypedModule(createStubModule());
    const store = createTableStore({
      game: "baccarat",
      module,
      rules: STUB_RULES,
      rng: () => 0,
      now: () => "2026-01-01T00:00:00.000Z",
      id: () => "s1",
    });
    const onDisconnect = vi.fn();

    renderDealerShell({
      store,
      module,
      rules: STUB_RULES,
      deviceSettings: DEFAULT_DEVICE_SETTINGS,
      onDeviceSettingsChange: () => {},
      onDisconnect,
    });

    openDealerMenu();
    fireEvent.click(screen.getByTestId("menu-disconnect"));

    expect(onDisconnect).toHaveBeenCalled();
    expect(store.events.some((e) => e.type === "SESSION_ENDED")).toBe(false);
  });

  it("ends session after destructive hold-to-confirm", async () => {
    const module = asUntypedModule(createStubModule());
    const store = createTableStore({
      game: "baccarat",
      module,
      rules: STUB_RULES,
      rng: () => 0,
      now: () => "2026-01-01T00:00:00.000Z",
      id: () => "s1",
    });

    renderDealerShell({
      store,
      module,
      rules: STUB_RULES,
      deviceSettings: DEFAULT_DEVICE_SETTINGS,
      onDeviceSettingsChange: () => {},
    });

    openDealerMenu();
    fireEvent.click(screen.getByTestId("menu-end-session"));
    expect(screen.getByTestId("confirm-sheet")).toBeTruthy();

    const confirmBtn = screen.getByTestId("confirm-sheet-confirm");
    fireEvent.pointerDown(confirmBtn);
    await vi.advanceTimersByTimeAsync(650);
    fireEvent.pointerUp(confirmBtn);

    await waitFor(() => {
      expect(store.events.some((e) => e.type === "SESSION_ENDED")).toBe(true);
    });
  });

  it("starts new series after confirm sheet", async () => {
    const module = asUntypedModule(createStubModule());
    const store = createTableStore({
      game: "baccarat",
      module,
      rules: STUB_RULES,
      rng: () => 0,
      now: () => "2026-01-01T00:00:00.000Z",
      id: () => "s1",
    });
    const before = store.getTableMeta().seriesNumber;

    renderDealerShell({
      store,
      module,
      rules: STUB_RULES,
      deviceSettings: DEFAULT_DEVICE_SETTINGS,
      onDeviceSettingsChange: () => {},
    });

    openDealerMenu();
    fireEvent.click(screen.getByTestId("menu-new-series"));
    fireEvent.click(screen.getByTestId("confirm-sheet-confirm"));

    await waitFor(() => {
      expect(store.getTableMeta().seriesNumber).toBe(before + 1);
    });
  });
});
