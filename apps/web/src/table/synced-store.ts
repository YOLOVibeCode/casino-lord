import {
  canUndoResult,
  endsLiveInput,
  getLastResult,
  replay,
  resolveEffectiveRules,
  roundForRidingBets,
  stableStringify,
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
import { enqueueOfflineEvent, peekOfflineQueue, removeOfflineEvent } from "./offline-queue.js";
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

/** An event of ours that isn't in the server's log yet, as far as we know. */
interface PendingEvent {
  body: TableEventInput;
  at: string;
  /** The last event of the server's when we made this one: in its log, this comes after it. */
  after: number;
  /** Given to this connection. A new connection gets it again; the server takes it once. */
  sent: boolean;
  /** Also kept on this device, because it was made offline. */
  saved: boolean;
  /** Its number in the server's log, once acknowledged. The event itself is right behind. */
  seq?: number;
}

function isSameEvent(event: TableEvent, body: TableEventInput): boolean {
  return stableStringify({ ...event, seq: undefined, at: undefined }) === stableStringify(body);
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
  /**
   * The server's log, which alone decides what happened and in which order. Taps cross on the
   * way: while ours is travelling, somebody else's can take the number we would have given it.
   */
  const confirmed: TableEvent[] = [];
  let confirmedSeq = 0;
  /** Ours that aren't in it yet, by client id, in the order we made them. */
  const pending = new Map<string, PendingEvent>();
  /** What the screens show: the server's log, and ours after it until they are in it. */
  const events: TableEvent[] = [];
  let joined = false;
  let readOnly = false;
  let rejectReason: string | null = null;
  let connectionState: ConnectionState = "reconnecting";
  let presence: SyncPresence = { dealers: 0, displays: 0, players: [] };
  let playerId: string | null = options.playerId ?? null;
  let pendingPlayers: PendingPlayerEntry[] = [];
  let offlineTimer: ReturnType<typeof setTimeout> | null = null;
  let sending = false;
  let liveInput: TableEvent | null = null;
  let virtualStatus: VirtualStatus | null = null;
  let virtualPending: VirtualPendingState | null = null;
  let lastResultAtMs = 0;

  let cachedComposed: ComposedState<unknown> | null = null;

  const invalidateComposedCache = (): void => {
    cachedComposed = null;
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
    void saveTableEvents(code, game, confirmed, { fromServer: true });
  };

  const latestSeq = (): number => confirmedSeq + pending.size;

  /** Puts the two parts together again after either has changed. */
  const refreshEvents = (): void => {
    invalidateComposedCache();
    events.length = 0;
    for (const event of confirmed) events.push(event);
    let seq = confirmedSeq;
    for (const own of pending.values()) {
      seq += 1;
      events.push({ seq, at: own.at, ...own.body } as TableEvent);
    }
  };

  const forgetPending = (clientId: string): void => {
    if (pending.get(clientId)?.saved) void removeOfflineEvent(code, clientId);
    pending.delete(clientId);
  };

  /** Takes an event into the log. If it is one of ours, it is no longer pending. */
  const confirm = (event: TableEvent): void => {
    confirmed.push(event);
    confirmedSeq = event.seq;
    for (const [clientId, own] of pending) {
      const isOwn =
        own.seq !== undefined
          ? own.seq === event.seq
          : event.seq > own.after && isSameEvent(event, own.body);
      if (isOwn) {
        forgetPending(clientId);
        return;
      }
    }
  };

  /**
   * Takes in the server's reply to a join. Its numbers can have gaps, where it had live input
   * that it doesn't keep; nothing is missing.
   */
  const applyServerLog = (incoming: TableEvent[], seq: number, replace: boolean): void => {
    if (replace) {
      confirmed.length = 0;
      confirmedSeq = 0;
    }
    for (const event of incoming) {
      if (event.seq > confirmedSeq) confirm(event);
    }
    confirmedSeq = Math.max(confirmedSeq, seq);
  };

  const applyIncomingEvent = (event: TableEvent): void => {
    if (event.seq <= confirmedSeq) return;
    if (event.seq !== confirmedSeq + 1) {
      socket.emit("message", { op: "resync", sinceSeq: confirmedSeq });
      return;
    }
    confirm(event);
    refreshEvents();
    persist();
    notify();
  };

  const handleAck = (clientId: string, seq: number): void => {
    const own = pending.get(clientId);
    if (!own) return;
    own.seq = seq;
    // Usually the event comes next. The server can also have had it already.
    if (seq > confirmedSeq) return;
    forgetPending(clientId);
    refreshEvents();
    notify();
  };

  const isOnline = (): boolean => joined && connectionState === "connected";

  /** Sends what waits, in order; what was made offline at a pace the server accepts. */
  const sendPending = async (): Promise<void> => {
    if (sending) return;
    sending = true;
    try {
      while (isOnline() && !readOnly) {
        const next = [...pending].find(([, own]) => !own.sent);
        if (!next) break;
        const [clientId, own] = next;
        own.sent = true;
        socket.emit("message", { op: "event", clientId, event: own.body });
        if (own.saved) await new Promise((resolve) => setTimeout(resolve, OFFLINE_SEND_GAP_MS));
      }
    } finally {
      sending = false;
    }
  };

  const sendPersistedEvent = (body: TableEventInput): void => {
    if (role === "display" || readOnly) return;
    rejectReason = null;
    const saved = !isOnline();
    if (saved && role === "player") {
      setReject("OFFLINE");
      return;
    }
    const clientId = newClientId();
    const after = confirmedSeq;
    pending.set(clientId, { body, at: now(), after, sent: false, saved });
    refreshEvents();
    notify();
    if (saved) void enqueueOfflineEvent(code, { clientId, event: body, after });
    void sendPending();
  };

  const sendJoin = (takeoverJoin = false): void => {
    joined = false;
    const sinceSeq = confirmedSeq;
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
    // A deal that was under way when the connection was lost may never have finished.
    virtualPending = null;
    clearOfflineTimer();
    setConnectionState("connected");

    if (typeof msg.game === "string") {
      applyModuleForGame(msg.game as GameId);
    }

    const whole = Array.isArray(msg.snapshot);
    const incoming = (whole ? msg.snapshot : msg.events) as TableEvent[] | undefined;
    applyServerLog(incoming ?? [], typeof msg.seq === "number" ? msg.seq : 0, whole);
    refreshEvents();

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
        seq: latestSeq() + 1,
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
    trace("socket-joined", `playerId=${playerId ?? ""} seq=${confirmedSeq}`);
    void sendPending();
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
    for (const own of pending.values()) own.sent = false;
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
      handleAck(msg.clientId, msg.seq as number);
      return;
    }

    if (msg.op === "reject") {
      if (typeof msg.clientId === "string") {
        forgetPending(msg.clientId);
        refreshEvents();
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
  void Promise.all([loadTable(code), role === "dealer" ? peekOfflineQueue(code) : []])
    .then(([stored, queued]) => {
      if (stored?.fromServer && stored.events.length > 0 && confirmed.length === 0) {
        applyModuleForGame(stored.game);
        applyServerLog(stored.events, 0, true);
      }
      // Recorded offline before the page was loaded again, so before anything made since.
      const since = [...pending];
      pending.clear();
      for (const { clientId, event: body, enqueuedAt: at, after = 0 } of queued) {
        pending.set(clientId, {
          body: body as TableEventInput,
          at,
          after,
          sent: false,
          saved: true,
        });
      }
      for (const [clientId, own] of since) pending.set(clientId, own);
      if (latestSeq() > 0) {
        refreshEvents();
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

  const getComposed = (): ComposedState<unknown> => {
    cachedComposed ??= replay(getEventsForReplay(), module, rules, {
      code,
      includeEphemeral: true,
    });
    return cachedComposed;
  };

  const getRules = (): unknown => {
    const composed = getComposed();
    return resolveEffectiveRules(rules, composed.platform.settings.rules);
  };

  const getTableMeta = () => buildTableMeta(getComposed());

  const emitLive = (body: TableEventInput): void => {
    if (role === "display" || readOnly) return;
    if (body.type === "LIVE_INPUT") {
      invalidateComposedCache();
      liveInput = { seq: latestSeq() + 1, at: now(), ...body } as TableEvent;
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
    sendPersistedEvent(body);
  };

  const canUndoLastResult = (): { ok: boolean; reason?: string } => {
    const { platform } = getComposed();
    const last = getLastResult(platform);
    if (!last) return { ok: false, reason: "No result to undo." };
    return canUndoResult(platform, last.id);
  };

  const record = (result: unknown, opts: { quick: boolean }): void => {
    for (const event of roundForRidingBets(getComposed().platform, id)) sendPersistedEvent(event);
    const envelope = buildResultEnvelope(getComposed(), result, {
      id: id(),
      now: now(),
      quick: opts.quick,
    });
    sendPersistedEvent({ type: "RESULT_RECORDED", result: envelope });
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
      const last = getLastResult(getComposed().platform);
      if (!last || !canUndoLastResult().ok) return;
      sendPersistedEvent({ type: "RESULT_UNDONE", resultId: last.id });
    },
    editResult: (result) => {
      sendPersistedEvent({ type: "RESULT_EDITED", result });
    },
    deleteResult: (resultId) => {
      sendPersistedEvent({ type: "RESULT_DELETED", resultId });
    },
    startNewSeries: (label, opts) => {
      sendPersistedEvent({
        type: "SERIES_STARTED",
        seriesId: id(),
        ...(label !== undefined ? { label } : {}),
        ...(opts?.auto ? { auto: true } : {}),
      });
    },
    endSession: () => {
      sendPersistedEvent({ type: "SESSION_ENDED" });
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
