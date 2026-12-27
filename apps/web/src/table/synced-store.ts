import {
  canUndoResult,
  endsLiveInput,
  getCurrentSeriesResults,
  replay,
  resolveEffectiveRules,
  type ComposedState,
  type GameId,
  type ResultEnvelope,
  type TableEvent,
  type TableEventType,
} from "@casino-lord/core";
import { buildImportEnvelopes, buildResultEnvelope } from "../betting/build-result-envelope.js";
import { io, type Socket } from "socket.io-client";
import { importTableResults } from "../sync/api.js";
import { newClientId } from "../sync/client-id.js";
import { saveDealerToken } from "../sync/dealer-token.js";
import { savePlayerToken } from "../sync/player-token.js";
import { SYNC_JOIN_TIMEOUT } from "../sync/error-copy.js";
import { getGame } from "./games.js";
import { buildTableMeta } from "./meta.js";
import type { UntypedGameModule } from "./module-types.js";
import { enqueueOfflineEvent, peekOfflineQueue, shiftOfflineQueue } from "./offline-queue.js";
import { loadTable, saveTableEvents } from "./persistence.js";
import type {
  ConnectionState,
  PendingPlayerEntry,
  SyncPresence,
  SyncStore,
  VirtualPendingState,
  VirtualStatus,
} from "./sync-store-types.js";
import type { Listener } from "./store.js";
import { randomId } from "../random-id.js";

type TableEventInput = { type: TableEventType } & Record<string, unknown>;

/**
 * The pause between events saved while offline, once the table is back. The server refuses
 * more than 20 a second from a dealer (SPEC.md §26), and a refused event is gone; this uses
 * half of that, which leaves room for what the dealer taps meanwhile.
 */
const OFFLINE_SEND_GAP_MS = 100;

interface PendingEmit {
  clientId: string;
  eventIndex: number;
}

export interface CreateSyncedStoreOptions {
  code: string;
  role: "dealer" | "display" | "player";
  token?: string;
  syncUrl: string;
  resolveModule?: (game: GameId) => UntypedGameModule;
  rules?: unknown;
  takeover?: boolean;
  now?: () => string;
  id?: () => string;
  onJoinError?: (code: string) => void;
  onReject?: (reason: string) => void;
  playerId?: string;
  onTrace?: (event: string, detail?: string) => void;
}

function defaultResolveModule(game: GameId): UntypedGameModule {
  const entry = getGame(game);
  if (!entry?.module) {
    throw new Error(`Unsupported game: ${game}`);
  }
  return entry.module;
}

function defaultNow(): string {
  return new Date().toISOString();
}

function defaultId(): string {
  return randomId();
}

function waitUntil(fn: () => boolean, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const tick = (): void => {
      if (fn()) {
        resolve();
        return;
      }
      if (Date.now() - start >= timeoutMs) {
        reject(new Error("timeout"));
        return;
      }
      setTimeout(tick, 20);
    };
    tick();
  });
}

const testSockets = new WeakMap<SyncStore, Socket>();
const testMessageHandlers = new WeakMap<SyncStore, (msg: Record<string, unknown>) => void>();

export function disconnectSyncStoreForTest(store: SyncStore): void {
  testSockets.get(store)?.disconnect();
}

export function reconnectSyncStoreForTest(store: SyncStore): void {
  testSockets.get(store)?.connect();
}

export function getSyncSocketForTest(store: SyncStore): Socket | undefined {
  return testSockets.get(store);
}

export function deliverMessageForTest(store: SyncStore, msg: Record<string, unknown>): void {
  testMessageHandlers.get(store)?.(msg);
}

export function createSyncedTableStore(options: CreateSyncedStoreOptions): SyncStore {
  const {
    code,
    role,
    syncUrl,
    resolveModule = defaultResolveModule,
    takeover = false,
    now = defaultNow,
    id = defaultId,
    onJoinError,
    onReject,
    onTrace,
  } = options;
  const token = options.token;
  const trace = (event: string, detail?: string): void => {
    if (detail !== undefined && detail !== "") {
      onTrace?.(event, detail);
      return;
    }
    onTrace?.(event);
  };
  const rulesExplicit = options.rules !== undefined;
  let game: GameId = "baccarat";
  let module = resolveModule(game);
  let rules: unknown = rulesExplicit ? options.rules : module.defaultRules;

  const listeners = new Set<Listener>();
  const events: TableEvent[] = [];
  let latestSeq = 0;
  let joined = false;
  let readOnly = false;
  let rejectReason: string | null = null;
  let connectionState: ConnectionState = "reconnecting";
  let presence: SyncPresence = { dealers: 0, displays: 0, players: [] };
  let playerId: string | null = options.playerId ?? null;
  let pendingPlayers: PendingPlayerEntry[] = [];
  const pending = new Map<string, PendingEmit>();
  let offlineTimer: ReturnType<typeof setTimeout> | null = null;
  let flushing = false;
  let liveInput: TableEvent | null = null;
  let virtualStatus: VirtualStatus | null = null;
  let virtualPending: VirtualPendingState | null = null;
  let lastResultAtMs = 0;

  let cachedComposed: ComposedState<unknown> | null = null;
  let composedCacheKey = "";

  const invalidateComposedCache = (): void => {
    cachedComposed = null;
    composedCacheKey = "";
  };

  const applyModuleForGame = (next: GameId): void => {
    game = next;
    module = resolveModule(next);
    if (!rulesExplicit) {
      rules = module.defaultRules;
    }
    invalidateComposedCache();
  };

  const notify = (): void => {
    for (const l of listeners) l();
  };

  const setReject = (reason: string): void => {
    rejectReason = reason;
    onReject?.(reason);
    notify();
  };

  const setConnectionState = (state: ConnectionState): void => {
    connectionState = state;
    notify();
  };

  const clearOfflineTimer = (): void => {
    if (offlineTimer) clearTimeout(offlineTimer);
    offlineTimer = null;
  };

  const scheduleOffline = (): void => {
    clearOfflineTimer();
    offlineTimer = setTimeout(() => {
      if (!joined) setConnectionState("offline");
    }, 10_000);
  };

  const persist = (): void => {
    void saveTableEvents(code, game, events);
  };

  const recomputeLatestSeq = (): void => {
    latestSeq = events.reduce((max, e) => Math.max(max, e.seq), 0);
  };

  const applyServerEvents = (incoming: TableEvent[], replace = false): void => {
    invalidateComposedCache();
    if (replace) {
      events.length = 0;
      latestSeq = 0;
    }
    for (const event of incoming) {
      if (event.seq <= latestSeq) continue;
      if (event.seq !== latestSeq + 1) {
        socket.emit("message", { op: "resync", sinceSeq: latestSeq });
        return;
      }
      events.push(event);
      latestSeq = event.seq;
    }
    persist();
    notify();
  };

  const applyIncomingEvent = (event: TableEvent): void => {
    if (event.seq <= latestSeq) return;
    if (event.seq !== latestSeq + 1) {
      socket.emit("message", { op: "resync", sinceSeq: latestSeq });
      return;
    }
    invalidateComposedCache();
    events.push(event);
    latestSeq = event.seq;
    persist();
    notify();
  };

  const rollbackPending = (clientId: string): void => {
    invalidateComposedCache();
    const p = pending.get(clientId);
    if (!p) return;
    events.splice(p.eventIndex, 1);
    pending.delete(clientId);
    for (const [cid, info] of pending) {
      if (info.eventIndex > p.eventIndex) {
        pending.set(cid, { ...info, eventIndex: info.eventIndex - 1 });
      }
    }
    recomputeLatestSeq();
    notify();
  };

  const applyOptimistic = (body: TableEventInput, clientId: string): void => {
    invalidateComposedCache();
    const event = { seq: latestSeq + 1, at: now(), ...body } as TableEvent;
    events.push(event);
    latestSeq = event.seq;
    pending.set(clientId, { clientId, eventIndex: events.length - 1 });
    notify();
  };

  const confirmPending = (clientId: string, seq: number): void => {
    invalidateComposedCache();
    const p = pending.get(clientId);
    if (!p) return;
    const event = events[p.eventIndex];
    if (event) {
      (event as { seq: number }).seq = seq;
      latestSeq = Math.max(latestSeq, seq);
    }
    pending.delete(clientId);
    persist();
    notify();
  };

  const isOnline = (): boolean => joined && connectionState === "connected" && !flushing;

  const sendPersistedEvent = async (body: TableEventInput): Promise<void> => {
    if (role === "display" || readOnly) return;
    if (role === "dealer" && readOnly) return;

    rejectReason = null;
    const clientId = newClientId();
    applyOptimistic(body, clientId);

    if (!isOnline()) {
      if (role === "player") {
        rollbackPending(clientId);
        setReject("OFFLINE");
        return;
      }
      await enqueueOfflineEvent(code, { clientId, event: body });
      persist();
      return;
    }

    socket.emit("message", { op: "event", clientId, event: body });
  };

  const flushOfflineQueue = async (): Promise<void> => {
    if (role !== "dealer" || readOnly || flushing || !joined) return;
    flushing = true;
    try {
      let item = (await peekOfflineQueue(code))[0];
      while (item && joined && connectionState === "connected") {
        if (!pending.has(item.clientId)) {
          await shiftOfflineQueue(code);
          item = (await peekOfflineQueue(code))[0];
          continue;
        }

        socket.emit("message", {
          op: "event",
          clientId: item.clientId,
          event: item.event,
        });

        try {
          await waitUntil(() => !pending.has(item!.clientId), 5000);
        } catch {
          break;
        }

        if (pending.has(item.clientId)) break;

        await shiftOfflineQueue(code);
        item = (await peekOfflineQueue(code))[0];
        if (item) await new Promise((resolve) => setTimeout(resolve, OFFLINE_SEND_GAP_MS));
      }
    } finally {
      flushing = false;
    }
  };

  const sendJoin = (takeoverJoin = false): void => {
    joined = false;
    const sinceSeq = events.reduce((max, e) => Math.max(max, e.seq), 0);
    const payload: Record<string, unknown> = {
      op: "join",
      code,
      role,
      sinceSeq,
    };
    if ((role === "dealer" || role === "player") && token) payload.token = token;
    if (takeoverJoin) payload.takeover = true;
    trace("socket-join-sent", `role=${role} sinceSeq=${sinceSeq}`);
    socket.emit("message", payload);
  };

  const handleJoined = (msg: Record<string, unknown>): void => {
    joined = true;
    readOnly = false;
    rejectReason = null;
    clearOfflineTimer();
    setConnectionState("connected");

    if (typeof msg.game === "string") {
      applyModuleForGame(msg.game as GameId);
    }

    if (Array.isArray(msg.snapshot)) {
      applyServerEvents(msg.snapshot as TableEvent[], true);
    } else if (Array.isArray(msg.events)) {
      applyServerEvents(msg.events as TableEvent[]);
    }

    if (typeof msg.seq === "number") latestSeq = Math.max(latestSeq, msg.seq);

    if (typeof msg.playerId === "string") {
      playerId = msg.playerId;
    }

    if (Array.isArray(msg.pending)) {
      pendingPlayers = msg.pending
        .filter((p): p is PendingPlayerEntry => {
          return (
            typeof p === "object" && p !== null && typeof (p as PendingPlayerEntry).id === "string"
          );
        })
        .map((p) => ({ id: p.id, name: p.name, color: p.color }));
    }

    if (msg.live && typeof msg.live === "object") {
      invalidateComposedCache();
      // The server sends the last live input's payload, not the event: wrap it, or the
      // replay reads it as an unknown event and the whole table state is lost.
      liveInput = {
        type: "LIVE_INPUT",
        payload: msg.live,
        source: "dealer",
        seq: latestSeq + 1,
        at: now(),
      };
    }

    if (msg.virtual && typeof msg.virtual === "object") {
      const v = msg.virtual as VirtualStatus;
      virtualStatus = {
        awaiting: v.awaiting,
        ...(v.turnPlayerId ? { turnPlayerId: v.turnPlayerId } : {}),
        ...(v.turnPrompt ? { turnPrompt: v.turnPrompt } : {}),
      };
    }

    persist();
    notify();
    trace("socket-joined", `playerId=${playerId ?? ""} seq=${latestSeq}`);
    void flushOfflineQueue();
  };

  // Connect only after the local log has loaded so the first join carries the
  // right sinceSeq and the server delta never lands on top of a later local merge.
  const socket: Socket = io(syncUrl, {
    path: "/ws",
    // Phones / carrier NATs often stall websocket-only; polling is the fallback.
    transports: ["websocket", "polling"],
    upgrade: true,
    autoConnect: false,
  });

  socket.on("connect", () => {
    const transport = socket.io.engine?.transport?.name;
    trace("socket-connect", transport ? `transport=${transport} id=${socket.id ?? ""}` : undefined);
    setConnectionState("reconnecting");
    clearOfflineTimer();
    sendJoin(takeover);
  });

  socket.on("connect_error", (err: Error) => {
    trace("socket-connect-error", err.message);
  });

  socket.on("disconnect", (reason) => {
    trace("socket-disconnect", String(reason));
    joined = false;
    setConnectionState("reconnecting");
    scheduleOffline();
  });

  socket.io.on("reconnect_attempt", () => {
    setConnectionState("reconnecting");
    clearOfflineTimer();
  });

  const onSocketMessage = (msg: Record<string, unknown>): void => {
    if (!msg || typeof msg !== "object") return;

    if (msg.op === "joined") {
      handleJoined(msg);
      return;
    }

    if (msg.op === "error" && typeof msg.code === "string") {
      rejectReason = msg.code;
      joined = false;
      trace("socket-error", msg.code);
      onJoinError?.(msg.code);
      notify();
      return;
    }

    if (msg.op === "event" && msg.event) {
      const event = msg.event as TableEvent;
      if (event.type === "VIRTUAL_PENDING") {
        const untilMs = Date.parse(event.untilAt);
        if (Number.isFinite(untilMs) && untilMs <= lastResultAtMs) {
          notify();
          return;
        }
        virtualPending = { kind: event.kind, untilAt: event.untilAt };
        notify();
        return;
      }
      if (event.type === "LIVE_INPUT") {
        invalidateComposedCache();
        liveInput = event;
      }
      if (event.type === "RESULT_RECORDED") {
        virtualPending = null;
        const atMs = Date.parse(event.at);
        if (Number.isFinite(atMs)) lastResultAtMs = Math.max(lastResultAtMs, atMs);
      }
      if (event.seq <= 0) {
        notify();
        return;
      }
      applyIncomingEvent(event);
      return;
    }

    if (msg.op === "virtualStatus") {
      virtualStatus = {
        awaiting: msg.awaiting as VirtualStatus["awaiting"],
        ...(typeof msg.turnPlayerId === "string" ? { turnPlayerId: msg.turnPlayerId } : {}),
        ...(typeof msg.turnPrompt === "string" ? { turnPrompt: msg.turnPrompt } : {}),
      };
      notify();
      return;
    }

    if (msg.op === "ack" && typeof msg.clientId === "string") {
      confirmPending(msg.clientId, msg.seq as number);
      return;
    }

    if (msg.op === "reject") {
      if (typeof msg.clientId === "string") {
        rollbackPending(msg.clientId);
      }
      setReject(String(msg.reason ?? "rejected"));
      return;
    }

    if (msg.op === "presence") {
      const rawPlayers = Array.isArray(msg.players) ? msg.players : [];
      presence = {
        dealers: Number(msg.dealers ?? 0),
        displays: Number(msg.displays ?? 0),
        players: rawPlayers
          .filter((p): p is { id: string; connected: boolean } => {
            return (
              typeof p === "object" && p !== null && typeof (p as { id?: unknown }).id === "string"
            );
          })
          .map((p) => ({ id: p.id, connected: Boolean(p.connected) })),
      };
      notify();
      return;
    }

    if (msg.op === "pending" && Array.isArray(msg.players)) {
      pendingPlayers = msg.players
        .filter((p): p is PendingPlayerEntry => {
          return (
            typeof p === "object" && p !== null && typeof (p as PendingPlayerEntry).id === "string"
          );
        })
        .map((p) => ({ id: p.id, name: p.name, color: p.color }));
      notify();
      return;
    }

    if (msg.op === "demoted") {
      readOnly = true;
      notify();
    }
  };

  socket.on("message", onSocketMessage);

  let destroyed = false;
  void loadTable(code)
    .then((stored) => {
      if (stored && stored.events.length > 0 && events.length === 0) {
        invalidateComposedCache();
        events.push(...stored.events);
        applyModuleForGame(stored.game);
        recomputeLatestSeq();
        notify();
      }
    })
    .catch(() => undefined)
    .then(() => {
      if (destroyed) return;
      trace("socket-connect-start", syncUrl);
      socket.connect();
    });

  if (role === "dealer" && token) saveDealerToken(code, token);
  if (role === "player" && token) savePlayerToken(code, token);

  const getEventsForReplay = (): TableEvent[] => {
    const list = [...events];
    // The latest live input goes last (the dealer's own may not be in the log yet), unless
    // the log has moved past it: a result recorded at or after it closed its round, and
    // replaying it again would bring back the dice or cards that round already used.
    const live = liveInput;
    if (live && !events.some((e) => e.seq >= live.seq && endsLiveInput(e))) list.push(live);
    return list;
  };

  const composedCacheKeyFor = (): string =>
    `${game}:${events.length}:${latestSeq}:${liveInput?.seq ?? 0}`;

  const getComposed = (): ComposedState<unknown> => {
    const key = composedCacheKeyFor();
    if (cachedComposed && composedCacheKey === key) {
      return cachedComposed;
    }
    cachedComposed = replay(getEventsForReplay(), module, rules, { code, includeEphemeral: true });
    composedCacheKey = key;
    return cachedComposed;
  };

  const getRules = (): unknown => {
    const composed = getComposed();
    return resolveEffectiveRules(rules, composed.platform.settings.rules);
  };

  const getTableMeta = () => {
    const composed = getComposed();
    return buildTableMeta(composed, events, module, composed.module);
  };

  const emitLive = (body: TableEventInput): void => {
    if (role === "display" || readOnly) return;
    if (body.type === "LIVE_INPUT") {
      invalidateComposedCache();
      liveInput = { seq: latestSeq + 1, at: now(), ...body } as TableEvent;
      notify();
      if (joined && connectionState === "connected") {
        socket.emit("message", {
          op: "event",
          clientId: newClientId(),
          event: body,
        });
      }
      return;
    }
    void sendPersistedEvent(body);
  };

  const canUndoLastResult = (): { ok: boolean; reason?: string } => {
    const composed = getComposed();
    const results = getCurrentSeriesResults(composed.platform);
    if (results.length === 0) {
      return { ok: false, reason: "No result to undo." };
    }
    const last = results[results.length - 1]!;
    return canUndoResult(composed.platform, last.id);
  };

  const record = (result: unknown, opts: { quick: boolean }): void => {
    const composed = getComposed();
    const envelope = buildResultEnvelope(composed, result, {
      id: id(),
      now: now(),
      quick: opts.quick,
    });
    void sendPersistedEvent({ type: "RESULT_RECORDED", result: envelope });
  };

  const store: SyncStore = {
    get code() {
      return code;
    },
    get game() {
      return game;
    },
    get events() {
      return events;
    },
    getComposed,
    getRules,
    getTableMeta,
    getModule: () => module,
    emit: emitLive,
    record,
    canUndoLastResult,
    undoLastResult: () => {
      const check = canUndoLastResult();
      if (!check.ok) return;
      const composed = getComposed();
      const results = getCurrentSeriesResults(composed.platform);
      if (results.length === 0) return;
      void sendPersistedEvent({ type: "RESULT_UNDONE", resultId: results[results.length - 1]!.id });
    },
    editResult: (result) => {
      void sendPersistedEvent({ type: "RESULT_EDITED", result });
    },
    deleteResult: (resultId) => {
      void sendPersistedEvent({ type: "RESULT_DELETED", resultId });
    },
    startNewSeries: (label, opts) => {
      void sendPersistedEvent({
        type: "SERIES_STARTED",
        seriesId: id(),
        ...(label !== undefined ? { label } : {}),
        ...(opts?.auto ? { auto: true } : {}),
      });
    },
    endSession: () => {
      void sendPersistedEvent({ type: "SESSION_ENDED" });
    },
    importResults: async (results) => {
      if (role !== "dealer" || !token) throw new Error("not authorized");
      if (readOnly) throw new Error("demoted");
      if (results.length === 0) return;
      // Not shown ahead of the server: the events come back in order with everyone else's.
      const envelopes = buildImportEnvelopes(getComposed(), results, { id, now });
      await importTableResults(syncUrl, code, envelopes, token);
    },
    sendVirtual: (kind, payload) => {
      if (role === "display" || readOnly) return;
      const clientId = newClientId();
      socket.emit("message", {
        op: "virtual",
        kind,
        clientId,
        ...(payload !== undefined ? { payload } : {}),
      });
    },
    getVirtualStatus: () => virtualStatus,
    getVirtualPending: () => virtualPending,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getConnectionState: () => connectionState,
    getPresence: () => presence,
    isReadOnly: () => readOnly,
    getRejectReason: () => rejectReason,
    takeover: () => {
      readOnly = false;
      sendJoin(true);
    },
    destroy: () => {
      destroyed = true;
      clearOfflineTimer();
      socket.disconnect();
      listeners.clear();
    },
    getDealerToken: () => (role === "dealer" ? (token ?? null) : null),
    getPlayerId: () => playerId,
    getPendingPlayers: () => pendingPlayers,
    sendAdmit: (targetPlayerId, accept) => {
      if (role !== "dealer" || readOnly) return;
      socket.emit("message", { op: "admit", playerId: targetPlayerId, accept });
    },
  };

  testSockets.set(store, socket);
  testMessageHandlers.set(store, onSocketMessage);
  return store;
}

export function waitForSyncReady(store: SyncStore, timeoutMs = 8000): Promise<void> {
  return new Promise((resolve, reject) => {
    if (store.getConnectionState() === "connected") {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      unsub();
      reject(new Error(SYNC_JOIN_TIMEOUT));
    }, timeoutMs);
    const unsub = store.subscribe(() => {
      const err = store.getRejectReason();
      if (err) {
        clearTimeout(timer);
        unsub();
        reject(new Error(err));
        return;
      }
      if (store.getConnectionState() === "connected") {
        clearTimeout(timer);
        unsub();
        resolve();
      }
    });
  });
}
