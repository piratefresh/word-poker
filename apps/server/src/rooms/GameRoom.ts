import { randomInt, randomUUID } from "node:crypto";

import { Client, CloseCode, ErrorCode, Room, ServerError, definePlugins } from "colyseus";
import { UniqueSessionPlugin } from "colyseus/plugins/unique-session";
import {
  GAME_EVENTS,
  FRIEND_REQUEST_MESSAGES,
  GAME_MESSAGES,
  HOSTED_CLOSED_CODE,
  KNOCKOUT_OVER_CODE,
  KNOCKOUT_OVER_HOLD_MS,
  hostedSeatName,
  WAITING_PHASE,
  isGameMessagePayload,
  TABLE_STARTED_MESSAGE,
  WALLET_REFUSED_CODE,
  LOBBY_PLAYER_COLORS,
  SAT_OUT_REMOVED_CODE,
  MAX_SEATS,
  blindsFor,
  isBuyInPreset,
  isHostedId,
  validateRoomCreateOptions,
  type GameRejectionEvent,
  type GameRoomMetadata,
  type GameTableConfig,
  type RoomLastWord,
  type RoomPlayerSummary,
  type OfflineAction,
  type OnlineBettingAction,
  type OnlinePickPowerAction,
  type OnlineUsePowerUpAction,
  type PowerUsedEvent,
  type PrivatePowerDraw,
  type PrivatePowerSwap,
  type RoomPhase,
} from "@wordpoker/contracts";
import {
  BettingRejectionError,
  KNOCKOUT_STARTING_STACK,
  OfflineActionError,
  PowerRejectionError,
  WordRejectionError,
  OFFLINE_TURN_MS,
  RESULTS_HOLD_MS,
  SEATED,
  VIP_MATCH_MIN_HANDS,
  afterDeal,
  afterOwnAction,
  afterTurnTimeout,
  chooseSitOut,
  dealtInNext,
  handSeed,
  lineupOf,
  nextHandAt,
  removedBeforeDeal,
  loadDictionary,
  replayHand,
  vipFactsFromReplay,
  type Dictionary,
  type OfflineState,
} from "@wordpoker/game-rules";

import {
  AuthoritativeGame,
  type AuthoritativePlayer,
  type SettledHand,
} from "./AuthoritativeGame.js";
import {
  GameRoomProjection,
  privatePowerSwap,
  type ProjectionBinding,
} from "./GameRoomProjection.js";
import { GameRoomState } from "./schema/GameRoomState.js";
import { HostedSeats, type TablePlayer } from "./hosted-seats.js";
import { KnockoutTable } from "./knockout-table.js";
import { HistoryService } from "../history/history-service.js";
import { SettlementRecorder } from "../history/settlement-recorder.js";
import { onlineAccount, type OnlineAccount } from "../auth/online-account.js";
import { attachHostedRoom, displayName, finishHostedRoom, hostedPlan, notifyUsers, requestFriend, saveKnockoutResults } from "@wordpoker/db";
import { serverOrm } from "../database.js";
import { tableWalletFromEnv, type TableWallet } from "../wallet/table-wallet.js";
import { vipAwarderFromEnv, type VipAwarder } from "../vip/vip-awarder.js";

const DEFAULT_RECONNECT_SECONDS = 180;
/** The fewest seats a hand is dealt to: a table of one is a waiting room, not a game. */
const MIN_PLAYERS = 2;
const SEAT_GONE_MESSAGE = "That player has left the table.";
const WALLET_UNAVAILABLE_MESSAGE = "Your coins couldn't be reached. Try again.";

type TableConfig = GameTableConfig;

interface SeatBinding extends TablePlayer {
  /** Better Auth account identity; kept server-side and stable during reconnect holds. */
  readonly userId: string;
  readonly walletRef: string;
  client: Client;
  /** The Table Stack has gone back to the Wallet (§5); set once, so it never goes twice. */
  cashedOut: boolean;
  /** Hands this seat completed here (showdown, or folded after the river): VIP's session count. */
  completedHands: number;
}

/**
 * What a power command answered the first time, so a retry with the same `actionId` is answered
 * the same way instead of being judged again: a second charge, a second roll, or a refusal of a
 * use that already landed would all be wrong.
 */
type PowerOutcome =
  | { readonly kind: "picked" }
  | { readonly kind: "spotlit" }
  | { readonly kind: "swapped"; readonly swap: PrivatePowerSwap }
  | { readonly kind: "refused"; readonly event: GameRejectionEvent };

interface PowerLedgerEntry {
  readonly hand: number;
  readonly outcome: PowerOutcome;
}

interface RoomKnobs {
  hostedKey?: unknown;
  seed?: unknown;
  turnDuration?: unknown;
  reconnectSeconds?: unknown;
  tickMs?: unknown;
  powerUps?: unknown;
  /** The results hold before the next-hand countdown (STO-1110); a multi-browser smoke lengthens it. */
  resultsHoldMs?: unknown;
}

/** Colyseus lifecycle coordinator for one authoritative table. */
export class GameRoom extends Room<{ state: GameRoomState; metadata: GameRoomMetadata }> {
  state = new GameRoomState();

  /** One table per account: the plugin reads `auth.userId` from `onAuth` and rejects with 4400. */
  plugins = definePlugins({ unique: new UniqueSessionPlugin({ max: 1 }) });

  // `id` is the key Colyseus's session tracker indexes (the plugin reads it back from the same index).
  static override async onAuth(token: string): Promise<OnlineAccount & { readonly id: string; readonly token: string }> {
    const account = await onlineAccount(token);
    return { ...account, id: account.userId, token };
  }

  /** Where the Wallet comes from; a test swaps in a fake. */
  static walletFromEnv: (hostedTableId?: string) => Promise<TableWallet | null> = tableWalletFromEnv;
  /** Where VIP Points go; a test swaps in a fake. Null awards nothing (STO-1170). */
  static vipFromEnv: () => Promise<VipAwarder | null> = vipAwarderFromEnv;

  private dictionary!: Dictionary;
  /** Null when no Wallet is configured: free tables outside production, no seats in it. */
  private wallet: TableWallet | null = null;
  private table!: TableConfig;
  private engine?: AuthoritativeGame;
  private readonly bindings = new Map<string, SeatBinding>();
  private hosted?: HostedSeats;
  /** A hosted Knockout Sit & Go (formats §41); cash tables have none. */
  private knockout?: KnockoutTable;
  /** Cash-outs still being recorded, so shutdown waits on seats already removed too. */
  private readonly cashOuts = new Set<Promise<void>>();
  private vip: VipAwarder | null = null;
  /** VIP awards still being written, so shutdown waits on them like cash-outs. */
  private readonly vipAwards = new Set<Promise<void>>();
  /** Internal host identity; only its public display name reaches room metadata. */
  private hostPlayerId?: string;
  private hostName = "A player";
  private createdAt = 0;
  private lastWord?: RoomLastWord;
  private lastWordPlayerId?: string;
  /** Sessions with a befriend request in flight; overlapping ones are dropped. */
  private readonly befriending = new Set<string>();
  private readonly projection = new GameRoomProjection(this.state);
  private seed = 1;
  private turnDuration = OFFLINE_TURN_MS;
  private reconnectSeconds = DEFAULT_RECONNECT_SECONDS;
  private tickMs = 50;
  private resultsHoldMs = RESULTS_HOLD_MS;
  /** When the paid-out hand gives way to the next deal (STO-1110); zero when none is scheduled. */
  private nextHandAt = 0;
  /** §41: when a finished Knockout closes; zero until it is over and its last hand is put away. */
  private knockoutClosesAt = 0;
  /** The seed a fresh hand 1 is dealt from, stepped past every hand dealt so no deal repeats. */
  private nextSeed = 1;
  /** Power commands already answered, by `${playerId}:${actionId}`. Pruned as hands go by. */
  private readonly powerLedger = new Map<string, PowerLedgerEntry>();
  /** The history session for the engine's current hand sequence (STO-453). */
  private sessionId = randomUUID();
  /** STO-455: holds every settlement until it is durable, and gates the room's advancement. */
  private settlements!: SettlementRecorder;

  private get game() {
    return this.engine?.state ?? null;
  }

  private get authoritative(): AuthoritativeGame {
    if (this.engine === undefined) {
      throw new Error("the room has not initialized its game engine");
    }
    return this.engine;
  }

  private now(): number {
    return this.clock.currentTime;
  }

  messages = {
    [GAME_MESSAGES.befriend]: async (client: Client, payload: unknown) => {
      if (!isGameMessagePayload("befriend", payload) || !this.isAtTable(client)) return;
      if (this.game !== null) return;
      const sender = this.bindings.get(client.sessionId);
      const target = this.bindings.get(payload.playerId);
      if (!sender || sender === target || this.befriending.has(client.sessionId)) return;
      const reply = (message: string) =>
        client.send(GAME_EVENTS.befriendResult, { playerId: payload.playerId, message });
      if (!target?.present) return reply(SEAT_GONE_MESSAGE);
      this.befriending.add(client.sessionId);
      let message = "Friends aren't available right now. Try again.";
      try {
        // Persistent account changes require a current session, even on a surviving socket.
        const account = await onlineAccount(client.auth?.token);
        if (account.userId !== sender.userId) throw new Error("The seat's account no longer matches its session");
        const orm = await serverOrm();
        // A hand dealt or a seat gone during the awaits still answers, so the sheet clears its pending state.
        if (this.game !== null || !this.isAtTable(client)) {
          // keep the default "unavailable" message
        } else if (!target.present) message = SEAT_GONE_MESSAGE;
        else if (orm) {
          const result = await requestFriend(sender.userId, target.userId, { orm });
          message = FRIEND_REQUEST_MESSAGES[result];
          if (result === "requested") {
            void displayName(sender.userId, { orm }).then((name) =>
              notifyUsers([target.userId], "friendRequest", { title: "Friend request", body: `${name} sent you a friend request`, url: "wordpoker://friends?tab=requests" }, { orm })).catch(() => {});
          }
        }
      } catch {
        // A service outage must not interrupt the hand or expose account details.
      } finally {
        this.befriending.delete(client.sessionId);
      }
      reply(message);
    },
    [GAME_MESSAGES.betting]: (client: Client, payload: unknown) => {
      if (!this.isAtTable(client) || !this.isPayload(GAME_MESSAGES.betting, payload)) return;

      const action: OfflineAction = {
        ...payload,
        playerId: client.sessionId,
      } as OnlineBettingAction & { playerId: string };
      this.apply(client, action, "betting");
    },
    [GAME_MESSAGES.checkWord]: (client: Client, payload: unknown) => {
      if (!this.isAtTable(client) || !this.isPayload(GAME_MESSAGES.checkWord, payload)) return;

      this.apply(
        client,
        {
          type: "checkWord",
          playerId: client.sessionId,
          submission: payload.submission,
        },
        "checkWord",
      );
    },
    [GAME_MESSAGES.draftWord]: (client: Client, payload: unknown) => {
      if (!this.isAtTable(client) || !this.isPayload(GAME_MESSAGES.draftWord, payload)) return;

      this.apply(
        client,
        {
          type: "draftWord",
          playerId: client.sessionId,
          submission: payload.submission,
        },
        "draftWord",
      );
    },
    [GAME_MESSAGES.confirmWord]: (client: Client, payload: unknown) => {
      if (!this.isAtTable(client) || !this.isPayload(GAME_MESSAGES.confirmWord, payload)) return;

      this.apply(
        client,
        {
          type: "confirmWord",
          playerId: client.sessionId,
          submission: payload.submission,
        },
        "confirmWord",
      );
    },
    [GAME_MESSAGES.ready]: (client: Client, payload: unknown) => this.onReady(client, payload),
    [GAME_MESSAGES.sitOut]: (client: Client, payload: unknown) => {
      if (this.knockout) return; // §41: no Sit out next hand; every seat still in is dealt in.
      const binding = this.bindings.get(client.sessionId);
      if (binding === undefined || !this.isAtTable(client) || !this.isPayload(GAME_MESSAGES.sitOut, payload)) return;
      binding.presence = chooseSitOut(binding.presence, payload.sitOut);
      // Coming back between hands is saying ready: staying seated never takes a second tap.
      if (!payload.sitOut) binding.ready = true;
      this.project();
      this.startWhenReady();
    },
    [GAME_MESSAGES.resultsSeen]: (client: Client) => {
      const binding = this.bindings.get(client.sessionId);
      if (binding === undefined || !binding.present || !binding.connected || this.game?.phase !== "payout") return;
      binding.seenResults = true;
      this.project();
    },
    [GAME_MESSAGES.pickPower]: (client: Client, payload: unknown) => {
      if (!this.isAtTable(client) || !this.isPayload(GAME_MESSAGES.pickPower, payload)) return;
      this.powerCommand(client, "pickPower", payload);
    },
    [GAME_MESSAGES.usePowerUp]: (client: Client, payload: unknown) => {
      if (!this.isAtTable(client) || !this.isPayload(GAME_MESSAGES.usePowerUp, payload)) return;
      this.powerCommand(client, "usePowerUp", payload);
    },
  };

  /** The one message the waiting room answers: a seat saying it is (or is no longer) ready. */
  private onReady(client: Client, payload: unknown) {
    if (this.hosted && !this.hosted.started) return;
    const binding = this.bindings.get(client.sessionId);
    if (binding === undefined || !binding.present || !binding.connected) return;
    if (!this.isPayload(GAME_MESSAGES.ready, payload)) return;
    // The waiting room's question only: once hands are dealing, the table deals on its own.
    if (this.game !== null) return;

    binding.ready = payload.ready;
    this.project();
    this.startWhenReady();
  }

  async onCreate(rawOptions: unknown) {
    // A browser-driven smoke creates its table through the real lobby form, which cannot send a
    // seed; behind the deterministic gate the smoke runner supplies the knobs here instead, and
    // anything the create names still wins (STO-483). The power-up setting is the one table
    // option the env may supply, and it goes through the same validator as the create's own.
    const smoke = smokeRoomDefaults();
    const named = (rawOptions ?? {}) as RoomKnobs;
    const hosted = named.hostedKey === undefined ? null : await this.loadHosted(named.hostedKey);
    const validation = hosted ? {
      options: { name: hosted.plan.name, buyIn: hosted.plan.buyIn, maxSeats: MAX_SEATS, powerUps: { deal: hosted.plan.deal } },
    } : validateRoomCreateOptions(
      named.powerUps === undefined && smoke.powerUps !== undefined
        ? { ...named, powerUps: smoke.powerUps }
        : rawOptions,
    );
    if ("refusal" in validation) {
      throw new ServerError(ErrorCode.APPLICATION_ERROR, validation.refusal.message);
    }

    const { name, buyIn, maxSeats, powerUps } = validation.options;
    this.table = { name, buyIn, ...blindsFor(buyIn), maxSeats, powerUps };
    this.createdAt = this.now();
    this.maxClients = maxSeats;
    this.dictionary = await loadDictionary();

    const knobs = hosted ? smoke : { ...smoke, ...named };
    if (
      process.env.WORDPOKER_DETERMINISTIC_SEED === "1" &&
      typeof knobs.seed === "number" &&
      Number.isSafeInteger(knobs.seed)
    ) {
      this.seed = knobs.seed;
    } else {
      this.seed = randomSeed();
    }
    this.nextSeed = this.seed;
    if (
      typeof knobs.turnDuration === "number" &&
      Number.isFinite(knobs.turnDuration) &&
      knobs.turnDuration > 0
    ) {
      this.turnDuration = knobs.turnDuration;
    }
    if (
      typeof knobs.reconnectSeconds === "number" &&
      Number.isFinite(knobs.reconnectSeconds) &&
      knobs.reconnectSeconds > 0
    ) {
      this.reconnectSeconds = knobs.reconnectSeconds;
    }
    if (typeof knobs.tickMs === "number" && Number.isFinite(knobs.tickMs) && knobs.tickMs > 0) {
      this.tickMs = knobs.tickMs;
    }
    if (typeof knobs.resultsHoldMs === "number" && Number.isFinite(knobs.resultsHoldMs) && knobs.resultsHoldMs >= 0) {
      this.resultsHoldMs = knobs.resultsHoldMs;
    }

    this.wallet = await GameRoom.walletFromEnv(hosted?.plan.id);
    if (this.wallet === null) {
      if (hosted) throw new ServerError(WALLET_REFUSED_CODE, WALLET_UNAVAILABLE_MESSAGE);
      console.log(process.env.NODE_ENV === "production"
        ? "wallet: RevenueCat or WORDPOKER_DATABASE_URL is not set; every join at this table is refused"
        : "wallet: RevenueCat or WORDPOKER_DATABASE_URL is not set; seats at this table cost nothing");
    }

    this.vip = await GameRoom.vipFromEnv();

    const history = await HistoryService.fromEnv();
    if (history === null) {
      console.log("history: WORDPOKER_DATABASE_URL is not set; hands at this table are not recorded");
    }
    this.settlements = new SettlementRecorder({
      build: (settled) =>
        engine.handRecord(settled, {
          sessionId: this.sessionId,
          tableName: this.table.name,
          ...(this.knockout ? { format: "knockout" as const } : {}),
          userIdFor: (playerId) => this.bindings.get(playerId)?.userId ?? null,
        }),
      write: history,
      now: () => this.now(),
      log: (message, error) => console.error(message, error),
    });

    const engine = new AuthoritativeGame({
      seed: this.seed,
      dictionary: this.dictionary,
      blinds: { smallBlind: this.table.smallBlind, bigBlind: this.table.bigBlind },
      turnDurationMs: this.turnDuration,
      powerUps: this.table.powerUps,
      onSettled: (hand) => {
        this.settlements.observe(hand);
        this.knockoutSettled(hand);
        // STO-1110: results first, then the countdown, then the next deal on its own.
        this.nextHandAt = nextHandAt(hand.endedAtMs, this.resultsHoldMs);
        this.awardVip(engine, hand);
        const winner = hand.state.result?.standings[0];
        const binding = winner === undefined ? undefined : this.bindings.get(winner.playerId);
        if (winner?.word !== null && winner?.word !== undefined && binding !== undefined) {
          this.lastWord = { by: binding.publicName, word: winner.word, points: winner.score };
          this.lastWordPlayerId = binding.playerId;
        }
      },
    });
    this.engine = engine;
    if (hosted && isHostedId(named.hostedKey)) {
      // Only the hosted list may advertise this room. Direct joins still require a verified
      // reservation or an explicit buy-in with the correct table ID and private invitation.
      await this.setPrivate(true);
      if (!(await attachHostedRoom(hosted.orm, named.hostedKey, this.roomId))) {
        throw new ServerError(ErrorCode.APPLICATION_ERROR, "This table is no longer opening.");
      }
      this.hosted = hosted;
      if (hosted.plan.format === "knockout") this.knockout = new KnockoutTable(hosted.plan.buyIn, hosted.plan.split);
      this.autoDispose = false;
    }
    this.setTimestep(() => this.onTick(), this.tickMs);
    this.project();
    this.publishPhase();
  }

  private async loadHosted(key: unknown): Promise<HostedSeats> {
    if (process.env.HOSTED_TABLES_ENABLED === "1" && isHostedId(key)) {
      const orm = await serverOrm();
      const plan = orm && await hostedPlan(orm, key);
      if (orm && plan) return new HostedSeats(orm, plan, this.now());
    }
    throw new ServerError(ErrorCode.APPLICATION_ERROR, "This table is unavailable.");
  }

  async onJoin(client: Client, options: unknown, auth: OnlineAccount) {
    const hosted = this.hosted;
    if (hosted && (hosted.lost || hosted.closing || auth.anonymous)) {
      throw new ServerError(ErrorCode.APPLICATION_ERROR, "This seat is unavailable.");
    }
    const entry = hosted?.waiting.get(auth.userId);
    if (hosted && !entry && !hosted.canPurchase(options)) {
      throw new ServerError(ErrorCode.APPLICATION_ERROR, "Open the hosted table to take a seat.");
    }
    let seat: number;
    if (entry) {
      seat = entry.seat;
    } else {
      this.assertSeatOpen();
      await this.payBuyIn(auth.userId, client.sessionId);
      try {
        seat = this.assertSeatOpen();
      } catch (error) {
        // The table filled or dealt while the Wallet answered: the buy-in goes straight back.
        await this.wallet?.cashOut(auth.userId, this.table.buyIn, this.walletRef(client.sessionId));
        throw error;
      }
    }
    hosted?.waiting.delete(auth.userId);
    hosted?.removeCpu(seat);

    // Engine actions keep using the connection id; history uses the verified account id.
    const binding: SeatBinding = {
      playerId: client.sessionId,
      userId: auth.userId,
      walletRef: entry?.ref ?? this.walletRef(client.sessionId),
      seat,
      publicName: "A player",
      client,
      connected: true,
      present: true,
      tableStack: this.knockout ? KNOCKOUT_STARTING_STACK : this.table.buyIn,
      ready: !!hosted,
      seenResults: false,
      cashedOut: false,
      completedHands: 0,
      presence: SEATED,
    };
    this.bindings.set(client.sessionId, binding);
    if (this.hostPlayerId === undefined) {
      this.hostPlayerId = binding.playerId;
      this.hostName = binding.publicName;
    }
    this.project();
    this.sendPrivateStateLater(client);
    this.resolvePublicName(binding);
    if (hosted) this.startWhenReady();
  }

  /**
   * §3's Join rules the room enforces itself: between hands — the waiting room, or a paid-out
   * hand before the next deal (STO-1110) — with a seat free. A seat taken between hands is dealt
   * into the next one.
   */
  private assertSeatOpen(): number {
    if (this.hosted && (this.hosted.lost || this.hosted.closing || this.empty() ||
      (this.hosted.closesAt > 0 && this.now() >= this.hosted.closesAt))) {
      throw new ServerError(ErrorCode.APPLICATION_ERROR, "This table has closed.");
    }
    if (this.game !== null && this.game.phase !== "payout") {
      throw new ServerError(ErrorCode.APPLICATION_ERROR, TABLE_STARTED_MESSAGE);
    }
    const seat = this.hosted ? this.hosted.availableSeat([...this.bindings.values()]) :
      firstFreeSeat(this.bindings, this.maxClients);
    if (seat === null) {
      throw new ServerError(ErrorCode.APPLICATION_ERROR, "the table has no free seat");
    }
    return seat;
  }

  /** §4: no seat unless the buy-in has left the Wallet. */
  private async payBuyIn(userId: string, playerId: string): Promise<void> {
    if (this.wallet === null) {
      if (process.env.NODE_ENV === "production") {
        throw new ServerError(WALLET_REFUSED_CODE, WALLET_UNAVAILABLE_MESSAGE);
      }
      return;
    }
    let result;
    try {
      result = await this.wallet.buyIn(userId, this.table.buyIn, this.walletRef(playerId));
    } catch (error) {
      console.error("wallet: buy-in was not recorded", error);
      result = "unavailable";
    }
    if (result === "insufficient") {
      throw new ServerError(
        WALLET_REFUSED_CODE,
        `You need ${this.table.buyIn.toLocaleString("en-US")} coins to sit at this table.`,
      );
    }
    if (result !== "paid") throw new ServerError(WALLET_REFUSED_CODE, WALLET_UNAVAILABLE_MESSAGE);
  }

  /** One seat's buy-in and cash-out ref: a rejoin is a new session, so a new pair of rows. */
  private walletRef(playerId: string): string {
    return `${this.roomId}:${playerId}`;
  }

  /** §5: the seat is gone for good, so what is left of its Table Stack goes back to the Wallet. */
  private cashOut(binding: SeatBinding): Promise<void> {
    if (!binding.cashedOut && binding.completedHands >= VIP_MATCH_MIN_HANDS && this.vip !== null) {
      // Leaving after a full session finishes the match: the +40 (STO-1170), once per seat.
      const vip = this.vip;
      this.trackVip(vip.match(binding.userId, binding.walletRef).then(() => {}));
    }
    if (binding.cashedOut || this.wallet === null) return Promise.resolve();
    binding.cashedOut = true;
    // §41: a Knockout's chips are not Coins. Before the start the buy-in goes back; after it,
    // only a prize is paid (`finishKnockout`).
    if (this.knockout?.begun) return Promise.resolve();
    const amount = this.knockout ? this.table.buyIn : binding.tableStack;
    return this.trackCashOut(this.wallet.cashOut(binding.userId, amount, binding.walletRef));
  }

  private trackCashOut(cashOut: Promise<void>): Promise<void> {
    this.cashOuts.add(cashOut);
    void cashOut.finally(() => this.cashOuts.delete(cashOut));
    return cashOut;
  }

  onDrop(client: Client, _code: CloseCode) {
    if (this.hosted?.closing || this.hosted?.lost) return;
    const binding = this.bindings.get(client.sessionId);
    if (binding === undefined) return;

    binding.connected = false;
    this.project();
    // Keep the seat's current turn alive during the reconnect hold. If the dropped seat is still
    // to act when its deadline expires, the room's tick folds it; reconnecting before then
    // restores the same rack, draft, seat, and remaining clock.

    // §41: a Knockout seat is never removed for being away; it is held until the table closes.
    this.allowReconnection(client, this.knockout?.begun ? "manual" : this.reconnectSeconds).catch(() => {
      // Colyseus routes expiry to onLeave; room shutdown can reject this promise.
    });
  }

  onReconnect(client: Client) {
    const binding = this.bindings.get(client.sessionId);
    // The table removed this seat during its hold (STO-1110): there is nothing to come back to.
    if (binding === undefined) {
      client.leave(SAT_OUT_REMOVED_CODE);
      return;
    }

    binding.client = client;
    binding.connected = true;
    this.project();
    this.sendPrivateState(client);
    this.sendKnockout(client);
    this.startWhenReady();
  }

  onLeave(client: Client, code: CloseCode) {
    const binding = this.bindings.get(client.sessionId);
    if (binding === undefined) return;

    binding.connected = false;
    if (this.knockout?.begun && !this.hosted?.closing) {
      // §41: only a consented leave knocks a seat out. A hold that ended keeps seat and stack.
      if (code !== CloseCode.CONSENTED) {
        this.project();
        return;
      }
      binding.present = false;
      if (this.knockout.leave(binding.playerId, this.knockoutStacks())) this.finishKnockout();
      else this.broadcastKnockout();
    }
    binding.present = false;

    if (this.game === null) {
      this.bindings.delete(client.sessionId);
      void this.cashOut(binding);
      this.project();
      this.publishPhase();
      // The seat that left may have been the last one the rest were waiting on.
      this.startWhenReady();
      this.closeIfEmpty();
      return;
    }

    // §28/§29's removal: a seat that is really gone — a clean leave, or a reconnect hold that
    // has run out — is folded out of the hand in progress. That is not §15's clock: a seat that
    // has merely dropped keeps its place and runs its turn clock like a connected one, and the
    // deadline folds it if it is still to act when its clock runs out (§29, ADR 0006).
    this.authoritative.foldDepartedSeat(client.sessionId, this.now());
    // The fold may have settled the hand, and a closing room cashes out these stacks.
    this.syncStacks();
    this.project();
    this.closeIfEmpty();
  }

  /**
   * VIP Points for every seat of a settled hand (STO-1170). The hand is replayed off its own
   * record so the facts come from the engine, never a client; a failure is logged, never fatal.
   */
  private awardVip(engine: AuthoritativeGame, hand: SettledHand): void {
    // STO-1325: a one-human Knockout earns nothing. No completed hands also means no match award.
    if (this.vip === null || this.knockout?.earns === false) return;
    const vip = this.vip;
    const record = engine.handRecord(hand, {
      sessionId: this.sessionId,
      ...(this.knockout ? { format: "knockout" as const } : {}),
      userIdFor: (playerId) => this.bindings.get(playerId)?.userId ?? null,
    });
    const replay = replayHand(record, this.dictionary);
    if (!replay.ok) {
      console.error("vip: the settled hand did not replay", replay.refusal);
      return;
    }
    for (const seat of record.seats) {
      const binding = this.bindings.get(seat.playerId);
      if (binding === undefined) continue;
      // §41: Knockout chips are not Coins, so a Knockout hand earns no betting points.
      const probe = vipFactsFromReplay(replay, seat.playerId, { betting: !this.knockout, handInSession: 0 });
      if (probe === null) continue;
      if (probe.completed) binding.completedHands += 1;
      const facts = { ...probe, handInSession: binding.completedHands };
      this.trackVip(
        vip.hand(binding.userId, `${this.sessionId}:${record.handNo}`, facts).then((award) => {
          if (award.added > 0 || award.tierUp !== null) binding.client.send(GAME_EVENTS.vipAwarded, award);
        }),
      );
    }
  }

  private trackVip(work: Promise<void>): void {
    const tracked = work.catch((error: unknown) => console.error("vip: award failed", error));
    this.vipAwards.add(tracked);
    void tracked.finally(() => this.vipAwards.delete(tracked));
  }

  /** Nobody left at the table (reconnect holds included): close the room instead of idling. */
  private closeIfEmpty() {
    if (this.hosted?.closing) return;
    // Finish the current hand, including any all-in player who has since left the room.
    if (this.hosted && this.game && this.game.phase !== "payout") return;
    if (this.empty()) void this.drainAndDisconnect();
  }

  private empty(): boolean {
    return !this.hosted?.waiting.size && ![...this.bindings.values()].some((binding) => binding.present);
  }

  private refundMissingPlayers(): void {
    if (!this.hosted || !this.wallet) return;
    for (const entry of this.hosted.waiting.values()) {
      this.trackCashOut(this.wallet.cashOut(entry.userId, this.table.buyIn, entry.ref));
    }
    this.hosted.waiting.clear();
  }

  /**
   * STO-455's last hold: a room with nobody in it still does not go away until its settlements
   * are durable. Seats may rejoin while the drain runs, so emptiness is asked again after it.
   */
  private async drainAndDisconnect(): Promise<void> {
    await this.settlements.idle();
    await this.hosted?.idle();
    if (this.empty()) await this.disconnect();
  }

  /** Any close — the table's own, a drain, a server shutdown — is the table closing, not its seats leaving (§41). */
  override disconnect(closeCode?: number): Promise<unknown> {
    if (this.hosted) this.hosted.closing = true;
    return super.disconnect(closeCode);
  }

  /**
   * Shutdown bounds the DB drain; the next process recovers journaled records. Every seat still
   * held is cashed out; a cash-out still pending is retried by `GET /api/wallet`.
   */
  override onDispose(): Promise<void> {
    const giveUp = new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 5_000);
      timer.unref?.();
    });
    this.syncStacks();
    if (this.hosted?.lost) return this.settlements.idle();
    if (this.hosted && this.game && this.game.phase !== "payout") {
      for (const seat of this.game.seats) {
        const binding = this.bindings.get(seat.id);
        if (binding) binding.tableStack += seat.committedHand;
      }
    }
    this.refundMissingPlayers();
    for (const binding of this.bindings.values()) void this.cashOut(binding);
    const hosted = this.hosted;
    const close = hosted && Promise.all([hosted.idle(), ...this.cashOuts])
      .then(() => finishHostedRoom(hosted.orm, this.roomId, hosted.started))
      .catch((error) => console.error("hosted: failed to close table", error));
    return Promise.race([
      Promise.all([close, this.settlements?.idle() ?? Promise.resolve(), ...this.cashOuts, ...this.vipAwards]).then(() => {}),
      giveUp,
    ]);
  }

  /**
   * The waiting room deals once every seat that will be dealt in has said ready, and there are at
   * least two of them. A dropped seat holds the first deal: it is still at the table, and it has
   * not seen it. A seat sitting out, or with no chips, is not asked (STO-1110).
   */
  private startWhenReady() {
    if (this.game !== null) return;
    // A hand whose record is still undurable is not done with: the deal waits (STO-455).
    if (this.settlements.pending) return;
    if (this.hosted) {
      if (this.hosted.waiting.size) return;
      const humans = [...this.bindings.values()].filter((binding) => binding.present);
      const active = humans.filter((binding) => binding.tableStack > 0 && !binding.presence.sitOutNext);
      if (!active.length || !active.every((binding) => binding.ready && binding.connected)) return;
      this.hosted.start(humans, this.now());
      if (this.knockout && this.hosted.started && !this.knockout.begun) this.knockout.begin(this.orderedBindings());
    }
    const present = this.presentBindings();
    const players = present.filter((binding) => binding.tableStack > 0 && !binding.presence.sitOutNext);
    if (players.length < MIN_PLAYERS) return;
    if (!players.every((binding) => binding.ready && binding.connected)) return;
    this.dealHand(present);
  }

  /**
   * Continuous play (STO-1110): the paid-out hand has shown its results and its countdown, so the
   * next hand deals with every seat still seated — no tap. Seats that are really gone leave first,
   * and so does a seat that has sat out too many hands in a row. Fewer than two seats left to deal
   * in sends the table back to the waiting room, where the rest stay ready.
   */
  private autoDeal(): void {
    const game = this.game;
    if (game === null || game.phase !== "payout") return;
    // The paid-out hand is not finished with the table until its record is durable (STO-455).
    if (this.settlements.pending || this.hosted?.pending) return;
    this.syncStacks();
    for (const cpu of this.hosted?.cpus.values() ?? []) {
      if (cpu.tableStack <= 0) this.hosted?.removeCpu(cpu.seat);
    }
    if (this.knockout) {
      this.knockoutDeal();
      return;
    }
    for (const [playerId, binding] of this.bindings) {
      if (!binding.present) {
        this.bindings.delete(playerId);
        void this.cashOut(binding);
      } else if (removedBeforeDeal(binding.presence, binding.tableStack)) {
        this.removeSatOut(binding);
      }
    }
    const present = this.presentBindings();
    const dealtIn = dealtInNext(present.map((binding) => ({
      playerId: binding.playerId,
      stack: binding.tableStack,
      sitOut: binding.presence.sitOutNext,
    })));
    if (dealtIn.length < MIN_PLAYERS || (this.hosted && !dealtIn.some((id) => this.bindings.get(id)?.connected))) {
      this.waitForPlayers();
      this.closeIfEmpty();
      return;
    }
    this.dealHand(present);
  }

  /** §41: a hand paid out. Seats at zero are knocked out, and the last knockout ends the game. */
  private knockoutSettled(hand: SettledHand): void {
    if (!this.knockout) return;
    const start = Object.fromEntries(hand.dealt.seats.map((seat) => [seat.id, seat.stack + seat.committedHand]));
    const end = Object.fromEntries(hand.state.seats.map((seat) => [seat.id, seat.stack]));
    if (this.knockout.settled(start, end)) this.finishKnockout();
    else this.broadcastKnockout();
  }

  private knockoutStacks(): Record<string, number> {
    return Object.fromEntries(this.orderedBindings().map((player) => [player.playerId, this.chipsHeld(player)]));
  }

  /**
   * §41's next deal: the seats still in, unless the game is over or no human still in is
   * connected (then it ends here, by stack). An ended game deals no next hand: the table stays
   * up for `KNOCKOUT_OVER_HOLD_MS` so every seat sees the final standing, then closes.
   */
  private knockoutDeal(): void {
    const knockout = this.knockout!;
    if (!knockout.over && !knockout.stillIn().some((id) => this.bindings.get(id)?.connected)) {
      knockout.end(this.knockoutStacks());
      this.finishKnockout();
    }
    if (!knockout.over) {
      this.dealHand(this.presentBindings());
      return;
    }
    const now = this.now();
    this.knockoutClosesAt ||= now + KNOCKOUT_OVER_HOLD_MS;
    if (now < this.knockoutClosesAt || this.hosted!.closing) return;
    this.hosted!.closing = true;
    void this.disconnect(KNOCKOUT_OVER_CODE);
  }

  /**
   * Pays the fixed prizes as cash-outs under each human's buy-in ref, those who left included.
   * The lineup is saved with amount = prize first: recovery then pays a prize, never a buy-in on
   * top of it, and `finishHostedRoom` skips every ref that already has its cash-out.
   */
  private finishKnockout(): void {
    const prizes = this.knockout?.prizes;
    if (!prizes) return;
    this.saveHosted();
    for (const binding of this.bindings.values()) {
      const prize = prizes[binding.playerId] ?? 0;
      if (prize > 0 && this.wallet) this.trackCashOut(this.wallet.cashOut(binding.userId, prize, binding.walletRef));
    }
    // Each human's place and prize goes into their history, those who left included (STO-1320/1324).
    const places = this.knockout!.places;
    const results = [...this.bindings.values()].map((binding) =>
      ({ userId: binding.userId, place: places[binding.playerId]!, prize: prizes[binding.playerId] ?? 0 }));
    this.trackCashOut(saveKnockoutResults(this.sessionId, results, { orm: this.hosted!.orm })
      .catch((error) => console.error("knockout: result write failed", error)));
    this.broadcastKnockout();
  }

  private knockoutStanding() {
    return this.knockout?.begun
      ? this.knockout.standing((id, seat) => this.bindings.get(id)?.publicName ?? hostedSeatName(id, seat))
      : null;
  }

  private broadcastKnockout(): void {
    const standing = this.knockoutStanding();
    if (standing) this.broadcast(GAME_EVENTS.knockout, standing);
  }

  private sendKnockout(client: Client): void {
    const standing = this.knockoutStanding();
    if (standing) client.send(GAME_EVENTS.knockout, standing);
  }

  /** §28 for a seat the table took away: it sat out too many hands in a row (STO-1110). */
  private removeSatOut(binding: SeatBinding): void {
    binding.present = false;
    binding.connected = false;
    this.bindings.delete(binding.playerId);
    void this.cashOut(binding);
    binding.client.leave(SAT_OUT_REMOVED_CODE);
  }

  /** Back to the waiting room mid-session: the seats still here stay ready for the next deal. */
  private waitForPlayers() {
    this.authoritative.clear();
    this.nextHandAt = 0;
    this.powerLedger.clear();
    for (const binding of this.presentBindings()) {
      binding.ready = true;
      binding.seenResults = false;
    }
    this.project();
    this.sendPrivateStates();
  }

  /**
   * Deals the next hand to `present`. The same lineup as the hand that just paid out plays on
   * (`deal`: the button steps, the seed steps); a changed one — a seat joined or left — starts a
   * fresh history session from the next seed, the button moving on from where it was.
   */
  private dealHand(seated: readonly TablePlayer[]) {
    const now = this.now();
    // §41: a knocked-out seat watches; it is never dealt in again.
    const present = this.knockout ? seated.filter((binding) => this.knockout!.isIn(binding.playerId)) : seated;
    const stakes = this.knockout?.deal();
    if (stakes) this.table = { ...this.table, ...stakes };
    const sitOut = present.filter((binding) => binding.presence.sitOutNext).map((binding) => binding.playerId);
    const lineup = present.map((binding) => binding.playerId);
    const previous = this.game;
    if (previous?.phase === "payout" && sameIds(lineupOf(previous), lineup)) {
      this.authoritative.dealNext(now, sitOut, stakes);
    } else {
      this.sessionId = randomUUID();
      const players: AuthoritativePlayer[] = present.map((binding) => ({
        playerId: binding.playerId,
        stack: binding.tableStack,
      }));
      this.authoritative.start(players, now, this.nextButton(previous, present), this.nextSeed, sitOut, stakes);
    }
    const dealt = this.game;
    if (dealt !== null) this.nextSeed = handSeed(dealt) + 1;
    this.nextHandAt = 0;
    const satOut = new Set(dealt?.seats.filter((seat) => seat.sittingOut).map((seat) => seat.id) ?? []);
    for (const cpu of this.hosted?.cpus.values() ?? []) cpu.seenResults = true;
    for (const binding of this.bindings.values()) {
      binding.ready = false;
      binding.seenResults = false;
      binding.presence = afterDeal(binding.presence, satOut.has(binding.playerId));
    }
    this.syncStacks();
    this.project();
    this.publishPhase();
    this.sendPrivateStatesLater();
    this.prunePowerLedger();
    this.clock.setTimeout(() => this.sendPowerDraws(), 0);
    this.broadcastKnockout();
  }

  /** The new lineup's index of the first seat clockwise of the last hand's button (§5). */
  private nextButton(previous: OfflineState | null, present: readonly TablePlayer[]): number {
    const holder = previous?.seats[previous.dealerSeat]?.id;
    const from = holder === undefined ? undefined : this.bindings.get(holder)?.seat ??
      this.hosted?.cpus.get(holder)?.seat ?? previous?.dealerSeat;
    if (from === undefined) return 0;
    const next = present.findIndex((binding) => binding.seat > from);
    return next < 0 ? 0 : next;
  }

  private apply(
    client: Client,
    action: OfflineAction,
    message: "betting" | "checkWord" | "draftWord" | "confirmWord",
  ) {
    if (this.game === null) {
      if (message === "checkWord") return;
      this.sendRejection(client, rejectionFor(message, "hand-over"));
      return;
    }

    try {
      this.authoritative.dispatch(action, this.now());
      const binding = this.bindings.get(client.sessionId);
      if (message === "betting" && binding !== undefined) binding.presence = afterOwnAction(binding.presence);
      this.syncStacks();
      this.project();
      this.sendPrivateStates();
    } catch (error) {
      if (error instanceof BettingRejectionError) {
        if (error.reason === "turn-timeout") {
          this.handleTurnTimeout();
          return;
        }
        this.sendRejection(client, { action: "betting", reason: error.reason });
      } else if (error instanceof WordRejectionError) {
        if (message === "checkWord") return;
        if (message === "betting") {
          this.sendRejection(client, rejectionFor(message, "hand-over"));
        } else {
          this.sendRejection(client, { action: message, reason: error.reason });
        }
      } else if (error instanceof OfflineActionError) {
        if (message === "checkWord") return;
        this.sendRejection(client, rejectionFor(message, "hand-over"));
      } else {
        throw error;
      }
    }
  }

  /** The room's one clock: every deadline is checked here, on the timestep, so nothing is armed
   * against Colyseus's timer service and a test paces the room by choosing `tickMs`. */
  private onTick(): void {
    try {
      // Never write synced state here unconditionally: every write is a patch, and a patch every
      // tick re-renders every client's felt 20×/s. `state.now` moves with `project()` instead.
      const now = this.now();
      // STO-455: a failed history write is retried here, off the interactive action path, while
      // the holds below keep the room from advancing past the undurable settlement.
      this.settlements.tick();
      if (this.hosted?.lost) {
        void this.disconnect();
        return;
      }
      if (this.hosted && now >= this.hosted.heartbeatAt) this.saveHosted();
      const game = this.game;
      if (game === null) {
        if (this.hosted?.closesAt && now >= this.hosted.closesAt && !this.hosted.closing) {
          this.hosted.closing = true;
          void this.disconnect(HOSTED_CLOSED_CODE);
          return;
        }
        if (this.hosted?.waiting.size && now >= this.hosted.arrivalDeadline) {
          this.refundMissingPlayers();
          this.startWhenReady();
          this.closeIfEmpty();
        }
        return;
      }
      const move = this.hosted?.nextMove(game, now);
      if (move) {
        this.authoritative.dispatch(move, now, "bot");
        if (move.type === "usePowerUp" && game.phase !== "payout") {
          const cpu = this.hosted?.cpus.get(move.playerId);
          if (cpu) {
            const used: PowerUsedEvent = {
              handId: game.hand, seat: cpu.seat, powerUpId: move.powerUpId, street: game.phase,
            };
            this.broadcast(GAME_EVENTS.powerUsed, used);
          }
        }
        this.syncStacks();
        this.project();
        this.sendPrivateStates();
        return;
      }
      // §44: nobody is on the clock while the Power Draw is open; its own clock is the deadline.
      const draw = game.powers?.draw;
      if (draw?.status === "open") {
        if (now >= draw.endsAtMs) this.handlePowerDrawTimeout();
        return;
      }

      if (game.betting !== null && game.toActIndex !== null) {
        const actor = game.seats[game.toActIndex]!.id;
        if (this.knockout && this.bindings.get(actor)?.connected === false) {
          // §41: an away seat folds as soon as action reaches it, without waiting on its clock.
          this.authoritative.foldDepartedSeat(actor, now);
          this.syncStacks();
          this.project();
          this.sendPrivateStates();
        } else if (now >= game.endsAtMs) this.handleTurnTimeout();
        return;
      }

      if (game.wordWindow?.status === "open") {
        if (now >= game.endsAtMs) this.handleWordTimeout();
        return;
      }

      // STO-1110: the next hand deals on its own when the countdown runs out — or sooner, once
      // every seat at the table has put the results away.
      if (
        game.phase === "payout" &&
        ((this.nextHandAt > 0 && now >= this.nextHandAt) ||
          this.presentBindings().every((binding) => binding.seenResults))
      ) {
        this.autoDeal();
      }
    } catch (error) {
      console.error("room tick failed", error);
    }
  }

  private handleTurnTimeout() {
    const game = this.game;
    if (game === null || game.betting === null || game.toActIndex === null) return;
    if (this.now() < game.endsAtMs) return;

    try {
      const actor = game.seats[game.toActIndex];
      if (actor === undefined) return;
      const binding = this.bindingFor(actor.id);

      // §15/ADR 0006: an expired turn folds, idle or dropped — a dropped seat runs this same
      // clock and is folded here, not when action reached it. §29's hold keeps its seat; the
      // only seat folded before its clock is one that is really gone, which onLeave folds.
      this.authoritative.timeoutTurn(this.now());
      // STO-1110: the second expired turn in a row sits the seat out of the next hand.
      if (binding !== undefined && !this.knockout) binding.presence = afterTurnTimeout(binding.presence);
      this.syncStacks();
      this.project();
      this.sendPrivateStates();

      // A connected seat is told its turn expired. A dropped one has no client left to tell,
      // and must not receive an event after it disconnected (ADR 0003).
      if (binding?.connected === true) {
        this.sendRejection(binding.client, { action: "betting", reason: "turn-timeout" });
      }
    } catch (error) {
      console.error("turn timeout failed", error);
    }
  }

  private handleWordTimeout(): void {
    if (this.game?.wordWindow?.status !== "open") return;
    try {
      this.authoritative.timeoutWords(this.now());
      this.syncStacks();
      this.project();
      this.sendPrivateStates();
    } catch (error) {
      console.error("word timeout failed", error);
    }
  }

  /**
   * §44's Power Draw, as each drawing seat is told it: its own offers and the room's deadline,
   * to it alone. A seat that is not connected learns its draw from its private state on return.
   */
  private sendPowerDraws() {
    const game = this.game;
    const draw = game?.powers?.draw;
    if (game == null || draw?.status !== "open") return;

    for (const slot of draw.slots) {
      const binding = this.bindingFor(slot.playerId);
      if (binding?.connected !== true) continue;
      const event: PrivatePowerDraw = {
        handId: game.hand,
        offers: [...slot.offers],
        now: this.now(),
        deadline: draw.endsAtMs,
      };
      binding.client.send(GAME_EVENTS.powerDraw, event);
    }
  }

  /** A retry is only ever for this hand or the one just before it; older answers are dropped. */
  private prunePowerLedger() {
    const hand = this.game?.hand ?? 0;
    for (const [key, entry] of this.powerLedger) {
      if (entry.hand < hand - 1) this.powerLedger.delete(key);
    }
  }

  /**
   * A power command (§44): answered from the ledger when its `actionId` has been seen, else run
   * through the engine and recorded. The engine is the judge; the room only names the hand.
   */
  private powerCommand(
    client: Client,
    message: "pickPower" | "usePowerUp",
    payload: OnlinePickPowerAction | OnlineUsePowerUpAction,
  ) {
    const key = `${client.sessionId}:${payload.actionId}`;
    const earlier = this.powerLedger.get(key);
    if (earlier !== undefined) {
      this.answerPower(client, earlier.outcome);
      return;
    }

    const hand = this.game?.hand ?? 0;
    const outcome = this.runPower(client, message, payload);
    this.powerLedger.set(key, { hand, outcome });
    // A pick that landed has already sent every seat its private state; nothing more to say.
    if (outcome.kind !== "picked" && outcome.kind !== "spotlit") this.answerPower(client, outcome);
  }

  private runPower(
    client: Client,
    message: "pickPower" | "usePowerUp",
    payload: OnlinePickPowerAction | OnlineUsePowerUpAction,
  ): PowerOutcome {
    const refuse = (reason: PowerRejectionError["reason"]): PowerOutcome => ({
      kind: "refused",
      event: { action: message, reason, actionId: payload.actionId },
    });
    const game = this.game;
    // A command meant for another hand never lands on this one (§44: a power lasts one hand).
    if (game === null || payload.handId !== game.hand) {
      return refuse(message === "pickPower" ? "draw-closed" : "outside-window");
    }

    const playerId = client.sessionId;
    const street = game.phase;
    const action: OfflineAction =
      message === "pickPower"
        ? { type: "pickPower", playerId, powerUpId: payload.powerUpId }
        : {
            type: "usePowerUp",
            playerId,
            powerUpId: payload.powerUpId,
            tileId: (payload as OnlineUsePowerUpAction).tileId,
          };

    try {
      this.authoritative.dispatch(action, this.now());
    } catch (error) {
      if (error instanceof PowerRejectionError) return refuse(error.reason);
      if (error instanceof OfflineActionError) return refuse("outside-window");
      throw error;
    }

    this.project();
    this.sendPrivateStates();
    if (message === "pickPower") return { kind: "picked" };

    const after = this.game;
    const binding = this.bindingFor(playerId);
    const spotlight = after?.powers?.held[playerId]?.spotlight;
    if (spotlight !== undefined && after !== null && binding !== undefined && street !== "payout") {
      // Spotlight is public in full: the table lit a community tile, and every seat is told which.
      const lit: PowerUsedEvent = {
        handId: after.hand,
        seat: binding.seat,
        powerUpId: payload.powerUpId,
        street,
        tileId: spotlight.tileId,
        letter: spotlight.letter,
      };
      this.broadcast(GAME_EVENTS.powerUsed, lit);
      return { kind: "spotlit" };
    }
    const swap = after === null ? null : privatePowerSwap(after, playerId);
    if (swap === null || binding === undefined || street === "payout") {
      throw new Error("a power use landed without a swap to report");
    }
    // The public side (§44): who used which power, on which street — never what it gave.
    const used: PowerUsedEvent = { handId: swap.handId, seat: binding.seat, powerUpId: swap.powerUpId, street };
    this.broadcast(GAME_EVENTS.powerUsed, used);
    return { kind: "swapped", swap };
  }

  /** The sender's own answer: its swap, its refusal, or — for a pick — its fresh private state. */
  private answerPower(client: Client, outcome: PowerOutcome) {
    if (outcome.kind === "swapped") client.send(GAME_EVENTS.powerSwap, outcome.swap);
    else if (outcome.kind === "refused") this.sendRejection(client, outcome.event);
    else this.sendPrivateState(client);
  }

  private handlePowerDrawTimeout(): void {
    if (this.game?.powers?.draw.status !== "open") return;
    try {
      this.authoritative.timeoutPowerDraw(this.now());
      this.project();
      this.sendPrivateStates();
    } catch (error) {
      console.error("power draw timeout failed", error);
    }
  }

  private syncStacks() {
    const game = this.game;
    if (game === null) return;

    for (const seat of game.seats) {
      const binding = this.bindingFor(seat.id) ?? this.hosted?.cpus.get(seat.id);
      if (binding !== undefined) binding.tableStack = seat.stack;
    }
  }

  private project() {
    this.hosted?.updateClosingTime(this.game === null, this.presentBindings(), this.now());
    this.projection.project({
      table: this.table,
      game: this.game,
      bindings: this.projectionBindings(),
      now: this.now(),
      nextHandAt: this.game?.phase === "payout" ? this.nextHandAt : 0,
      hosted: !!this.hosted,
      closesAt: this.hosted?.closesAt ?? 0,
    });
    this.saveHosted();
    this.publishPhase();
  }

  private saveHosted(): void {
    if (!this.hosted) return;
    const game = this.game;
    const players = this.orderedBindings().map((player) => {
      const person = this.bindings.get(player.playerId);
      // §41: Knockout chips are not Coins. Each entrant's buy-in is held until the prizes are fixed.
      const knockout = person ? this.knockout?.prizes?.[person.playerId] ?? this.table.buyIn : 0;
      return {
        userId: person?.userId ?? null, ref: person?.walletRef ?? player.playerId, seat: player.seat,
        amount: this.knockout ? knockout : this.chipsHeld(player),
      };
    });
    const joinable = !this.knockout && this.hosted.started && !this.empty() && this.bindings.size < MAX_SEATS &&
      (game === null || game.phase === "payout");
    this.hosted.save(this.roomId, players, joinable, this.now());
  }

  /** A process loss voids an unfinished hand. Do not drop posted blinds or committed bets. */
  private chipsHeld(player: TablePlayer): number {
    const game = this.game;
    const seat = game?.seats.find((item) => item.id === player.playerId);
    return seat ? seat.stack + (game?.phase === "payout" ? 0 : seat.committedHand) : player.tableStack;
  }

  private sendPrivateStates() {
    for (const binding of this.bindings.values()) {
      if (binding.present && binding.connected) this.sendPrivateState(binding.client);
    }
  }

  private sendPrivateStateLater(client: Client) {
    this.clock.setTimeout(() => {
      const binding = this.bindings.get(client.sessionId);
      if (binding?.connected === true) this.sendPrivateState(binding.client);
    }, 0);
  }

  private sendPrivateStatesLater() {
    this.clock.setTimeout(() => this.sendPrivateStates(), 0);
  }

  private sendPrivateState(client: Client) {
    const binding = this.bindings.get(client.sessionId);
    if (binding === undefined) return;

    client.send(
      GAME_EVENTS.privateState,
      this.projection.privateState({
        game: this.game,
        binding: { ...binding, sitOutNext: binding.presence.sitOutNext },
        now: this.now(),
      }),
    );
  }

  private sendRejection(client: Client, event: GameRejectionEvent) {
    client.send(GAME_EVENTS.rejected, event);
  }

  private publishPhase() {
    if (this.table === undefined || this.hosted || !isBuyInPreset(this.table.buyIn)) return;
    const status: RoomPhase = this.game?.phase ?? WAITING_PHASE;
    const metadata: GameRoomMetadata = {
      ...this.table,
      buyIn: this.table.buyIn,
      status,
      createdAt: this.createdAt,
      players: this.publicPlayers(),
      ...(this.hostPlayerId === undefined ? {} : { hostName: this.hostName }),
      ...(this.lastWord === undefined ? {} : { lastWord: this.lastWord }),
    };
    this.setMatchmaking({ metadata }).catch(() => {
      // A listing failure must not mutate the hand or reject an action.
    });
  }

  /** Resolve the public name after the synchronous seat allocation, so a database outage never blocks a join. */
  private resolvePublicName(binding: SeatBinding) {
    void (async () => {
      try {
        const orm = await serverOrm();
        if (orm === null) return;
        const name = (await displayName(binding.userId, { orm })).trim() || "A player";
        const stillSeated = this.bindings.get(binding.playerId) === binding;
        if (stillSeated) binding.publicName = name;
        const isHost = this.hostPlayerId === binding.playerId;
        if (isHost) this.hostName = name;
        const lastWord = this.lastWordPlayerId === binding.playerId ? this.lastWord : undefined;
        if (lastWord !== undefined) this.lastWord = { ...lastWord, by: name };
        if (stillSeated || isHost || lastWord !== undefined) this.publishPhase();
      } catch {
        // Public names enrich the lobby; they never gate an authenticated seat.
      }
    })();
  }

  /** Lobby-safe player markers; session ids, account ids and private tile state stay server-side. */
  private publicPlayers(): RoomPlayerSummary[] {
    return this.presentBindings().map((binding) => ({
      id: `seat-${binding.seat + 1}`,
      initial: Array.from(binding.publicName.trim())[0] ?? "?",
      color: LOBBY_PLAYER_COLORS[binding.seat % LOBBY_PLAYER_COLORS.length],
    }));
  }

  private isAtTable(client: Client): boolean {
    const binding = this.bindings.get(client.sessionId);
    return binding !== undefined && binding.present && binding.connected;
  }

  private isPayload<Name extends keyof typeof GAME_MESSAGES>(name: Name, value: unknown) {
    return isGameMessagePayload(GAME_MESSAGES[name], value);
  }

  private bindingFor(playerId: string) {
    return this.bindings.get(playerId);
  }

  private projectionBindings(): ProjectionBinding[] {
    return this.orderedBindings().map((binding) => ({
      playerId: binding.playerId,
      seat: binding.seat,
      connected: binding.connected,
      tableStack: binding.tableStack,
      ready: binding.ready,
      seenResults: binding.seenResults,
      sitOutNext: binding.presence.sitOutNext,
      present: binding.present,
    }));
  }

  private presentBindings(): TablePlayer[] {
    return this.orderedBindings().filter((binding) => binding.present);
  }

  private orderedBindings(): TablePlayer[] {
    return [...this.bindings.values(), ...this.hosted?.cpus.values() ?? []].sort((a, b) => a.seat - b.seat);
  }
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

function firstFreeSeat(bindings: ReadonlyMap<string, SeatBinding>, maxSeats: number): number | null {
  const occupied = new Set(
    [...bindings.values()]
      .filter((binding) => binding.present)
      .map((binding) => binding.seat),
  );
  for (let seat = 0; seat < maxSeats; seat += 1) {
    if (!occupied.has(seat)) return seat;
  }
  return null;
}

/**
 * The smoke runner's room knobs, as JSON in `WORDPOKER_SMOKE_ROOM`. Read only behind the
 * deterministic gate: without it a room never takes knobs from the environment.
 */
function smokeRoomDefaults(): RoomKnobs {
  const raw = process.env.WORDPOKER_SMOKE_ROOM;
  if (process.env.WORDPOKER_DETERMINISTIC_SEED !== "1" || !raw) return {};
  const parsed: unknown = JSON.parse(raw);
  return parsed !== null && typeof parsed === "object" ? (parsed as RoomKnobs) : {};
}

/** A seed nobody can read off the wire: the room id is public, so it must never derive the deal. */
function randomSeed(): number {
  return randomInt(0, 0x1_0000_0000);
}

function rejectionFor(
  message: "betting" | "draftWord" | "confirmWord",
  reason: "hand-over",
): GameRejectionEvent {
  if (message === "betting") return { action: "betting", reason };
  return { action: message, reason: "timer-expired" };
}
