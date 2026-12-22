/**
 * use-online-game.ts — the online adapter: the live room in, `GameScreenState` out.
 *
 * The offline counterpart of this file (`use-offline-game.ts`) turns a local engine into the
 * shape the felt renders; this one does the same job over the Colyseus room, so the felt, the
 * seats, the chips, the pots and the one word builder never learn whether they are online or
 * offline (AGENTS.md — never a second builder). It reads two streams from the room: the public
 * broadcast schema every seat shares, and the `privateState` message that carries this seat's
 * own rack and draft, and decodes both into a `HeroPerspective` — the Hero View
 * (`@/features/table/hero-view`), shared with the offline adapter, maps that into the felt's
 * `GameScreenState` and the builder's `WordDraft`.
 *
 * Authority is the server's, never this file's: the room owns every mutation and the state it
 * broadcasts is the truth. The action row is armed from the engine's own `bettingBounds`, run
 * over the seats the broadcast carries, so a control is only offered for a move the server would
 * accept — and a move it still refuses comes back as a `rejected` event that reconciles against
 * the next broadcast. Optimistic prediction (previewing the hero's move before the server answers)
 * is STO-405; this adapter is server-wins throughout.
 *
 * The word is the client's own draft the whole hand, exactly as offline: `heroDraft` lives here
 * across every street and is judged against `game-rules` for the live preview, dispatched to the
 * room with `draftWord` once §19's window opens, and locked in with `confirmWord`. Until the seat
 * confirms, the server has not been told the word.
 *
 * At a Wild table (§44) the hero's powers come off the same private message — the draw, the held
 * power and the swap, so a reconnect restores them with the rack — and the public `powerUsed`
 * broadcast feeds the felt's "power used" card and the nameplate's tag, in the `PowerView` the
 * offline adapter fills too. A pick or a use carries an `actionId` minted once per gesture; the
 * gesture is kept until the room answers it, and a reconnect resends it under the same id, which
 * the room answers with its first result rather than acting twice.
 */

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";

import type {
  GameRejectionEvent,
  VipAward,
  LetterMultiplier,
  LetterTile,
  OnlineBettingAction,
  PlayerId,
  PowerUpId,
  PowerUsedEvent,
  PrivatePowerSwap,
  RiverReviewWord,
  PrivateWordCheckState,
  RoomPhase,
  RoundPhase,
  ShowdownDecider,
  Tile,
  TilePlay,
  WordCheckResult,
  WordRejectionReason,
  WordSubmission,
  KnockoutStanding,
} from "@wordpoker/contracts";
import {
  GAME_EVENTS,
  hostedSeatName,
  isHostedCpu,
  GAME_MESSAGES,
  ROUND_PHASES,
  SHOWDOWN_DECIDERS,
  WAITING_PHASE,
  isGameRejectionEvent,
  isPowerUpId,
  isVipAward,
  isWordSubmission,
  WORD_CHECKS_PER_HAND,
} from "@wordpoker/contracts";
import { resolveSubmission, type Dictionary } from "@wordpoker/game-rules";

import type { GameScreenState } from "@/components/screens/game/game-types";
import { buildSettledSnapshot } from "@/components/screens/results/results-snapshot";
import type { ResultsSnapshot } from "@/components/screens/results/results-types";
import type { WordDraft } from "@/components/word-builder";
import { colors, palette } from "@/constants/theme";
import { initialsFromName } from "@/lib/player-initials";
import {
  feltControls,
  heroView,
  isUnbuildable,
  type HeroPerspective,
  type OptimisticPill,
} from "@/features/table/hero-view";
import type { PowerView } from "@/features/table/power-view";
import { isKnockoutStanding, withKnockoutPlaces } from "@/features/online/hosted/hosted-view";

/** The felt draws 4–6 seats; a smaller table still shows as a four-seat felt with empty places. */
const MIN_FELT_SEATS = 4;
const MAX_FELT_SEATS = 6;

/**
 * The minimal surface of a Colyseus `Room` this adapter drives: its own seat id, its synced
 * state, its subscription seams and `send`. Typing to this rather than the SDK's `Room` keeps
 * the adapter testable with a plain fake and free of a Colyseus import.
 */
export interface GameRoomLike {
  readonly sessionId: string;
  readonly state: unknown;
  onStateChange: ((cb: (state: unknown) => void) => unknown) & {
    remove: (cb: (state: unknown) => void) => void;
  };
  onMessage: (name: string, cb: (payload: unknown) => void) => () => void;
  send: (type: string, payload?: unknown) => void;
  /** The SDK's reconnect signal: a power gesture the drop left unanswered goes again. */
  onReconnect?: ((cb: () => void) => unknown) & { remove: (cb: () => void) => void };
}

export interface OnlineGame {
  /** The mapped state the felt renders, or null while the table is still waiting to deal. */
  game: GameScreenState | null;
  /**
   * The settled hand as the results screen renders it, or null off the payout (STO-430). The
   * room holds its payout until every remaining player chooses Play another.
   */
  results: ResultsSnapshot | null;
  /** Players who chose Play another, out of the seats still at the table. */
  replay: { requested: number; total: number } | null;
  /** §19's window as the builder reads it, or null outside it. In the builder's own vocabulary. */
  words: WordDraft | null;
  /** The hero's private quota and latest explicit dictionary result. */
  wordCheck: PrivateWordCheckState;
  /** The table's phase, including the waiting room the felt has no hand for. */
  phase: RoomPhase;
  /**
   * The table before a deal, including a hero who has left results: how many seats have said
   * ready, and whether the hero is one of them. `game` still draws the felt while it waits.
   */
  waiting: { ready: number; seated: number; heroReady: boolean; hosted?: { closesAt: number | null } } | null;
  /** Says (or takes back) that the hero is ready for the deal. */
  setReady: (ready: boolean) => void;
  /**
   * Continuous play (STO-1110): when the room deals the next hand on its own, on this device's
   * clock, or null while no deal is scheduled.
   */
  nextHandAt: number | null;
  /** The hero sits the next hand out — its own toggle, or the room's after two expired turns. */
  sitOutNext: boolean;
  /** The hero is sitting this hand out: chips at the table, no tiles, no turn. */
  sittingOut: boolean;
  /** The hero's Table Stack is empty: it cannot cover the next hand, and is offered coins instead. */
  outOfChips: boolean;
  /** "Sit out next hand": `false` deals the hero back in. */
  setSitOut: (sitOut: boolean) => void;
  /** Surrenders the hand (§22). */
  fold: () => void;
  /** Passes when nothing is owed. */
  check: () => void;
  /** Opens the round with `amount` committed this round. */
  bet: (amount: number) => void;
  /** Matches the current bet. */
  call: () => void;
  /** Raises to `amount` — a round total, not an increment (§22). */
  raiseTo: (amount: number) => void;
  /** Commits the hero's exact remaining Table Stack (§22). */
  allIn: () => void;
  /** The row's check/call button: the confirm inside §19's window, else the check or call it is armed for. */
  primary: () => void;
  /** The felt's bet/raise slider: `bet` while nothing is out, `raiseTo` otherwise. */
  wager: (amount: number) => void;
  /** Replaces the hero's draft with the one the seat has built. */
  setDraft: (plays: readonly TilePlay[]) => void;
  /** Confirms the hero's draft as its word (§19). */
  confirmWord: () => void;
  /** Sends the current draft to the server for one private dictionary check. */
  checkWord: () => void;
  /** The hero's side of §44's power-ups; `null` at a Classic table and before the first deal. */
  powers: PowerView | null;
  /** A Knockout table's latest standing (§41), or null at a cash table and before the first one. */
  knockout: KnockoutStanding | null;
  /** The hero's seat number, or null before it sits down. */
  heroSeat: number | null;
  /** Keeps one of the powers the Power Draw offered the hero. */
  pickPower: (powerUpId: PowerUpId) => void;
  /** Uses the hero's held power on one of its private tiles. */
  usePower: (powerUpId: PowerUpId, tileId: string) => void;
  /** The felt has shown a "power used" card and it has cleared. */
  endPowerUsed: (event: PowerUsedEvent) => void;
}

/** The hero's powers as the private message carries them, the draw's deadline on this device. */
interface PowerPrivate {
  handId: number;
  draw: { offers: readonly PowerUpId[]; picked: PowerUpId | null; endsAtMs: number } | null;
  held: { id: PowerUpId; used: boolean; usable: boolean } | null;
  swap: PrivatePowerSwap | null;
  review: readonly RiverReviewWord[] | null;
}

/** A power gesture the room has not answered yet: what to resend, under the same id, on reconnect. */
type PowerCommand =
  | { kind: "pick"; payload: { actionId: string; handId: number; powerUpId: PowerUpId } }
  | {
      kind: "use";
      payload: { actionId: string; handId: number; powerUpId: PowerUpId; tileId: string };
    };

/** A fresh id per gesture — unique enough for one seat's handful of commands in one room. */
function mintActionId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** One public seat, decoded off the broadcast schema into plain values. */
interface SeatView {
  seat: number;
  playerId: PlayerId;
  connected: boolean;
  tableStack: number;
  committedRound: number;
  committedHand: number;
  allIn: boolean;
  folded: boolean;
  sittingOut: boolean;
  actedThisRound: boolean;
  ready: boolean;
  seenResults: boolean;
  sitOutNext: boolean;
  present: boolean;
}

interface WordSlotView {
  playerId: PlayerId;
  status: "drafting" | "confirmed" | "timed-out";
}

interface ResultStandingView {
  playerId: PlayerId;
  seat: number;
  score: number;
  place: number;
  word: string;
  reason: WordRejectionReason | null;
  /** What §21's ladder decided this seat's place by. */
  decidedBy: ShowdownDecider;
  /** The reveal, as the room priced it with `playedWord`: tiles in word order and §7's parts. */
  tiles: readonly Tile[];
  base: number;
  mult: number;
  rack: number;
}

/** The paid-out hand the broadcast carries: the ladder, the winner, and what the pots held. */
interface ResultView {
  winner: PlayerId;
  standings: readonly ResultStandingView[];
  /** Every chip the paid pots held (§25). */
  pot: number;
  /** §25's layers, main pot first, and what the hand did to every Table Stack. */
  pots: readonly { amount: number; eligible: readonly PlayerId[]; winners: readonly PlayerId[] }[];
  stackDeltas: readonly { playerId: PlayerId; start: number; end: number }[];
}

/** The broadcast schema, decoded into a plain snapshot so a React render sees a fresh value. */
interface RoomView {
  phase: RoomPhase;
  hosted?: { closesAt: number | null };
  handCount: number;
  maxSeats: number;
  /** The table's own blinds (§5, ADR 0004), off the config the room broadcasts. */
  blinds: { smallBlind: number; bigBlind: number };
  /** Engine seat index of the dealer / the seat to act, mapped to a playerId below. */
  dealerSeat: number | null;
  toActSeat: number | null;
  seats: readonly SeatView[];
  community: readonly Tile[];
  betting: { currentBet: number; minRaise: number; bigBlind: number } | null;
  pots: readonly { amount: number; eligible: readonly string[] }[];
  word: { status: "open" | "settled"; slots: readonly WordSlotView[]; endsAtMs?: number; deadline?: number } | null;
  result: ResultView | null;
  /** §40: the table deals powers (Wild). */
  wild: boolean;
  /** When the room deals the next hand, on this device's clock; null when none is scheduled. */
  nextHandAt: number | null;
}

/** The hero's private rack and word state, decoded off the targeted `privateState` message. */
interface PrivateView {
  /** The hand the rack was dealt for: the broadcast's `handCount` it belongs beside. */
  hand: number;
  rack: readonly Tile[];
  isYourTurn: boolean;
  wordCheck: PrivateWordCheckState;
  word: {
    status: "none" | "drafting" | "confirmed" | "timed-out";
    confirmed: readonly TilePlay[] | null;
  };
  /** §44's side of the hand; `null` at a Classic table or when the seat drew nothing. */
  power: PowerPrivate | null;
}

/** The hero's own move, held until the authoritative broadcast reconciles it away (server wins). */
type Pending =
  | { kind: "betting"; pill: OptimisticPill; viewId: string; wagerAmount?: number }
  | { kind: "confirm"; viewId: string; plays: readonly TilePlay[] };

/** One turn, one identity: the HUD re-anchors its countdown when this changes. */
function idOf(view: RoomView): string {
  return `online-${view.handCount}-${view.phase}-${view.toActSeat ?? view.word?.status ?? "done"}`;
}

/**
 * Drives one online hand off the live room. Subscribes to the broadcast state and the seat's
 * private state, holds the hero's draft locally, and dispatches every seat action to the room.
 */
export function useOnlineGame({
  room,
  dictionary,
  displayName,
  onReject,
  onVipAward,
}: {
  room: GameRoomLike;
  dictionary: Dictionary;
  /** The signed-in player's name, used for their avatar initials. */
  displayName?: string | null;
  /** A refused action, for a screen that wants to surface the server's "no" (STO-406). */
  onReject?: (event: GameRejectionEvent) => void;
  /** VIP Points the room awarded this seat after a settled hand (STO-1170). */
  onVipAward?: (award: VipAward) => void;
}): OnlineGame {
  const heroId = room.sessionId;
  const handleVipAward = useEffectEvent((award: VipAward) => onVipAward?.(award));
  const [view, setView] = useState<RoomView | null>(() => decodeRoom(room.state));
  const [received, setPriv] = useState<PrivateView | null>(null);
  // The draw's deadline as this device reads it, fixed the first time each draw is seen: the
  // reveal keys its motion on it, so a draw re-sent as other seats pick must not move it.
  const drawClock = useRef(new Map<string, number>());
  // §44's public side: every seat's use the room has announced, and the ones the felt has shown.
  const [powerEvents, setPowerEvents] = useState<readonly PowerUsedEvent[]>([]);
  const [shownPowerEvents, setShownPowerEvents] = useState<readonly string[]>([]);
  const [inFlight, setInFlight] = useState<PowerCommand | null>(null);
  const [knockout, setKnockout] = useState<KnockoutStanding | null>(null);
  const inFlightRef = useRef(inFlight);
  useEffect(() => {
    inFlightRef.current = inFlight;
  }, [inFlight]);
  // The private message outruns the patch: the room sends the next hand's rack the instant it
  // deals, and the board that hand deals a patch later. Beside the last hand's board the new rack
  // can repeat a tile the reshuffled bag just handed back, so a rack counts only beside the board
  // of the hand it was dealt for — until then the seat holds nothing.
  const priv = received !== null && received.hand === view?.handCount ? received : null;
  const [draftPlays, setHeroDraft] = useState<readonly TilePlay[]>([]);
  // A power can swap a played tile out of the rack (magnet, wild): the draft keeps only
  // tiles the seat still holds, or every later edit is refused as "not in your tiles".
  const available = useMemo(() => availableFor(priv, view), [priv, view]);
  const heroDraft = useMemo(() => {
    const kept = draftPlays.filter((play) => available.some((tile) => tile.id === play.tileId));
    return kept.length === draftPlays.length ? draftPlays : kept;
  }, [available, draftPlays]);
  const lastDraftWindowHand = useRef<number | null>(null);
  const [refusal, setRefusal] = useState<WordRejectionReason | null>(null);
  // The hero's own move, shown the instant it is tapped and kept only until the server's own
  // broadcast catches up — the server always wins on reconcile (AGENTS.md). A move never sticks:
  // it is tagged with the table id it was made against and dropped the moment that id moves, and a
  // rejection drops it too, so the row can never sit disabled behind an action the server refused.
  const [pending, setPending] = useState<Pending | null>(null);
  // The hand a confirm went out on; a refusal clears it for another try, and a new hand outdates it.
  const confirmSent = useRef<number | null>(null);
  const pendingRef = useRef(pending);
  useEffect(() => {
    pendingRef.current = pending;
  }, [pending]);
  const onRejectRef = useRef(onReject);
  useEffect(() => {
    onRejectRef.current = onReject;
  }, [onReject]);

  const viewId = view === null ? null : idOf(view);
  const viewIdRef = useRef(viewId);
  useEffect(() => {
    viewIdRef.current = viewId;
  }, [viewId]);

  // Reconcile: the authoritative broadcast has moved past the optimistic move, so the prediction
  // is spent. A betting move clears when the table id it was made against changes; a confirmed
  // word clears when the server's own confirmation lands or the window closes. Cleared in render,
  // so the felt never shows a frame of both the prediction and the truth it reconciles to.
  if (pending !== null) {
    const spent =
      pending.kind === "betting"
        ? pending.viewId !== viewId
        : priv?.word.status === "confirmed" || view?.word?.status !== "open";
    if (spent) setPending(null);
  }

  // The hand this device is on: a fresh deal clears the draft the last hand left behind, so the
  // strip does not open the new hand holding the old word. Reset as the hand changes, in render —
  // the same way the felt re-seeds its raise amount when the bounds move — rather than in an
  // effect a frame later, so the new hand never renders once holding the old word.
  const handCount = view?.handCount ?? 0;
  const [draftHand, setDraftHand] = useState(handCount);
  if (draftHand !== handCount) {
    setDraftHand(handCount);
    setHeroDraft([]);
    setRefusal(null);
  }

  // A power gesture is spent once the room's private state shows it landed — the pick kept, the
  // power used — or once the hand it was made for is gone. A refusal ends it too (above).
  if (inFlight !== null) {
    const power = priv?.power;
    const answered =
      inFlight.payload.handId !== handCount ||
      (inFlight.kind === "pick"
        ? power?.held != null || power?.draw?.picked != null
        : power?.held?.used === true);
    if (answered) setInFlight(null);
  }

  useEffect(() => {
    const handleState = (state: unknown) => setView((previous) => decodeRoom(state, previous));
    const handlePrivate = (payload: unknown) =>
      setPriv(decodePrivate(payload, Date.now(), drawClock.current));
    const handleRejected = (payload: unknown) => {
      if (!isGameRejectionEvent(payload)) return;
      // A power refusal answers a power gesture, not the seat's move or word: it ends that
      // gesture, and the power reads as the room's private state says again.
      if (payload.action === "pickPower" || payload.action === "usePowerUp") {
        const actionId = payload.actionId;
        setInFlight((current) => (current?.payload.actionId === actionId ? null : current));
        onRejectRef.current?.(payload);
        return;
      }
      // The server refused the move: drop the prediction so the row comes back for another try,
      // and — for a word — say why while the seat still has time to fix it.
      setPending(null);
      if (payload.action === "confirmWord") confirmSent.current = null;
      if (payload.action === "draftWord" || payload.action === "confirmWord") setRefusal(payload.reason);
      onRejectRef.current?.(payload);
    };

    // The room already holds the synced state by the time the felt mounts; read it once, then
    // follow every patch. `onStateChange` only fires on the next patch, so the first read is
    // what fills the table before anything changes.
    handleState(room.state);
    room.onStateChange(handleState);
    const offPrivate = room.onMessage(GAME_EVENTS.privateState, handlePrivate);
    const offRejected = room.onMessage(GAME_EVENTS.rejected, handleRejected);
    const offVip = room.onMessage(GAME_EVENTS.vipAwarded, (payload: unknown) => {
      if (isVipAward(payload)) handleVipAward(payload);
    });
    const offKnockout = room.onMessage(GAME_EVENTS.knockout, (payload: unknown) => {
      if (isKnockoutStanding(payload)) setKnockout(payload);
    });
    const offPowerUsed = room.onMessage(GAME_EVENTS.powerUsed, (payload: unknown) => {
      const event = decodePowerUsed(payload);
      if (event === null) return;
      setPowerEvents((live) =>
        live.some((seen) => powerEventKey(seen) === powerEventKey(event)) ? live : [...live, event],
      );
    });
    // The line came back with a gesture still unanswered: send it again under the same id. The
    // room answers a repeat with its first result, so a gesture that did land is not acted twice.
    const resend = () => {
      // A word confirmation the drop left unacknowledged goes again while the pending lock still
      // stands: it clears the moment the server shows the word confirmed or the window closed.
      const confirming = pendingRef.current;
      if (confirming?.kind === "confirm") {
        room.send(GAME_MESSAGES.confirmWord, { submission: { plays: [...confirming.plays] } });
      }
      const command = inFlightRef.current;
      if (command === null) return;
      room.send(command.kind === "pick" ? GAME_MESSAGES.pickPower : GAME_MESSAGES.usePowerUp, command.payload);
    };
    room.onReconnect?.(resend);

    return () => {
      room.onStateChange.remove(handleState);
      offPrivate();
      offRejected();
      offPowerUsed();
      offVip();
      offKnockout();
      room.onReconnect?.remove(resend);
    };
  }, [room]);

  // A draft can be built while the seats are betting, before the server opens §19's window.
  // Send that existing draft once when the window opens; edits made after that are sent by setDraft.
  const wordWindowHand = view?.word?.status === "open" ? view.handCount : null;
  useEffect(() => {
    if (wordWindowHand === null) {
      lastDraftWindowHand.current = null;
      return;
    }

    if (lastDraftWindowHand.current === wordWindowHand) return;
    lastDraftWindowHand.current = wordWindowHand;
    if (heroDraft.length === 0) return;

    room.send(GAME_MESSAGES.draftWord, { submission: { plays: [...heroDraft] } });
  }, [heroDraft, room, wordWindowHand]);

  // One dispatch path for every betting move: send it, then predict it — the row goes dark and the
  // seat wears the move's pill at once, against the table id it was made on, so a tap reads as done
  // before the round trip. The engine's bounds already disabled anything the server would refuse.
  const dispatchBetting = useCallback(
    (action: OnlineBettingAction, pill: OptimisticPill) => {
      room.send(GAME_MESSAGES.betting, action);
      if (viewIdRef.current !== null) {
        setPending({
          kind: "betting",
          pill,
          viewId: viewIdRef.current,
          ...(action.type === "bet" || action.type === "raise" ? { wagerAmount: action.amount } : {}),
        });
      }
    },
    [room],
  );

  const bet = useCallback(
    (amount: number) => dispatchBetting({ type: "bet", amount }, "bet"),
    [dispatchBetting],
  );
  const raiseTo = useCallback(
    (amount: number) => dispatchBetting({ type: "raise", amount }, "raise"),
    [dispatchBetting],
  );
  const fold = useCallback(() => dispatchBetting({ type: "fold" }, "fold"), [dispatchBetting]);
  const check = useCallback(() => dispatchBetting({ type: "check" }, "check"), [dispatchBetting]);
  const call = useCallback(() => dispatchBetting({ type: "call" }, "call"), [dispatchBetting]);
  const allIn = useCallback(() => dispatchBetting({ type: "allIn" }, "all-in"), [dispatchBetting]);

  /**
   * Replaces the hero's draft with the one the seat has built and judges it for the live preview,
   * exactly as offline. A draft the tiles cannot build (§10) is refused and the previous one
   * kept; anything the tiles can build becomes the draft, and once §19's window is open it is
   * dispatched to the room so the server's own draft record follows the seat's edits (STO-397).
   */
  const setDraft = useCallback(
    (next: readonly TilePlay[]) => {
      const resolution = resolveSubmission({ available, submission: { plays: [...next] } });
      if (!resolution.ok && isUnbuildable(resolution.reason)) {
        setRefusal(resolution.reason);
        return;
      }

      setHeroDraft(next);
      setRefusal(null);
      if (view?.word?.status === "open") {
        room.send(GAME_MESSAGES.draftWord, { submission: { plays: [...next] } });
      }
    },
    [available, room, view],
  );

  const confirmWord = useCallback(() => {
    // A ref, not `pending`: a second tap before the re-render would send the confirm twice, and
    // the server answers the second with a "hand-over" refusal the seat would see.
    if (heroDraft.length === 0 || view?.word?.status !== "open" || confirmSent.current === handCount) return;
    room.send(GAME_MESSAGES.confirmWord, { submission: { plays: [...heroDraft] } });
    confirmSent.current = handCount;
    // Lock the builder the instant the word is confirmed, so the check cannot fire twice while the
    // server's own confirmation is on the wire; it clears when that confirmation lands.
    if (viewIdRef.current !== null) {
      setPending({ kind: "confirm", viewId: viewIdRef.current, plays: [...heroDraft] });
    }
  }, [handCount, heroDraft, room, view]);

  const checkWord = useCallback(() => {
    if (
      view === null ||
      view.phase === WAITING_PHASE ||
      view.phase === "payout" ||
      priv === null ||
      heroDraft.length < 2 ||
      heroDraft.length > 7 ||
      priv.wordCheck.checksRemaining <= 0
    ) {
      return;
    }
    room.send(GAME_MESSAGES.checkWord, { submission: { plays: [...heroDraft] } });
  }, [heroDraft, priv, room, view]);

  const pendingPill = pending?.kind === "betting" ? pending.pill : null;
  const pendingWagerAmount = pending?.kind === "betting" ? pending.wagerAmount : undefined;
  const pendingConfirm = pending?.kind === "confirm";

  /** One gesture, one id: sent now, and kept until the room answers it. */
  const sendPower = useCallback(
    (command: PowerCommand) => {
      setInFlight(command);
      room.send(command.kind === "pick" ? GAME_MESSAGES.pickPower : GAME_MESSAGES.usePowerUp, command.payload);
    },
    [room],
  );
  const pickPower = useCallback(
    (powerUpId: PowerUpId) => {
      if (priv?.power?.draw == null || inFlight !== null) return;
      sendPower({ kind: "pick", payload: { actionId: mintActionId(), handId: priv.power.handId, powerUpId } });
    },
    [inFlight, priv, sendPower],
  );
  const usePower = useCallback(
    (powerUpId: PowerUpId, tileId: string) => {
      if (priv?.power?.held?.usable !== true || inFlight !== null) return;
      sendPower({
        kind: "use",
        payload: { actionId: mintActionId(), handId: priv.power.handId, powerUpId, tileId },
      });
    },
    [inFlight, priv, sendPower],
  );
  const endPowerUsed = useCallback((event: PowerUsedEvent) => {
    const key = powerEventKey(event);
    setShownPowerEvents((shown) => (shown.includes(key) ? shown : [...shown, key]));
  }, []);

  // This hand's public uses, oldest first. Earlier hands' are history the felt no longer shows.
  const handPowerEvents = useMemo(
    () => powerEvents.filter((event) => event.handId === handCount),
    [handCount, powerEvents],
  );

  const perspective = useMemo(
    () =>
      view === null
        ? null
        : perspectiveOf(view, priv, heroId, dictionary, handPowerEvents, displayName),
    [dictionary, displayName, handPowerEvents, heroId, priv, view],
  );

  const powers = useMemo<PowerView | null>(() => {
    if (view === null || !view.wild || view.phase === WAITING_PHASE) return null;
    const power = priv?.power ?? null;
    const heroSeat = view.seats.find((seat) => seat.playerId === heroId)?.seat ?? null;
    // The hero's own gesture shows at once: the pick lands on its card, a use spends the chip, and
    // the room's private state takes over as soon as it answers (server wins on reconcile).
    const picking = inFlight?.kind === "pick" ? inFlight.payload.powerUpId : null;
    const using = inFlight?.kind === "use";
    return {
      draw:
        power?.draw == null ? null : { ...power.draw, picked: power.draw.picked ?? picking },
      held:
        power?.held == null
          ? null
          : { ...power.held, usable: power.held.usable && !using },
      swap: power?.swap ?? null,
      review: power?.review ?? null,
      used: handPowerEvents
        .filter((event) => !shownPowerEvents.includes(powerEventKey(event)))
        .map((event) => ({
          ...event,
          name: event.seat === heroSeat ? "You" :
            hostedSeatName(view.seats.find((seat) => seat.seat === event.seat)?.playerId ?? "", event.seat),
          mine: event.seat === heroSeat,
        })),
    };
  }, [handPowerEvents, heroId, inFlight, priv, shownPowerEvents, view]);
  const hero = useMemo(
    () =>
      perspective === null
        ? null
        : heroView(perspective, { draft: heroDraft, refusal, pendingPill, pendingWagerAmount, pendingConfirm }),
    [heroDraft, pendingConfirm, pendingPill, pendingWagerAmount, perspective, refusal],
  );
  const game = useMemo(() => {
    const base = hero?.game ?? null;
    return base === null || knockout === null || view === null
      ? base : {
        ...base,
        players: withKnockoutPlaces(base.players, knockout, view.seats),
        blinds: { ...base.blinds, nextLevelAtHand: knockout.over ? undefined : knockout.nextLevelAtHand },
      };
  }, [hero, knockout, view]);

  // The paid-out hand as the results screen draws it, off the room's own reveal. Live only while
  // the table sits on its payout: the next deal clears the broadcast's result, and with it this.
  const results = useMemo<ResultsSnapshot | null>(() => {
    if (view?.phase !== "payout" || view.result === null || game === null) return null;
    return buildSettledSnapshot(
      {
        hand: view.handCount,
        // The room's seed derives every hand it deals next, so it never leaves the server.
        seed: null,
        pot: view.result.pot,
        pots: view.result.pots,
        stackDeltas: view.result.stackDeltas,
        seats: engineOrder(view.seats).map((seat) => ({
          playerId: seat.playerId,
          committed: seat.committedHand,
          allIn: seat.allIn,
        })),
        winner: view.result.winner,
        foldedPlayerIds: view.seats.filter((seat) => seat.folded).map((seat) => seat.playerId),
        bustedPlayerIds: view.seats.filter((seat) => seat.sittingOut && seat.tableStack <= 0).map((seat) => seat.playerId),
        satOutPlayerIds: view.seats.filter((seat) => seat.sittingOut && seat.tableStack > 0).map((seat) => seat.playerId),
        table: {
          players: view.seats.filter((seat) => !seat.sittingOut).length,
          folded: view.seats.filter((seat) => seat.folded).length,
        },
        standings: view.result.standings.map((standing) => ({
          playerId: standing.playerId,
          seat: standing.seat,
          place: standing.place,
          score: standing.score,
          word: standing.word === "" ? null : standing.word,
          reason: standing.reason,
          decidedBy: standing.decidedBy,
          played:
            standing.tiles.length === 0
              ? null
              : {
                  tiles: standing.tiles,
                  base: standing.base,
                  mult: standing.mult,
                  rack: standing.rack,
                  total: standing.score,
                },
        })),
      },
      game.players,
    );
  }, [game, view]);

  // The row's two shared controls, bound at the tap to whatever move the row is armed for.
  const betting = game?.betting ?? null;
  const primary = useCallback(
    () => feltControls(betting, { confirm: confirmWord, check, call, bet, raiseTo }).primary(),
    [bet, betting, call, check, confirmWord, raiseTo],
  );
  const wager = useCallback(
    (amount: number) => feltControls(betting, { confirm: confirmWord, check, call, bet, raiseTo }).wager(amount),
    [bet, betting, call, check, confirmWord, raiseTo],
  );

  const setReady = useCallback(
    (ready: boolean) => room.send(GAME_MESSAGES.ready, { ready }),
    [room],
  );
  const setSitOut = useCallback(
    (sitOut: boolean) => room.send(GAME_MESSAGES.sitOut, { sitOut }),
    [room],
  );
  const heroSeatView = view?.seats.find((seat) => seat.playerId === heroId);
  const waiting = useMemo(() => {
    if (view === null) return null;
    const heroLeftResults = view.phase === "payout" && view.seats.some((seat) => seat.playerId === heroId && seat.seenResults);
    if (view.phase !== WAITING_PHASE && !heroLeftResults) return null;
    return {
      ready: view.seats.filter((seat) => seat.ready).length,
      seated: view.seats.filter((seat) => seat.present).length,
      heroReady: view.seats.some((seat) => seat.playerId === heroId && seat.ready),
      ...(view.hosted && { hosted: view.hosted }),
    };
  }, [heroId, view]);

  return {
    game,
    results,
    replay: view?.phase === "payout" ? {
      requested: view.seats.filter((seat) => seat.present && seat.seenResults).length,
      total: view.seats.filter((seat) => seat.present).length,
    } : null,
    // No hand, no word: the waiting felt draws the table with nothing to build.
    words: waiting === null ? (hero?.words ?? null) : null,
    wordCheck:
      hero?.wordCheck ?? priv?.wordCheck ?? { checksRemaining: 0, result: null },
    phase: view?.phase ?? WAITING_PHASE,
    waiting,
    setReady,
    nextHandAt: view?.nextHandAt ?? null,
    sitOutNext: heroSeatView?.sitOutNext === true,
    sittingOut: view?.phase !== WAITING_PHASE && heroSeatView?.sittingOut === true,
    outOfChips: heroSeatView !== undefined && heroSeatView.tableStack <= 0 && view?.phase !== "payout",
    setSitOut,
    fold,
    check,
    bet,
    call,
    raiseTo,
    allIn,
    primary,
    wager,
    setDraft,
    confirmWord,
    checkWord,
    powers,
    knockout,
    heroSeat: heroSeatView?.seat ?? null,
    pickPower,
    usePower,
    endPowerUsed,
  };
}

/** One public use per seat per hand: a seat holds one power, and uses it at most once. */
function powerEventKey(event: PowerUsedEvent): string {
  return `${event.handId}:${event.seat}`;
}

/** The seats in the engine's own order — sorted by seat number, as the room dealt them. */
function engineOrder(seats: readonly SeatView[]): readonly SeatView[] {
  return [...seats].sort((a, b) => a.seat - b.seat);
}

/** The tiles the hero may build from: its private rack and the revealed community (§10). */
function availableFor(priv: PrivateView | null, view: RoomView | null): readonly Tile[] {
  return [...(priv?.rack ?? []), ...(view?.community ?? [])];
}

/**
 * The room as the Hero View reads it: seats stay in engine order, with display positions rotated
 * to put the hero at the bottom, and the hero's turn and word slot off its private message.
 *
 * The waiting room draws too: the seats that have sat down, around an empty felt, each wearing
 * READY once it has said so. It is read as a table on preflop with no turn, no board and no rack
 * — the screen's `waiting` mode is what names it and swaps the betting row out.
 */
function perspectiveOf(
  view: RoomView,
  priv: PrivateView | null,
  heroId: PlayerId,
  dictionary: Dictionary,
  powerEvents: readonly PowerUsedEvent[] = [],
  displayName?: string | null,
): HeroPerspective | null {
  const waiting = view.phase === WAITING_PHASE ||
    (view.phase === "payout" && view.seats.some((seat) => seat.playerId === heroId && seat.seenResults));
  const phase = waiting ? "preflop" : roundPhaseOf(view.phase);
  if (phase === null) return null;

  const heroSeat = view.seats.find((seat) => seat.playerId === heroId)?.seat ?? 0;
  const heroInitials = initialsFromName(displayName ?? "") || "YOU";
  const seats = engineOrder(view.seats).map((seat) => {
    const isHero = seat.playerId === heroId;
    return {
      id: seat.playerId,
      stack: seat.tableStack,
      committedRound: waiting ? 0 : seat.committedRound,
      committedHand: waiting ? 0 : seat.committedHand,
      folded: !waiting && seat.folded,
      allIn: !waiting && seat.allIn,
      sittingOut: seat.sittingOut,
      actedThisRound: seat.actedThisRound,
      place: (seat.seat - heroSeat + view.maxSeats) % view.maxSeats,
      // The nameplates stay role-labeled; the hero's avatar can use its local profile name.
      name: isHero ? "You" : hostedSeatName(seat.playerId, seat.seat),
      initials: isHero ? heroInitials : isHostedCpu(seat.playerId) ? "CPU" : `S${seat.seat + 1}`,
      color: colors.players[seat.seat % colors.players.length] ?? palette.amber400,
    };
  });
  const heroWord = priv?.word.status;
  const ordered = engineOrder(view.seats);
  const lastActions = waiting
    ? new Map(
        ordered.flatMap((seat, index) => (seat.ready ? [[index, "ready" as const] as const] : [])),
      )
    : undefined;
  // §44's tag rides on the nameplate for the street the power was used on, by engine index.
  const powerTags = view.wild
    ? new Map(
        powerEvents.flatMap((event) => {
          const index = ordered.findIndex((seat) => seat.seat === event.seat);
          return event.street === phase && index >= 0 ? [[index, event.powerUpId] as const] : [];
        }),
      )
    : undefined;

  return {
    id: idOf(view),
    handId: `online-hand-${view.handCount}`,
    // The chip layer's flights are the offline adapter's only, so far: the room's felt draws none.
    flights: [],
    ...(lastActions ? { lastActions } : {}),
    ...(powerTags ? { powerTags } : {}),
    // The hero's own draw is the one it can see: while it is open, nobody is on the clock.
    ...(view.wild ? { powerDraw: priv?.power?.draw != null } : {}),
    phase,
    seatCount: feltSeatCount(view.maxSeats),
    seats,
    heroIndex: seats.findIndex((seat) => seat.id === heroId),
    actingIndex: view.toActSeat,
    dealerIndex: view.dealerSeat,
    heroToAct: priv?.isYourTurn === true,
    // The wire's `minRaise` is already `max(lastRaiseSize, bigBlind)`, and the engine's raise
    // floor is `currentBet + max(lastRaiseSize, bigBlind)`, so passing it as `lastRaiseSize`
    // reproduces the same floor the server used.
    round:
      waiting || view.betting === null
        ? null
        : { currentBet: view.betting.currentBet, lastRaiseSize: view.betting.minRaise },
    blinds: { smallBlind: view.blinds.smallBlind, bigBlind: view.betting?.bigBlind ?? view.blinds.bigBlind },
    community: waiting ? [] : view.community,
    privateTiles: waiting ? [] : priv?.rack ?? [],
    available: waiting ? [] : availableFor(priv, view),
    word: {
      open: view.word?.status === "open",
      endsAtMs: view.word?.endsAtMs,
      hero: heroWord === undefined || heroWord === "none" ? null : heroWord,
      confirmedPlays: priv?.word.confirmed ?? null,
    },
    wordCheck: priv?.wordCheck ?? {
      checksRemaining: 0,
      result: null,
    },
    result: waiting ? null : view.result,
    pots: waiting ? [] : view.pots,
    // The server owns the session's end (§27/§28); the online felt plays on until it says so.
    sessionOver: false,
    dictionary,
  };
}

/** The table's phase as a round phase, or null while it is still the waiting room. */
function roundPhaseOf(phase: RoomPhase): RoundPhase | null {
  return (ROUND_PHASES as readonly string[]).includes(phase) ? (phase as RoundPhase) : null;
}

/** The felt draws 4–6 seats; clamp a smaller or larger table into that range. */
function feltSeatCount(maxSeats: number): 4 | 5 | 6 {
  return Math.min(MAX_FELT_SEATS, Math.max(MIN_FELT_SEATS, maxSeats)) as 4 | 5 | 6;
}

/* ---------------------------------------------------------------------------------------------
 * Decoding: the broadcast schema and the private message are Colyseus values that mutate in
 * place, so each is copied into a plain snapshot a React render can compare by reference.
 * ------------------------------------------------------------------------------------------- */

function decodeRoom(state: unknown, previous?: RoomView | null): RoomView | null {
  if (!isRecord(state) || !isRecord(state.table)) return null;
  const table = state.table;
  const betting = isRecord(state.betting) ? state.betting : null;
  const word = isRecord(state.wordWindow) ? state.wordWindow : null;
  const result = isRecord(state.result) ? state.result : null;
  // Preserve the first device anchor across patches, including other players submitting.
  // On reconnect/mount, use the server's remaining time rather than a fresh 60 seconds.
  let wordEndsAtMs: number | undefined;
  if (word?.status === "open" && typeof word.deadline === "number" && typeof word.now === "number") {
    wordEndsAtMs = previous?.handCount === numberOf(state.handCount) && previous.word?.deadline === word.deadline
      ? previous.word.endsAtMs
      : Date.now() + Math.max(0, word.deadline - word.now);
  }

  // The next deal, anchored on this device once per scheduled deal (the same anchor as the window).
  const serverNextHandAt = numberOf(state.nextHandAt);
  let nextHandAt: number | null = null;
  if (serverNextHandAt > 0) {
    nextHandAt = previous?.nextHandAt != null && previous.handCount === numberOf(state.handCount)
      ? previous.nextHandAt
      : Date.now() + Math.max(0, serverNextHandAt - numberOf(state.now));
  }

  const deadline = numberOf(state.closesAt);
  const closesAt = deadline > 0 ? previous?.hosted?.closesAt ?? Date.now() + Math.max(0, deadline - numberOf(state.now)) : null;
  return {
    nextHandAt,
    ...(state.hosted === true && { hosted: { closesAt } }),
    phase: (state.phase as RoomPhase) ?? WAITING_PHASE,
    handCount: numberOf(state.handCount),
    maxSeats: numberOf(table.maxSeats),
    blinds: { smallBlind: numberOf(table.smallBlind), bigBlind: numberOf(table.bigBlind) },
    dealerSeat: sentinelSeat(state.dealerSeat),
    toActSeat: sentinelSeat(state.toActSeat),
    seats: decodeSeats(state.seats),
    community: iterate(state.community).map(decodeTile),
    betting:
      betting?.active === true
        ? {
            currentBet: numberOf(betting.currentBet),
            minRaise: numberOf(betting.minRaise),
            bigBlind: numberOf(betting.bigBlind),
          }
        : null,
    pots: iterate(state.pots).map((pot) => ({
      amount: numberOf((pot as Record<string, unknown>).amount),
      eligible: iterate((pot as Record<string, unknown>).eligible).map(String),
    })),
    word:
      word?.status === "open" || word?.status === "settled"
        ? { status: word.status, slots: iterate(word.slots).map(decodeWordSlot), endsAtMs: wordEndsAtMs, deadline: numberOf(word.deadline) }
        : null,
    result:
      result?.available === true
        ? {
            winner: stringOf(result.winner),
            standings: iterate(result.standings).map(decodeStanding),
            pot: iterate(result.pots).reduce<number>(
              (total, pot) => total + numberOf(isRecord(pot) ? pot.amount : 0),
              0,
            ),
            pots: iterate(result.pots).filter(isRecord).map((pot) => ({
              amount: numberOf(pot.amount),
              eligible: iterate(pot.eligible).map(stringOf),
              winners: iterate(pot.winners).map(stringOf),
            })),
            stackDeltas: iterate(result.stackDeltas).filter(isRecord).map((delta) => ({
              playerId: stringOf(delta.playerId),
              start: numberOf(delta.start),
              end: numberOf(delta.end),
            })),
          }
        : null,
    wild: isRecord(table.powerUps) && table.powerUps.deal === "choose3",
  };
}

/** The public "power used" broadcast, or null for anything that is not one. */
function decodePowerUsed(payload: unknown): PowerUsedEvent | null {
  if (!isRecord(payload) || !isPowerUpId(payload.powerUpId)) return null;
  const street = payload.street;
  if (street !== "preflop" && street !== "flop" && street !== "turn" && street !== "river") return null;
  return {
    handId: numberOf(payload.handId),
    seat: numberOf(payload.seat),
    powerUpId: payload.powerUpId,
    street,
    ...(typeof payload.tileId === "string" && typeof payload.letter === "string"
      ? { tileId: payload.tileId, letter: payload.letter }
      : {}),
  };
}

/**
 * The private `power` field, with the draw's deadline moved onto this device's clock: the server
 * says its own `now` beside the deadline, so the time left is the server's, and only the anchor is
 * the device's. `clock` keeps the first anchor each draw got, so the deadline holds still.
 */
function decodePower(
  value: unknown,
  serverNow: number,
  receivedAtMs: number,
  clock: Map<string, number>,
): PowerPrivate | null {
  if (!isRecord(value)) return null;
  const handId = numberOf(value.handId);
  const draw = isRecord(value.draw) ? value.draw : null;
  const held = isRecord(value.held) ? value.held : null;
  const swap = isRecord(value.swap) ? value.swap : null;

  let decodedDraw: PowerPrivate["draw"] = null;
  if (draw !== null) {
    const deadline = numberOf(draw.deadline);
    const key = `${handId}:${deadline}`;
    const endsAtMs = clock.get(key) ?? receivedAtMs + Math.max(0, deadline - serverNow);
    clock.set(key, endsAtMs);
    decodedDraw = {
      offers: iterate(draw.offers).filter(isPowerUpId),
      picked: isPowerUpId(draw.picked) ? draw.picked : null,
      endsAtMs,
    };
  }

  return {
    handId,
    draw: decodedDraw,
    held:
      held !== null && isPowerUpId(held.powerUpId)
        ? { id: held.powerUpId, used: held.used === true, usable: held.usable === true }
        : null,
    swap:
      swap !== null && isPowerUpId(swap.powerUpId) && isRecord(swap.tile)
        ? {
            handId: numberOf(swap.handId),
            powerUpId: swap.powerUpId,
            discardedTileId: stringOf(swap.discardedTileId),
            tile: decodeTile(swap.tile) as LetterTile,
          }
        : null,
    review: Array.isArray(value.review)
      ? value.review.filter(isRecord).map((entry) => ({
          word: stringOf(entry.word),
          score: numberOf(entry.score),
          plays: iterate(entry.plays).filter(isRecord).map((play) => ({
            tileId: stringOf(play.tileId),
            ...(typeof play.chosenFace === "string" ? { chosenFace: play.chosenFace } : {}),
          })),
        }))
      : null,
  };
}

function decodeSeats(seats: unknown): readonly SeatView[] {
  const out: SeatView[] = [];
  // A `MapSchema` iterates its values; a plain object (a test fake) iterates its own values too.
  for (const value of mapValues(seats)) {
    if (!isRecord(value)) continue;
    out.push({
      seat: numberOf(value.seat),
      playerId: stringOf(value.playerId),
      connected: value.connected === true,
      tableStack: numberOf(value.tableStack),
      committedRound: numberOf(value.committedThisRound),
      committedHand: numberOf(value.committedThisHand),
      allIn: value.isAllIn === true,
      folded: value.hasFolded === true,
      sittingOut: value.sittingOut === true,
      actedThisRound: value.actedThisRound === true,
      ready: value.ready === true,
      seenResults: value.seenResults === true,
      sitOutNext: value.sitOutNext === true,
      present: value.present !== false,
    });
  }
  return out;
}

function decodeWordSlot(value: unknown): WordSlotView {
  const record = isRecord(value) ? value : {};
  const status = stringOf(record.status);
  return {
    playerId: stringOf(record.playerId),
    status: status === "confirmed" || status === "timed-out" ? status : "drafting",
  };
}

/** The schema's own default ("") only ever shows up before a showdown has run at all. */
const FALLBACK_DECIDER: ShowdownDecider = "final-score";

function decodeStanding(value: unknown): ResultStandingView {
  const record = isRecord(value) ? value : {};
  const decidedBy = stringOf(record.decidedBy);
  return {
    playerId: stringOf(record.playerId),
    seat: numberOf(record.seat),
    score: numberOf(record.score),
    place: numberOf(record.place),
    word: stringOf(record.word),
    // The schema spells "no reason" as an empty string; the reasons themselves are the engine's.
    reason: stringOf(record.reason) === "" ? null : (stringOf(record.reason) as WordRejectionReason),
    decidedBy: (SHOWDOWN_DECIDERS as readonly string[]).includes(decidedBy)
      ? (decidedBy as ShowdownDecider)
      : FALLBACK_DECIDER,
    tiles: iterate(record.tiles).map(decodeTile),
    base: numberOf(record.base),
    mult: numberOf(record.mult),
    rack: numberOf(record.rack),
  };
}

/** Public tiles use the schema's `kind`; private messages carry domain tiles directly. */
function decodeTile(value: unknown): Tile {
  const record = isRecord(value) ? value : {};
  const id = stringOf(record.id);
  const letter = stringOf(record.letter);
  const points = numberOf(record.points);
  const raw = stringOf(record.multiplier);
  const multiplier: LetterMultiplier | undefined =
    raw === "double-letter" || raw === "triple-letter" ? raw : undefined;
  const base: LetterTile = {
    id,
    letter,
    points,
    ...(multiplier !== undefined ? { multiplier } : {}),
  };

  if (record.blank === true) return { ...base, letter: "?", points: 0, blank: true };

  if (record.kind === "choice" || stringOf(record.alternativeLetter).length > 0) {
    return {
      ...base,
      alternativeLetter: stringOf(record.alternativeLetter),
      alternativePoints: numberOf(record.alternativePoints),
    };
  }
  return base;
}

function decodePrivate(
  payload: unknown,
  receivedAtMs: number,
  drawClock: Map<string, number>,
): PrivateView | null {
  if (!isRecord(payload)) return null;
  const word = isRecord(payload.word) ? payload.word : {};
  const wordCheck = isRecord(payload.wordCheck) ? payload.wordCheck : null;
  const status = stringOf(word.status);
  const confirmed = isRecord(word.confirmed) ? word.confirmed : null;

  return {
    hand: numberOf(payload.hand),
    rack: iterate(payload.rack).map(decodeTile),
    isYourTurn: payload.isYourTurn === true,
    wordCheck: {
      checksRemaining:
        wordCheck === null
          ? 0
          : Math.min(WORD_CHECKS_PER_HAND, Math.max(0, numberOf(wordCheck.checksRemaining))),
      result: decodeWordCheckResult(wordCheck?.result),
    },
    word: {
      status:
        status === "drafting" || status === "confirmed" || status === "timed-out"
          ? status
          : "none",
      confirmed:
        confirmed !== null ? iterate(confirmed.plays).map(decodePlay) : null,
    },
    power: decodePower(payload.power, numberOf(payload.now), receivedAtMs, drawClock),
  };
}

function decodeWordCheckResult(value: unknown): WordCheckResult | null {
  if (!isRecord(value) || !isWordSubmission(value.submission) || typeof value.valid !== "boolean") {
    return null;
  }
  if (value.valid && typeof value.points !== "number") return null;

  const submission: WordSubmission = {
    plays: value.submission.plays.map((play) => decodePlay(play)),
  };
  return {
    submission,
    word: stringOf(value.word),
    valid: value.valid,
    points: value.valid ? numberOf(value.points) : null,
  };
}

function decodePlay(value: unknown): TilePlay {
  const record = isRecord(value) ? value : {};
  return {
    tileId: stringOf(record.tileId),
    ...(typeof record.chosenFace === "string" ? { chosenFace: record.chosenFace } : {}),
  } as TilePlay;
}

/** The schema uses -1 for "no seat"; the felt reads null. */
function sentinelSeat(value: unknown): number | null {
  const seat = numberOf(value);
  return seat < 0 ? null : seat;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function numberOf(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function stringOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Iterate an `ArraySchema` or a plain array the same way. */
function iterate(value: unknown): readonly unknown[] {
  if (Array.isArray(value)) return value;
  if (isRecord(value) && typeof (value as { forEach?: unknown }).forEach === "function") {
    const out: unknown[] = [];
    (value as { forEach: (cb: (item: unknown) => void) => void }).forEach((item) => out.push(item));
    return out;
  }
  return [];
}

/** Iterate a `MapSchema`'s values, or a plain object's own values (a test fake). */
function mapValues(value: unknown): readonly unknown[] {
  if (isRecord(value) && typeof (value as { values?: unknown }).values === "function") {
    return [...(value as { values: () => Iterable<unknown> }).values()];
  }
  if (Array.isArray(value)) return value;
  if (isRecord(value)) return Object.values(value);
  return [];
}
