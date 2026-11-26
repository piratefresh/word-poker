/**
 * offline.ts — the offline round engine: one hand, four betting rounds, and §19's window.
 *
 * A pure state machine (AGENTS.md): the seed and the clock are injected, so the same seed and
 * the same action sequence always produce the same hand. Each street — `preflop → flop → turn
 * → river` — runs a real betting round (`betting.ts`, §15): seats fold, check, bet, call,
 * raise or shove, the street rolls only when the round closes, and the board reveals 0/3/4/5
 * community tiles on the way. The first round opens with the blinds already posted (§5, §14):
 * `startHand` commits them before it deals, so the pre-flop turn starts at the seat clockwise
 * from the big blind and that round's Current Bet is the big blind (§15, §23). When the river's
 * round closes, §19's word window opens instead of the payout; the hand pays out once every seat
 * still in it has confirmed a word or run out of time, and §25's pots are layered, ranked and
 * paid in the same transition.
 *
 * §19's window is its own module (`word-window.ts`): this file opens it, hands it the table on
 * every word action, and settles the hand when it closes. The window's own rules are not here.
 * §44's Power Draw is the same kind of seam (`power-draw.ts`): at a Wild table `startHand` opens
 * it before pre-flop's first turn, nobody bets while it is open, and the turn clock arms when it
 * closes. A Classic table never carries it, so its hands are exactly what they were before. The
 * held power is used on the seat's own betting turn or in §19's window; what a swap hands the
 * seat is `power-swap.ts`'s to decide, and where the new tile lands in the rack is this file's.
 *
 * Two ends of the hand are short-circuits rather than rounds. A fold-out — one seat left
 * un-folded — goes straight to the pot with no reveal and no window (§26). An all-in run-out
 * has no seat left to act on the streets still to come, so one action rolls through them all
 * to the window: the intermediate streets are real, but nothing can happen on them, and the
 * step-by-step reveals they would show belong to the animation work (STO-281).
 *
 * Past the payout, the next `deal` rolls into a fresh hand whose seed is derived from the one
 * before, carrying every seat's Table Stack and stepping the dealer button one seat clockwise.
 * A seat whose stack reached zero sits the rest of the session out (ADR 0002), and once fewer
 * than two seats can play — or, from the app's side, the hero has busted — the session ends.
 *
 * The payout is where the shared engine's other half lands: every confirmed word is judged
 * against the table's dictionary (§11), scored by §7, and the whole table is ranked by §21's
 * ladder for the reveal — including a seat that never confirmed, which §11 places at 0 points
 * and §21.3's draw can still separate from its equals. The pots are settled by the same
 * ladder over each pot's own eligible seats (`pots.ts`, §25).
 */

import {
  ROUND_PHASES,
  type BettingAction,
  type OfflineAction,
  type PayoutResult,
  WORD_CHECKS_PER_HAND,
  type PrivateWordCheckState,
  type PlayerId,
  type PowerRejectionReason,
  type PowerUpDealMode,
  type PowerUpId,
  POWER_UPS,
  type RoundPhase,
  type ShowdownComparison,
  type ShowdownStanding,
  type Tile,
  type WordRejectionReason,
  type WordCheckResult,
  type WordScore,
} from "@wordpoker/contracts";

import {
  DEFAULT_STAKES,
  applyBettingAction,
  bettingBounds,
  nextActor,
  type BettingRoundState,
  type BettingSeatState,
  type Stakes,
} from "../money/betting";
import { evaluateWord, spellSubmission } from "../words/building";
import { commitChips } from "../money/chips";
import { COMMUNITY_TILE_COUNT, dealHand } from "../tiles/deal";
import type { Dictionary } from "../words/dictionary";
import type { BossId } from "../bot/boss";
import {
  BettingRejectionError,
  OfflineActionError,
  PowerRejectionError,
} from "../core/errors";
import * as powerDraw from "../powers/power-draw";
import type { DrawSeat, HeldPower, PowerDraw } from "../powers/power-draw";
import { swapTile } from "../powers/power-swap";
import { resolvePayout, type JudgedSeat } from "../money/pots";
import { createRng, mixSeed } from "../core/rng";
import { scoreWord } from "../words/scoring";
import { DRAW_SEED_SALT, rankShowdown } from "../money/showdown";
import * as wordWindow from "../words/word-window";
import { WORD_WINDOW_MS } from "../words/word-window";
import type { WindowSeat, WindowTable, WordSlot, WordWindow } from "../words/word-window";

/**
 * How long a seat's betting turn lasts on the injected clock. Online and offline use the same
 * one-minute budget.
 */
export const OFFLINE_TURN_MS = 60_000;

/**
 * The seed the current hand replays from: the table's seed stepped once per hand, so the
 * first hand is dealt from `seed` and every later one from `seed + hand - 1`.
 *
 * Exported because every derived stream — the bots' rolls included — names a hand by this
 * seed rather than by the state it is played from.
 */
export function handSeed(state: OfflineState): number {
  return state.seed + state.hand - 1;
}

/**
 * How many community tiles each phase has face up. E5 deals the whole five-tile board
 * up front; the streets only change how much of it is showing.
 */
const REVEALED_BY_PHASE: Readonly<Record<RoundPhase, number>> = {
  preflop: 0,
  flop: 3,
  turn: 4,
  river: 5,
  payout: 5,
};

/** A seated player: its chips and standing in the hand (E2), plus the tiles the deal gave it. */
export interface OfflineSeat extends BettingSeatState {
  readonly privateTiles: readonly Tile[];
}

/**
 * One seat's word at the reveal: §21's place, plus what the seat actually submitted and why
 * it scored nothing when it did. The word and the reason are what a reveal shows beside the
 * score; the place and the comparison come straight off the ladder.
 */
export interface OfflineStanding extends ShowdownStanding {
  /** The word the seat's tiles spelled, uppercase; `null` when it confirmed none. */
  readonly word: string | null;
  /**
   * §11's reason this seat scored nothing, or `null` when its word was valid. A seat whose
   * clock ran out never confirmed a word at all, which is `timer-expired` — the rules score
   * both cases 0, so the reveal says which happened.
   */
  readonly reason: WordRejectionReason | null;
  /** The Long Game's Glass (§48): what the glass tile's tripled letter added to the score; absent elsewhere. */
  readonly glassBonus?: number;
}

/** A settled hand: the reveal (§21) and the settlement (§25). */
export interface HandResult {
  /** Every seat still in the hand, best first — the ladder places all of them, ties included. */
  readonly standings: readonly OfflineStanding[];
  /** §21's passes, in the order the ladder made them, for the reveal to narrate. */
  readonly comparisons: readonly ShowdownComparison[];
  /**
   * The seat on the top place. A fold-out has no reveal, so this is the one seat left in the
   * hand (§26) — the seat the hand is awarded to either way.
   */
  readonly winner: PlayerId;
  /** §25's settlement: what every pot paid, and what the hand did to every Table Stack. */
  readonly payout: PayoutResult;
}

/**
 * A Wild table's power-ups for one hand (§44): the draw, what each seat holds, and the turn the
 * draw holds back until it closes. Rebuilt by every deal, so nothing carries over between hands.
 */
export interface HandPowers {
  readonly draw: PowerDraw;
  /** Each drawing seat's power once it has picked, by player id. */
  readonly held: Readonly<Record<PlayerId, HeldPower>>;
  /**
   * Pre-flop's first seat to act, held back while the draw is open and put on the clock when it
   * closes; `null` when the blinds left nobody to act.
   */
  readonly firstToAct: number | null;
}

/** The whole offline table: one hand's deal, the street it is on, and whose turn it is. */
export interface OfflineState {
  /** Which hand this is, 1-based. */
  hand: number;
  /** The seed the current hand was dealt from; the next hand derives from it. */
  seed: number;
  phase: RoundPhase;
  /** Seat order, first to act first. */
  seats: readonly OfflineSeat[];
  /** All five community tiles, dealt up front; `revealed` says how many are face up. */
  community: readonly Tile[];
  /** How many of `community` are face up (0/3/4/5). */
  revealed: number;
  /** The seat to act, by index into `seats`; `null` while no betting round is open. */
  toActIndex: number | null;
  /** When the current turn's clock runs out, or when §19's window closes, on the caller's timeline. */
  endsAtMs: number;
  turnDurationMs: number;
  /** How long §19's word window stays open once it opens; the rules' `WORD_WINDOW_MS` unless the hand asks for more. */
  wordWindowMs: number;
  /**
   * The seat holding the dealer button: the blinds ride on it (§5), pre-flop order starts at the
   * first dealt-in seat clockwise from the big blind, later streets at the first dealt-in seat
   * clockwise from it, and it steps one dealt-in seat per completed hand.
   */
  dealerSeat: number;
  /**
   * The open betting round's numbers, or `null` while §19's window is open and once the hand
   * has paid out — the two states where no seat may bet.
   */
  betting: BettingRoundState | null;
  /**
   * Whether the session has ended: fewer than two seats can still pay a hand. The state stays
   * where it ended — phase `payout`, the last result intact — so the felt can show the final
   * stacks, and only a fresh `startHand` (the app's New game) leaves it.
   */
  sessionOver: boolean;
  /** The table's betting settings for the whole session. */
  stakes: Stakes;
  /** The stack every seat is dealt each next hand at, when the table restacks; else absent. */
  restack?: number;
  /**
   * §19's opt-in for the draft a seat never confirmed: when set, the window closes by
   * confirming that draft for the seat. The rules' preferred default is the player must
   * confirm, so this is off unless the table asks for it.
   */
  autoSubmitDrafts: boolean;
  /** §19's window: `null` until the river closes, then open, then settled. */
  wordWindow: WordWindow | null;
  /** Per-seat private dictionary-check quota and latest result, reset by every fresh deal. */
  wordChecks: Readonly<Record<PlayerId, PrivateWordCheckState>>;
  /**
   * The word list this hand is judged against, held for the whole hand so the payout and a
   * replayed action sequence cannot disagree about which words count (§11). A table displays
   * it before play, so it is a setting rather than something the payout goes looking for.
   */
  dictionary: Dictionary;
  /**
   * §21's settled reveal, `null` until §19's window closes. It outlives the window because
   * the felt and the pot are read off it after the hand has paid out.
   */
  result: HandResult | null;
  /**
   * §44's power-ups, present only at a table that deals them (Wild, `choose3`). A Classic hand
   * has no such field at all, so its state is exactly what it was before power-ups existed.
   */
  powers?: HandPowers;
  /** Story mode's boss seats (STO-974): each plays its boss's style. Absent at every other table. */
  bosses?: Readonly<Record<PlayerId, BossId>>;
  /**
   * Seats that cannot fold once the flop is out (the Long Game's Hooked, §48): such a seat's fold
   * from the flop on plays as a check, or a call when there is a bet to meet. Absent elsewhere.
   */
  noFoldAfterFlop?: readonly PlayerId[];
  /**
   * Seats that may turn one private tile to stone this hand (the Long Game's Stone, §48), by
   * player id. Absent at every other table.
   */
  stones?: Readonly<Record<PlayerId, StoneSeat>>;
  /**
   * Each seat's glass private tile by slot (the Long Game's Glass, §48): whatever tile sits in
   * that slot scores its letter triple in the seat's word. Absent elsewhere.
   */
  glass?: Readonly<Record<PlayerId, number>>;
  /**
   * Seats that cannot build from the river tile (the Long Game's Blind River, §48); every other
   * seat sees and uses it as normal. Absent elsewhere.
   */
  blindRiver?: readonly PlayerId[];
}

/** One seat's Stone for the hand: what a stone adds to its word, and the tile it turned, if any. */
export interface StoneSeat {
  readonly points: number;
  readonly tileId: string | null;
}

/** What `startHand` needs: a seed, the seats, the caller's clock reading, and the table's rules. */
export interface StartHandOptions {
  seed: number;
  players: readonly PlayerId[];
  nowMs: number;
  /**
   * The word list the hand is judged against at the payout (§11). Required, because a hand
   * whose words nothing can judge is not a hand: it is the same setting the table displays
   * before play, and it rides on the state so every later action judges against it.
   */
  dictionary: Dictionary;
  /**
   * §19's word-building options. Absent means the rules' default: a seat that never confirms
   * has no word, whatever it had typed.
   */
  wordBuilding?: {
    /** Confirm a seat's open draft for it when the window closes. */
    autoSubmitDrafts?: boolean;
  };
  /**
   * The table's betting settings. Absent means `DEFAULT_STAKES`: 10 / 20 blinds and a
   * 1,000-chip starting stack — settings, not buried literals (ADR 0002, ADR 0004). Online room
   * stakes are derived from the room buy-in instead.
   */
  stakes?: Partial<Stakes & { startingStack: number }>;
  /**
   * The Table Stack each seat brings to this hand. A seat missing from the list starts on the
   * table's starting stack, which is what hand 1 does; later hands carry every seat's.
   */
  stacks?: readonly { playerId: PlayerId; stack: number }[];
  /**
   * Deal every later hand at the starting stack again instead of carrying each seat's Table
   * Stack: the offline table's practice chips, which never run out. Absent carries the stacks.
   */
  restack?: boolean;
  /** The seat holding the dealer button. Absent means seat 0, the first hand's button. */
  dealerSeat?: number;
  turnDurationMs?: number;
  /** §19's window length for this hand; absent is `WORD_WINDOW_MS`. A lesson with no clock passes a very long one. */
  wordWindowMs?: number;
  /**
   * The table's power-up deal mode (§40, §44). Absent or `off` is Classic: no draw and no
   * `powers` on the state. `choose3` opens the Power Draw on every deal for every seat dealt in
   * including CPU and all-in seats.
   *
   * `offers` makes it story mode's draw (STO-973): only the seats it names draw, each offered
   * exactly the powers listed (its drafted ones), and every other seat holds nothing.
   */
  powerUps?: { deal: PowerUpDealMode; offers?: Readonly<Record<PlayerId, readonly PowerUpId[]>> };
  /**
   * An authored hand (`fixedDeal`, STO-860) to play instead of the seed's deal. Story-mode
   * lessons only; online tables never pass one.
   */
  deal?: ReturnType<typeof dealHand>;
  /** Seats that play as story bosses (STO-974), carried into every later hand. */
  bosses?: Readonly<Record<PlayerId, BossId>>;
  /** Seats that cannot fold once the flop is out (`OfflineState.noFoldAfterFlop`), carried into every later hand. */
  noFoldAfterFlop?: readonly PlayerId[];
  /** Seats that may turn a private tile to stone each hand, and the points a stone adds; carried into every later hand. */
  stones?: Readonly<Record<PlayerId, number>>;
  /** Each seat's glass private-tile slot (`OfflineState.glass`), carried into every later hand. */
  glass?: Readonly<Record<PlayerId, number>>;
  /** Seats that cannot build from the river tile (`OfflineState.blindRiver`), carried into every later hand. */
  blindRiver?: readonly PlayerId[];
}

function freshWordChecks(
  seats: readonly OfflineSeat[],
): Readonly<Record<PlayerId, PrivateWordCheckState>> {
  const checks: Record<PlayerId, PrivateWordCheckState> = {};
  for (const seat of seats) {
    checks[seat.id] = { checksRemaining: WORD_CHECKS_PER_HAND, result: null };
  }
  return checks;
}

/** How many community tiles the phase has face up. */
export function revealedCount(phase: RoundPhase): number {
  return REVEALED_BY_PHASE[phase];
}

/**
 * Deals a fresh hand and puts the first seat clockwise from the dealer button on the clock.
 * Everything the round needs is fixed here: the whole board, both private tiles per seat, the
 * hand's seed, and the stack each seat brings. §19's window is not opened here — it belongs
 * to the river, and a hand that never reaches it never builds a word.
 *
 * @throws {OfflineActionError} When fewer than two seats would hold a Table Stack — a table
 * that cannot play a hand is a session that has ended, not a hand to deal (ADR 0002).
 */
export function startHand({
  seed,
  players,
  nowMs,
  dictionary,
  wordBuilding,
  stakes,
  stacks,
  restack,
  dealerSeat,
  turnDurationMs: requestedTurnDurationMs,
  wordWindowMs,
  powerUps,
  deal,
  bosses,
  noFoldAfterFlop,
  stones,
  glass,
  blindRiver,
}: StartHandOptions): OfflineState {
  const turnDurationMs = requestedTurnDurationMs ?? OFFLINE_TURN_MS;
  if (!Number.isFinite(turnDurationMs) || turnDurationMs <= 0) {
    throw new OfflineActionError("the betting turn duration must be positive");
  }
  const dealt = deal ?? dealHand({ seed, playerCount: players.length });
  const startingStack = stakes?.startingStack ?? DEFAULT_STAKES.startingStack;
  const carried = new Map((stacks ?? []).map((entry) => [entry.playerId, entry.stack]));

  const seats: OfflineSeat[] = players.map((id, seat) => {
    const stack = carried.get(id) ?? startingStack;
    return {
      id,
      stack,
      committedRound: 0,
      committedHand: 0,
      folded: false,
      allIn: false,
      // A seat with no chips left sits the session out (ADR 0002); it is dealt in only in
      // the sense that the table has a place for it.
      sittingOut: stack <= 0,
      actedThisRound: false,
      // `?? []` is unreachable — the deal gives every seat a hand — but the seat index is
      // optional under `noUncheckedIndexedAccess`, so it is spelled out rather than cast.
      privateTiles: dealt.privateTiles[seat] ?? [],
    };
  });

  // The button rides on the blinds, so it is the first dealt-in seat at or clockwise from the
  // one asked for: a seat that is sitting the session out never holds it (§5, ADR 0002).
  const button = nextDealtInSeat(seats, dealerSeat ?? 0);
  const ready = seats.filter((seat) => !seat.sittingOut).length;
  if (ready < 2) {
    throw new OfflineActionError(
      `a hand needs two seats with chips; ${ready} of ${seats.length} seats can play`,
    );
  }

  const tableStakes: Stakes = {
    smallBlind: stakes?.smallBlind ?? DEFAULT_STAKES.smallBlind,
    bigBlind: stakes?.bigBlind ?? DEFAULT_STAKES.bigBlind,
  };
  const blinds = blindSeats(seats, button, ready);
  const posted = postBlinds(seats, blinds, tableStakes);

  // §23: the posted big blind is the round's opening Current Bet — a caller matches the blind
  // even when the big blind seat could not post all of it (§22's short blind).
  const betting: BettingRoundState = { currentBet: tableStakes.bigBlind, lastRaiseSize: 0 };
  // §15: action opens at the first dealt-in seat clockwise from the big blind, which heads-up
  // is the small blind — the button. The big blind itself is still to act, so it keeps its
  // option and its check is what closes the round.
  const toActIndex = nextActor(posted, betting.currentBet, blinds.bigBlind);

  const state: OfflineState = {
    hand: 1,
    seed,
    phase: "preflop",
    seats: posted,
    community: dealt.community,
    revealed: revealedCount("preflop"),
    toActIndex,
    endsAtMs: nowMs + turnDurationMs,
    turnDurationMs,
    wordWindowMs: wordWindowMs ?? WORD_WINDOW_MS,
    dealerSeat: button,
    betting,
    sessionOver: false,
    stakes: tableStakes,
    ...(restack === true ? { restack: startingStack } : {}),
    autoSubmitDrafts: wordBuilding?.autoSubmitDrafts ?? false,
    wordWindow: null,
    wordChecks: freshWordChecks(seats),
    dictionary,
    result: null,
    ...(bosses === undefined ? {} : { bosses }),
    ...(noFoldAfterFlop === undefined ? {} : { noFoldAfterFlop }),
    ...(stones === undefined
      ? {}
      : { stones: Object.fromEntries(Object.entries(stones).map(([id, points]) => [id, { points, tileId: null }])) }),
    ...(glass === undefined ? {} : { glass }),
    ...(blindRiver === undefined ? {} : { blindRiver }),
  };

  if (powerUps?.deal === "choose3") {
    return openPowerDraw(state, nowMs, powerUps.offers);
  }

  // Nobody left to act means the whole table is all in on the posts alone: the streets below
  // have nothing to bet, so the hand rolls straight to §19's window, exactly as it does when
  // the last round closes with everyone all in (§13's all-in run-out).
  return toActIndex === null ? rollStreets(state, nowMs) : state;
}

/**
 * Opens §44's Power Draw on a freshly dealt hand: every seat dealt in draws, including all-in
 * seats. Pre-flop's first turn waits for the draw to close — the seat is held back on
 * `firstToAct`, and `endsAtMs` is the draw's clock until then. A table where nobody draws
 * records an empty, closed draw and plays on as if it had none.
 */
function openPowerDraw(
  state: OfflineState,
  nowMs: number,
  authored?: Readonly<Record<PlayerId, readonly PowerUpId[]>>,
): OfflineState {
  const drawing: DrawSeat[] = [];
  state.seats.forEach((seat, index) => {
    if (seat.sittingOut) return;
    if (authored === undefined) drawing.push({ seat: index, playerId: seat.id });
    else {
      const offers = authored[seat.id];
      if (offers !== undefined && offers.length > 0) drawing.push({ seat: index, playerId: seat.id, offers });
    }
  });

  const draw: PowerDraw =
    drawing.length > 0
      ? powerDraw.openDraw(drawing, state.seed, nowMs)
      : { status: "closed", endsAtMs: nowMs, slots: [] };
  const powers: HandPowers = { draw, held: {}, firstToAct: state.toActIndex };

  return draw.status === "open"
    ? { ...state, toActIndex: null, endsAtMs: draw.endsAtMs, powers }
    : closePowerDraw({ ...state, powers }, powers, nowMs);
}

/**
 * The Power Draw closing, early or on its clock: pre-flop's first seat goes on the clock from
 * `nowMs`, or — when the blinds left nobody to act — the hand rolls straight to §19's window.
 */
function closePowerDraw(state: OfflineState, powers: HandPowers, nowMs: number): OfflineState {
  const armed = { ...state, toActIndex: powers.firstToAct };

  return powers.firstToAct === null
    ? rollStreets(armed, nowMs)
    : { ...armed, endsAtMs: nowMs + state.turnDurationMs };
}

/** One seat keeps a power at §44's Power Draw, and pre-flop starts if that was the last pick. */
function applyPick(
  state: OfflineState,
  action: Extract<OfflineAction, { type: "pickPower" }>,
  nowMs: number,
): OfflineState {
  if (state.powers === undefined) throw new PowerRejectionError("not-in-draw");

  const draw = powerDraw.pickPower(state.powers.draw, action.playerId, action.powerUpId, nowMs);
  const powers: HandPowers = { ...state.powers, draw, held: powerDraw.heldPowers(draw) };
  const next = { ...state, powers };

  return draw.status === "closed" ? closePowerDraw(next, powers, nowMs) : next;
}

/** §44's Power Draw closing on its clock: every seat that has not picked keeps its first offer. */
function timeoutPowerDraw(state: OfflineState, nowMs: number): OfflineState {
  if (state.powers === undefined) {
    throw new OfflineActionError(`no Power Draw is open at ${where(state)}`);
  }

  const draw = powerDraw.timeoutDraw(state.powers.draw, nowMs);
  const powers: HandPowers = { ...state.powers, draw, held: powerDraw.heldPowers(draw) };

  return closePowerDraw({ ...state, powers }, powers, nowMs);
}

/**
 * A seat uses its held power (§44). The swap powers trade a private tile: the new plain tile takes
 * the discarded one's place in the rack, and — inside §19's window — the discarded tile leaves the
 * seat's draft. Using it is not a betting action: the turn, and its clock, are exactly where they
 * were, so the seat still acts afterwards.
 *
 * @throws {PowerRejectionError} When the table deals no powers, the seat has folded, does not hold
 *   that power or has used it, has confirmed its word, is outside the power's window, or names a
 *   tile that is not one of its private tiles.
 */
function applyUsePower(
  state: OfflineState,
  action: Extract<OfflineAction, { type: "usePowerUp" }>,
  nowMs: number,
): OfflineState {
  const refusal = powerUseRefusal(state, action.playerId, action.powerUpId, nowMs);
  if (refusal !== null) throw new PowerRejectionError(refusal);

  // The refusal above has already found all three; `powers`, `seat` and `held` are re-read
  // rather than cast, because the checker hands back a reason, not the things it found.
  const powers = state.powers;
  const seatIndex = state.seats.findIndex((candidate) => candidate.id === action.playerId);
  const seat = state.seats[seatIndex];
  const held = powers?.held[action.playerId];
  if (powers === undefined || seat === undefined || held === undefined) {
    throw new PowerRejectionError("not-held");
  }

  const family = POWER_UPS[action.powerUpId].family;
  if (family === "spotlight") return applySpotlight(state, powers, held, action);
  if (family === "tileLock") return applyTileLock(state, powers, held, action);

  if (!seat.privateTiles.some((tile) => tile.id === action.tileId) || stoneOf(state, seat)?.tileId === action.tileId) {
    throw new PowerRejectionError("not-your-tile");
  }
  if (family === "multiplier") return applyMultiplier(state, powers, held, seatIndex, action);
  if (family === "pickpocket") return applyPickpocket(state, powers, held, seatIndex, action);

  const tile = swapTile(action.powerUpId, { dealSeed: state.seed, seat: seatIndex });
  const seats = [...state.seats];
  seats[seatIndex] = {
    ...seat,
    privateTiles: seat.privateTiles.map((candidate) => (candidate.id === action.tileId ? tile : candidate)),
  };

  return {
    ...state,
    seats,
    wordWindow: withoutDraftTile(state.wordWindow, action.playerId, action.tileId),
    powers: {
      ...powers,
      held: {
        ...powers.held,
        [action.playerId]: { ...held, used: true, swap: { discardedTileId: action.tileId, tile } },
      },
    },
  };
}

/**
 * Spotlight (§44): a dealt community tile with no bonus of its own scores double for every seat
 * this hand. Only the flop and the turn take it, and the use is not a betting action.
 */
function applySpotlight(
  state: OfflineState,
  powers: HandPowers,
  held: HeldPower,
  action: Extract<OfflineAction, { type: "usePowerUp" }>,
): OfflineState {
  const index = state.community.findIndex((tile) => tile.id === action.tileId);
  const tile = state.community[index];
  if (tile === undefined || index >= state.revealed) throw new PowerRejectionError("not-a-table-tile");
  if (tile.multiplier !== undefined) throw new PowerRejectionError("already-bonus");

  const letter = printedLetter(tile);
  return {
    ...state,
    community: state.community.map((candidate, at) =>
      at === index ? { ...candidate, multiplier: "double-letter" } : candidate,
    ),
    powers: {
      ...powers,
      held: { ...powers.held, [action.playerId]: { ...held, used: true, spotlight: { tileId: tile.id, letter } } },
    },
  };
}

/**
 * The opponent a hostile power names (§46): a seat still in the hand that is not the user, and
 * one whose word is still open — a confirmed word's tiles are locked for its owner and its
 * robber alike.
 *
 * @throws {PowerRejectionError} `not-an-opponent` for no such seat, `target-confirmed` for one
 *   that has confirmed its word.
 */
function opponentOf(state: OfflineState, playerId: PlayerId, targetId: PlayerId | undefined): number {
  const index = state.seats.findIndex((candidate) => candidate.id === targetId);
  const target = state.seats[index];
  if (target === undefined || target.id === playerId || target.folded || target.sittingOut) {
    throw new PowerRejectionError("not-an-opponent");
  }
  const slot = state.wordWindow?.status === "open"
    ? state.wordWindow.slots.find((candidate) => candidate.playerId === target.id)
    : undefined;
  if (slot !== undefined && slot.status !== "drafting") throw new PowerRejectionError("target-confirmed");
  return index;
}

/** What a tile prints, both faces for a choice tile: "A", or "A/E". */
function printedLetter(tile: Tile): string {
  return "alternativeLetter" in tile ? `${tile.letter}/${tile.alternativeLetter}` : tile.letter;
}

/**
 * Pickpocket (§46): the seat's named private tile goes to the opponent, and one of the opponent's
 * private tiles — the seat cannot see them, so it is drawn from a stream of the seat's own, fixed
 * by the deal — comes back in its place. Both tiles move as they are, bonus and all, and each
 * leaves its old owner's draft.
 */
function applyPickpocket(
  state: OfflineState,
  powers: HandPowers,
  held: HeldPower,
  seatIndex: number,
  action: Extract<OfflineAction, { type: "usePowerUp" }>,
): OfflineState {
  const targetIndex = opponentOf(state, action.playerId, action.targetId);
  const seat = state.seats[seatIndex];
  const target = state.seats[targetIndex];
  const given = seat?.privateTiles.find((tile) => tile.id === action.tileId);
  const roll = createRng(mixSeed(state.seed, seatIndex, "pickpocket"))();
  const taken = target?.privateTiles[Math.floor(roll * target.privateTiles.length)];
  if (seat === undefined || target === undefined || given === undefined || taken === undefined) {
    throw new PowerRejectionError("not-an-opponent");
  }

  const seats = [...state.seats];
  seats[seatIndex] = { ...seat, privateTiles: seat.privateTiles.map((tile) => (tile.id === given.id ? taken : tile)) };
  seats[targetIndex] = { ...target, privateTiles: target.privateTiles.map((tile) => (tile.id === taken.id ? given : tile)) };

  return {
    ...state,
    seats,
    wordWindow: withoutDraftTile(withoutDraftTile(state.wordWindow, action.playerId, given.id), target.id, taken.id),
    powers: {
      ...powers,
      held: {
        ...powers.held,
        [action.playerId]: { ...held, used: true, pickpocket: { targetId: target.id, discardedTileId: given.id, tile: taken } },
      },
    },
  };
}

/**
 * Tile Lock (§46): a dealt community tile the named opponent can no longer build from this hand
 * (`availableTiles` leaves it out for that seat), and leaves its draft. Every other seat keeps it.
 */
function applyTileLock(
  state: OfflineState,
  powers: HandPowers,
  held: HeldPower,
  action: Extract<OfflineAction, { type: "usePowerUp" }>,
): OfflineState {
  const index = state.community.findIndex((tile) => tile.id === action.tileId);
  const tile = state.community[index];
  if (tile === undefined || index >= state.revealed) throw new PowerRejectionError("not-a-table-tile");
  const target = state.seats[opponentOf(state, action.playerId, action.targetId)]!;

  return {
    ...state,
    wordWindow: withoutDraftTile(state.wordWindow, target.id, tile.id),
    powers: {
      ...powers,
      held: {
        ...powers.held,
        [action.playerId]: { ...held, used: true, lock: { targetId: target.id, tileId: tile.id, letter: printedLetter(tile) } },
      },
    },
  };
}

/** Multiplier (§46): one of the seat's own private tiles with no bonus of its own scores double this hand. */
function applyMultiplier(
  state: OfflineState,
  powers: HandPowers,
  held: HeldPower,
  seatIndex: number,
  action: Extract<OfflineAction, { type: "usePowerUp" }>,
): OfflineState {
  const seat = state.seats[seatIndex]!;
  const tile = seat.privateTiles.find((candidate) => candidate.id === action.tileId)!;
  if (tile.multiplier !== undefined) throw new PowerRejectionError("already-bonus");

  const seats = [...state.seats];
  seats[seatIndex] = {
    ...seat,
    privateTiles: seat.privateTiles.map((candidate) =>
      candidate.id === tile.id ? { ...candidate, multiplier: "double-letter" } : candidate,
    ),
  };
  return {
    ...state,
    seats,
    powers: {
      ...powers,
      held: { ...powers.held, [action.playerId]: { ...held, used: true, multiplier: { tileId: tile.id, letter: printedLetter(tile) } } },
    },
  };
}

/**
 * Whether a seat could use the power it holds right now, on any of its private tiles: the same
 * checks `usePowerUp` makes, so a felt can light its power control without deciding legality for
 * itself. `false` at a Classic table and for a seat that holds nothing.
 */
export function canUsePower(state: OfflineState, playerId: PlayerId, nowMs: number): boolean {
  const held = state.powers?.held[playerId];
  return held !== undefined && powerUseRefusal(state, playerId, held.id, nowMs) === null;
}

/**
 * Why a seat may not use `powerUpId` right now, or `null` when it may — everything `usePowerUp`
 * refuses except the tile it names.
 */
function powerUseRefusal(
  state: OfflineState,
  playerId: PlayerId,
  powerUpId: PowerUpId,
  nowMs: number,
): PowerRejectionReason | null {
  const powers = state.powers;
  if (powers === undefined) return "powers-off";

  const seatIndex = state.seats.findIndex((candidate) => candidate.id === playerId);
  const seat = state.seats[seatIndex];
  if (seat?.folded === true) return "folded";

  const held = powers.held[playerId];
  if (seat === undefined || held === undefined || held.id !== powerUpId) return "not-held";
  if (held.used) return "already-used";
  // River Review is never used: it reads out at the payout, so no window is ever open for it.
  if (POWER_UPS[powerUpId].family === "review") return "outside-window";
  if (POWER_UPS[powerUpId].family === "spotlight" && state.phase !== "flop" && state.phase !== "turn") {
    return "outside-window";
  }
  // Tile Lock aims at a dealt table tile, so it waits for the flop.
  if (POWER_UPS[powerUpId].family === "tileLock" && state.revealed === 0) return "outside-window";

  return powerWindowRefusal(state, seatIndex, playerId, nowMs);
}

/**
 * Why the v1 powers' window (`ownTurnOrWordWindow`) is shut to this seat, or `null` when it is
 * open: the seat's own betting turn with its clock still running, or §19's window before the seat
 * confirms and before the table's clock runs out. Nothing is open while the Power Draw is.
 */
function powerWindowRefusal(
  state: OfflineState,
  seatIndex: number,
  playerId: PlayerId,
  nowMs: number,
): "outside-window" | "word-confirmed" | null {
  if (state.powers?.draw.status === "open") return "outside-window";

  const window = state.wordWindow;
  if (window?.status === "open") {
    const slot = window.slots.find((candidate) => candidate.playerId === playerId);
    if (slot === undefined) return "outside-window";
    if (slot.status !== "drafting") return "word-confirmed";
    return nowMs < state.endsAtMs ? null : "outside-window";
  }

  const onTurn = state.betting !== null && state.toActIndex === seatIndex && nowMs < state.endsAtMs;
  return onTurn ? null : "outside-window";
}

/**
 * §19's window with a discarded tile taken out of one seat's draft (§44): the rest of the draft
 * keeps its order, and a draft left empty is no draft at all. Outside the window the draft is the
 * client's own, so there is nothing here to change.
 */
function withoutDraftTile(
  window: WordWindow | null,
  playerId: PlayerId,
  tileId: string,
): WordWindow | null {
  if (window?.status !== "open") return window;

  return {
    ...window,
    slots: window.slots.map((slot) => {
      if (slot.playerId !== playerId || slot.status !== "drafting" || slot.draft === null) return slot;
      const plays = slot.draft.plays.filter((play) => play.tileId !== tileId);
      return { ...slot, draft: plays.length === 0 ? null : { plays } };
    }),
  };
}

/**
 * The first seat at or clockwise from `from` that is dealt into the hand. The button and both
 * blinds ride on the deal, so none of them ever lands on a seat that is sitting the hand out
 * (§5).
 */
function nextDealtInSeat(seats: readonly OfflineSeat[], from: number): number {
  for (let offset = 0; offset < seats.length; offset += 1) {
    const index = (from + offset) % seats.length;
    if (seats[index]?.sittingOut === false) return index;
  }

  throw new OfflineActionError("no seat is dealt into the hand");
}

/**
 * The two seats the blinds fall on (§5): the two dealt-in seats clockwise from the button.
 * Heads-up is the exception the rule names — the button posts the small blind and the other seat
 * the big blind, which is the same pair read the other way round.
 */
function blindSeats(
  seats: readonly OfflineSeat[],
  button: number,
  dealtIn: number,
): { smallBlind: number; bigBlind: number } {
  const smallBlind = dealtIn === 2 ? button : nextDealtInSeat(seats, button + 1);

  return { smallBlind, bigBlind: nextDealtInSeat(seats, smallBlind + 1) };
}

/**
 * Posts both blinds before any tile is dealt (§5, §14), through the chips model's own commit so
 * the posts are the seats' Committed This Round and Committed This Hand like any other bet. A
 * seat whose stack is smaller than its blind posts all of it and is all in (§22) — the round's
 * opening Current Bet is still the full big blind (§23).
 */
function postBlinds(
  seats: readonly OfflineSeat[],
  blinds: { smallBlind: number; bigBlind: number },
  stakes: Stakes,
): readonly OfflineSeat[] {
  return seats.map((seat, index) => {
    const blind =
      index === blinds.smallBlind ? stakes.smallBlind : index === blinds.bigBlind ? stakes.bigBlind : 0;
    if (blind === 0) return seat;

    const committed = commitChips(seat, blind);
    return {
      ...seat,
      stack: committed.seat.stack,
      committedRound: committed.seat.committedRound,
      committedHand: committed.seat.committedHand,
      allIn: committed.seat.stack === 0,
    };
  });
}

/**
 * Applies one action. `nowMs` is the caller's clock reading, used to arm the next turn's
 * deadline, to decide whether §19's window has run out, and for nothing else — nothing here
 * reads a clock of its own.
 */
export function reduce(state: OfflineState, action: OfflineAction, nowMs: number): OfflineState {
  switch (action.type) {
    case "deal": {
      if (state.phase !== "payout") {
        throw new OfflineActionError(
          `deal is only legal once the hand has paid out; the table is at ${where(state)}`,
        );
      }
      return nextHand(state, nowMs);
    }

    case "pickPower":
      return applyPick(state, action, nowMs);

    case "timeoutPowerDraw":
      return timeoutPowerDraw(state, nowMs);

    case "usePowerUp":
      return applyUsePower(state, action, nowMs);

    case "stoneTile":
      return applyStone(state, action);

    case "checkWord":
      return applyWordCheck(state, action);

    case "draftWord":
    case "confirmWord":
      return applyWord(state, action, nowMs);

    case "timeoutWords":
      return timeoutWords(state, nowMs);

    case "timeoutTurn":
      return timeoutTurn(state, nowMs);

    case "foldTurn":
      return foldTurn(state, nowMs);

    case "fold":
      return applyBetting(state, hookedFold(state, action), nowMs);

    case "check":
    case "bet":
    case "call":
    case "raise":
    case "allIn":
      return applyBetting(state, action, nowMs);
  }
}

/**
 * A fold by a seat that cannot fold once the flop is out (`noFoldAfterFlop`) plays as a check, or
 * as a call when there is a bet to meet; every other fold stands.
 */
function hookedFold(state: OfflineState, action: Extract<BettingAction, { type: "fold" }>): BettingAction {
  if (state.phase === "preflop" || state.noFoldAfterFlop?.includes(action.playerId) !== true) return action;
  const seat = state.seats.findIndex((candidate) => candidate.id === action.playerId);
  if (seat !== state.toActIndex || state.betting === null) return action;
  const bounds = bettingBounds(state.seats, state.betting, seat, state.stakes.bigBlind);
  if (bounds === null) return action;
  return { type: bounds.canCheck ? "check" : "call", playerId: action.playerId };
}

/**
 * Stone (§48): a seat the table lets turns one of its private tiles to stone, once a hand, any
 * time before it has confirmed its word. The stone leaves the seat's tiles and its draft; a valid
 * word then scores the stone's points on top.
 *
 * @throws {OfflineActionError} When the seat may not turn a tile to stone, already has, is out of
 *   the hand or has confirmed its word, or names a tile that is not one of its private tiles.
 */
function applyStone(state: OfflineState, action: Extract<OfflineAction, { type: "stoneTile" }>): OfflineState {
  const stone = state.stones?.[action.playerId];
  if (stone === undefined) throw new OfflineActionError(`${action.playerId} cannot turn a tile to stone`);
  if (stone.tileId !== null) throw new OfflineActionError(`${action.playerId} has already turned a tile to stone`);
  const seat = state.seats.find((candidate) => candidate.id === action.playerId);
  if (state.phase === "payout" || seat === undefined || seat.folded || seat.sittingOut) {
    throw new OfflineActionError(`${action.playerId} is not in the hand at ${where(state)}`);
  }
  const slot = state.wordWindow?.slots.find((candidate) => candidate.playerId === action.playerId);
  if (slot !== undefined && slot.status !== "drafting") {
    throw new OfflineActionError(`${action.playerId} has already confirmed its word`);
  }
  if (!seat.privateTiles.some((tile) => tile.id === action.tileId)) {
    throw new OfflineActionError(`${action.tileId} is not one of ${action.playerId}'s private tiles`);
  }
  return {
    ...state,
    stones: { ...state.stones, [action.playerId]: { ...stone, tileId: action.tileId } },
    wordWindow: withoutDraftTile(state.wordWindow, action.playerId, action.tileId),
  };
}

/** The seat's stone tile while it still holds it, or `null`. */
function stoneOf(state: OfflineState, seat: OfflineSeat | undefined): Required<StoneSeat> | null {
  const stone = seat === undefined ? undefined : state.stones?.[seat.id];
  if (stone?.tileId == null || seat?.privateTiles.some((tile) => tile.id === stone.tileId) !== true) return null;
  return stone;
}

/** The id of the tile in a seat's glass slot this hand (§48), or `null` without Glass. */
export function glassTileId(state: OfflineState, playerId: PlayerId): string | null {
  const slot = state.glass?.[playerId];
  if (slot === undefined) return null;
  return state.seats.find((seat) => seat.id === playerId)?.privateTiles[slot]?.id ?? null;
}

/**
 * A seat's valid word scored (§48): its glass tile, when played, scores its letter triple, and
 * its stone's points go on top. Each shows as its own bonus beside the total.
 */
function seatScore(state: OfflineState, seatIndex: number, tiles: Parameters<typeof scoreWord>[0]): WordScore {
  const seat = state.seats[seatIndex];
  const glassId = seat === undefined ? null : glassTileId(state, seat.id);
  const plain = scoreWord(tiles);
  const glazed = tiles.some((tile) => tile.tileId === glassId)
    ? scoreWord(tiles.map((tile) => (tile.tileId === glassId ? { ...tile, multiplier: "triple-letter" as const } : tile)))
    : plain;
  const glassBonus = glazed.total - plain.total;
  const score = glassBonus > 0 ? { ...glazed, glassBonus } : plain;
  const stone = stoneOf(state, seat);
  return stone === null ? score : { ...score, stoneBonus: stone.points, total: score.total + stone.points };
}

/** Applies one betting action to the open round, or refuses it with a named reason. */
function applyBetting(
  state: OfflineState,
  action: BettingAction,
  nowMs: number,
  allowExpired = false,
): OfflineState {
  // §44: nobody bets while the Power Draw is open; pre-flop's first turn starts when it closes.
  if (state.powers?.draw.status === "open") {
    throw new BettingRejectionError("power-draw");
  }
  const round = state.betting;
  if (round === null || state.toActIndex === null) {
    // No round is open: the seats are building words, or the hand has paid out (§19, §26).
    throw new BettingRejectionError("hand-over");
  }
  if (!allowExpired && nowMs >= state.endsAtMs) {
    throw new BettingRejectionError("turn-timeout");
  }

  const applied = applyBettingAction(state.seats, round, state.toActIndex, action, state.stakes.bigBlind);
  if (!applied.ok) {
    throw new BettingRejectionError(applied.reason);
  }

  const step = applied.step;
  if (step.status === "open") {
    return {
      ...state,
      seats: step.seats,
      betting: step.round,
      toActIndex: step.toAct,
      endsAtMs: nowMs + state.turnDurationMs,
    };
  }

  if (step.status === "hand-over") {
    return foldOut({ ...state, seats: step.seats }, nowMs);
  }

  return rollStreets({ ...state, seats: step.seats, betting: step.round }, nowMs);
}

/**
 * Apply the server-owned deadline action to the current betting actor. §15 and ADR 0006: an
 * expired turn folds, always — even a seat that owed nothing and could have checked, and even
 * one that has dropped, which runs its own clock before it folds (§29). Pre-selecting check
 * (§36) is how a player avoids the clock; nothing here auto-checks on the seat's behalf.
 */
function timeoutTurn(state: OfflineState, nowMs: number): OfflineState {
  if (state.betting === null || state.toActIndex === null) {
    throw new OfflineActionError(`no betting turn is open at ${where(state)}`);
  }
  if (nowMs < state.endsAtMs) {
    throw new OfflineActionError(
      `the betting turn still has ${state.endsAtMs - nowMs}ms to run`,
    );
  }

  // The clock is this action's whole difference from `foldTurn`: the outcome is the same fold.
  return foldTurn(state, nowMs);
}

/** §28/§29's server-owned fold of the acting seat: it is gone for good — a clean leave, or a
 * reconnect hold that ran out — rather than merely idle. The seat is not there to act, so the
 * turn's deadline cannot make the fold illegal — unlike a voluntary fold, this is legal at any
 * point of the clock, including after it has run out. */
function foldTurn(state: OfflineState, nowMs: number): OfflineState {
  if (state.betting === null || state.toActIndex === null) {
    throw new OfflineActionError(`no betting turn is open at ${where(state)}`);
  }
  const actor = state.seats[state.toActIndex];
  if (actor === undefined) {
    throw new OfflineActionError("the betting turn names no seat");
  }
  return applyBetting(state, { type: "fold", playerId: actor.id }, nowMs, true);
}

/** Opens the next street's betting round: the commits and acted flags start over. */
function resetRound(state: OfflineState): OfflineState {
  return {
    ...state,
    seats: state.seats.map((seat) => ({ ...seat, committedRound: 0, actedThisRound: false })),
    betting: { currentBet: 0, lastRaiseSize: 0 },
    toActIndex: null,
  };
}

/**
 * Rolls the street after a completed round (§15). The board reveals as the streets pass, and
 * the walk stops at the first street with a seat left to act — which is the only street whose
 * betting round is observable. When no street has an actor left (every seat is all in, or the
 * river itself just closed), §19's window opens instead.
 */
function rollStreets(state: OfflineState, nowMs: number): OfflineState {
  let next = resetRound(state);

  while (next.phase !== "river") {
    const phase = nextPhase(next.phase);
    next = {
      ...next,
      phase,
      revealed: revealedCount(phase),
      toActIndex: nextActor(next.seats, 0, next.dealerSeat),
    };

    if (next.toActIndex !== null) {
      return { ...next, endsAtMs: nowMs + next.turnDurationMs };
    }
  }

  return openWordWindow(next, nowMs);
}

/** §19's window opening on the whole table: one clock, one slot per seat still in the hand. */
function openWordWindow(state: OfflineState, nowMs: number): OfflineState {
  const { window, endsAtMs } = wordWindow.openWindow(inHandSeats(state), nowMs, state.wordWindowMs);

  return { ...state, toActIndex: null, betting: null, endsAtMs, wordWindow: window };
}

/**
 * The seats §19's window holds a slot for, in seat order: every seat still in the hand. A
 * folded seat has no word to build and a sitting-out seat is not in the hand at all; an all-in
 * seat does build one — all its chips are in the pot, but §19 is still its.
 */
function inHandSeats(state: OfflineState): readonly WindowSeat[] {
  const seats: WindowSeat[] = [];

  state.seats.forEach((seat, index) => {
    if (seat.folded || seat.sittingOut) return;
    seats.push({ seat: index, playerId: seat.id });
  });

  return seats;
}

/**
 * §26's fold-out: one seat is left un-folded, so it takes every pot at once — no reveal, no
 * word, no draw. The settlement runs in the same transition that folded the last opponent.
 */
function foldOut(state: OfflineState, nowMs: number): OfflineState {
  const { payout, seats } = resolvePayout({
    seats: state.seats,
    judged: [],
    dealerSeat: state.dealerSeat,
    handSeed: handSeed(state),
  });

  const winner = seats.find((seat) => !seat.folded && !seat.sittingOut)?.id ?? "";

  return {
    ...state,
    seats,
    phase: "payout",
    betting: null,
    toActIndex: null,
    wordWindow: null,
    endsAtMs: nowMs,
    result: { standings: [], comparisons: [], winner, payout },
  };
}

/**
 * §19's window as the hand holds it, or a refusal naming where the table is. These two are the
 * hand's refusals rather than the window's: there is no window yet, or the settled one is the
 * record the hand has already moved past. The window's own refusals — a late word, a seat it
 * does not hold — belong to the module, which is handed a window that is open.
 */
function openWindowOf(state: OfflineState): Extract<WordWindow, { status: "open" }> {
  const window = state.wordWindow;
  if (window === null) {
    throw new OfflineActionError(
      `no word window has opened at ${state.phase}: words are built once the river closes`,
    );
  }
  if (window.status === "settled") {
    throw new OfflineActionError(
      "the word window has closed: a settled hand's words are the record it left behind",
    );
  }

  return window;
}

/**
 * §19's window as the module reads it: the slots it holds, the clock the whole table shares, the
 * table's auto-submit setting, and the tiles each seat will be judged against — the seat's own
 * plus the board, which is what `availableTiles` answers for the bot and the felt too.
 */
function table(state: OfflineState, slots: readonly WordSlot[]): WindowTable {
  return {
    slots,
    endsAtMs: state.endsAtMs,
    autoSubmitDrafts: state.autoSubmitDrafts,
    tilesFor: (seat) => availableTiles(state, seat),
  };
}

/** Drafts or confirms one seat's word inside §19's window, and settles the hand if that closed it. */
function applyWord(
  state: OfflineState,
  action: Extract<OfflineAction, { type: "draftWord" | "confirmWord" }>,
  nowMs: number,
): OfflineState {
  const open = openWindowOf(state);
  const window = wordWindow.applyWord(table(state, open.slots), action, nowMs);

  return window.status === "settled" ? settleWindow(state, window) : { ...state, wordWindow: window };
}

/** Runs one explicit dictionary lookup, privately, without changing the seat's turn. */
function applyWordCheck(
  state: OfflineState,
  action: Extract<OfflineAction, { type: "checkWord" }>,
): OfflineState {
  if (state.phase === "payout") return state;

  const seatIndex = state.seats.findIndex((seat) => seat.id === action.playerId);
  const seat = seatIndex < 0 ? undefined : state.seats[seatIndex];
  if (seat === undefined || seat.folded || seat.sittingOut) return state;

  const slot = state.wordWindow?.slots.find((candidate) => candidate.playerId === action.playerId);
  if (slot?.status === "confirmed" || slot?.status === "timed-out") return state;

  // Each physical tile contributes one letter. The client disables out-of-range drafts, and
  // this guard makes sure a forged message cannot spend a check either.
  if (action.submission.plays.length < 2 || action.submission.plays.length > 7) return state;

  const current = state.wordChecks[action.playerId] ?? {
    checksRemaining: WORD_CHECKS_PER_HAND,
    result: null,
  };
  if (current.checksRemaining <= 0) return state;

  const available = availableTiles(state, seatIndex);
  const submission = { plays: action.submission.plays.map((play) => ({ ...play })) };
  const evaluation = evaluateWord({ available, submission, dictionary: state.dictionary });
  const result: WordCheckResult = {
    submission,
    word: evaluation.valid ? evaluation.word : spellSubmission({ available, submission }),
    valid: evaluation.valid,
    points: evaluation.valid ? seatScore(state, seatIndex, evaluation.tiles).total : null,
  };

  return {
    ...state,
    wordChecks: {
      ...state.wordChecks,
      [action.playerId]: {
        checksRemaining: current.checksRemaining - 1,
        result,
      },
    },
  };
}

/**
 * §19's window closing with the clock run out: every seat that never confirmed is out of
 * time, and the hand moves on to the payout. Only legal at or after the deadline — the seats
 * still have their sixty seconds until then — and the settled window is what the caller gets
 * back, so the reveal has every seat's word without another round trip.
 */
function timeoutWords(state: OfflineState, nowMs: number): OfflineState {
  const open = openWindowOf(state);

  return settleWindow(state, wordWindow.timeout(table(state, open.slots), nowMs));
}

/**
 * Settles §19's window on the hand: the closed window the module handed back is the record the
 * reveal reads, and §21's whole-table ladder and §25's pots run in the same transition that
 * closed it. Seats that never confirmed are already out of time — or, when the table opted into
 * auto-submit, already hold the draft they left behind. The slots outlive the close because the
 * reveal reads them.
 */
function settleWindow(state: OfflineState, window: Extract<WordWindow, { status: "settled" }>): OfflineState {
  const { result, seats } = judgeWindow(state, window.slots);

  return {
    ...state,
    phase: "payout",
    seats,
    toActIndex: null,
    betting: null,
    wordWindow: window,
    result,
  };
}

/** What a settled window leaves behind: the reveal, and the seats with the pots already paid. */
interface WindowSettlement {
  result: HandResult;
  seats: readonly OfflineSeat[];
}

/**
 * Judges the settled window: what each seat's word was, what it scored, where §21's ladder
 * places the whole table, and what §25's pots pay.
 *
 * A seat is judged against its own tiles plus the board, exactly the tiles it built from, so
 * a submission cannot be re-judged against tiles the seat never held. The whole-table ladder
 * needs randomness only for §21.3's draw — the seats that are still tied with nothing left to
 * compare — and that draw replays from the hand's own seed, so settling a hand twice ranks it
 * the same way. The pots then rank their own eligible seats from the same scores, each pot
 * with its own draw stream (`pots.ts`), which is why the same word can win one pot and lose
 * another.
 */
function judgeWindow(state: OfflineState, slots: readonly WordSlot[]): WindowSettlement {
  const judged = slots.map((slot) => {
    if (slot.status !== "confirmed") {
      // §11: no word is 0 points. The clock, not the dictionary, is what refused this seat.
      return {
        playerId: slot.playerId,
        seat: slot.seat,
        word: null,
        score: null,
        reason: "timer-expired" as WordRejectionReason,
      };
    }

    const evaluation = evaluateWord({
      available: availableTiles(state, slot.seat),
      submission: slot.submission,
      dictionary: state.dictionary,
    });
    if (!evaluation.valid) {
      return { playerId: slot.playerId, seat: slot.seat, word: null, score: null, reason: evaluation.reason };
    }

    return {
      playerId: slot.playerId,
      seat: slot.seat,
      word: evaluation.word,
      score: seatScore(state, slot.seat, evaluation.tiles),
      reason: null,
    };
  });

  const ranking = rankShowdown({
    entries: judged.map(({ playerId, seat, score }) => ({
      playerId,
      seat,
      ...(score === null ? {} : { word: score }),
    })),
    rng: createRng(handSeed(state) + DRAW_SEED_SALT),
  });

  // The ladder's standings carry the seat, which is what a seat's word and reason are looked
  // up by — the judged list is seat order but only seats still in the hand have entries.
  const standings = ranking.standings.map((standing) => {
    const entry = judged.find((candidate) => candidate.seat === standing.seat);
    return {
      ...standing,
      word: entry?.word ?? null,
      reason: entry?.reason ?? null,
      ...(entry?.score?.glassBonus === undefined ? {} : { glassBonus: entry.score.glassBonus }),
    } satisfies OfflineStanding;
  });

  const { payout, seats } = resolvePayout({
    seats: state.seats,
    judged: judged.map(
      ({ playerId, seat, score }): JudgedSeat => ({ playerId, seat, word: score }),
    ),
    dealerSeat: state.dealerSeat,
    handSeed: handSeed(state),
  });

  return {
    result: {
      standings,
      comparisons: ranking.comparisons,
      winner: standings[0]?.playerId ?? "",
      payout,
    },
    seats,
  };
}

/**
 * Every tile a seat may build from: its private tiles plus the whole community board (§12),
 * less any community tile an opponent's Tile Lock took from it (§46), its stone, and the river
 * tile for a seat with Blind River (§48).
 * The seat is looked up by index because a slot names the seat it belongs to; `?? []` is
 * unreachable for a seat in the window, and is spelled out rather than cast.
 *
 * Exported because a caller that picks words for a seat — the offline bot, the felt's word
 * builder — must choose from exactly the tiles the engine will judge that seat against.
 */
export function availableTiles(state: OfflineState, seatIndex: number): readonly Tile[] {
  const seat = state.seats[seatIndex];
  if (seat === undefined) return [];
  const locked = new Set(
    Object.values(state.powers?.held ?? {}).flatMap((held) => (held.lock?.targetId === seat.id ? [held.lock.tileId] : [])),
  );
  const blindRiver = state.blindRiver?.includes(seat.id) === true ? state.community[COMMUNITY_TILE_COUNT - 1]?.id : undefined;
  if (blindRiver !== undefined) locked.add(blindRiver);
  const stone = stoneOf(state, seat)?.tileId;
  return [...seat.privateTiles.filter((tile) => tile.id !== stone), ...state.community.filter((tile) => !locked.has(tile.id))];
}

/** Where the table is, for a refusal to name: the phase, and §19's window when it is open. */
function where(state: OfflineState): string {
  if (state.powers?.draw.status === "open") return `${state.phase} with its Power Draw open`;
  return state.wordWindow?.status === "open" ? `${state.phase} with its word window open` : state.phase;
}

/** The street after this one. `payout` is the last, and `rollStreets` never asks past it. */
function nextPhase(phase: RoundPhase): RoundPhase {
  const next = ROUND_PHASES[ROUND_PHASES.indexOf(phase) + 1];
  if (next === undefined) {
    throw new OfflineActionError(`the payout round has no next street`);
  }
  return next;
}

/**
 * The hand after this one. A fresh deal from the hand's own seed stepped forward, so the run
 * stays reproducible without ever reshuffling tiles that were already on the felt — and the
 * same table settings, dictionary included, because a table does not change its rules between
 * hands.
 *
 * Every seat carries its Table Stack into the new hand — or, at a table that restacks, sits down
 * at the starting stack again — and the dealer button steps one seat
 * clockwise — `startHand` moves it on again from a seat that is no longer dealt in, so it lands
 * on the next seat that plays, the blinds riding on it (§5). When fewer than two seats can still
 * pay a hand, no hand is dealt: the state is returned with `sessionOver` set, which is the
 * session's end-state (ADR 0002).
 */
function nextHand(state: OfflineState, nowMs: number): OfflineState {
  if (state.sessionOver) {
    throw new OfflineActionError("the session is over: no seat can be dealt another hand");
  }

  const stacks = state.seats.map((seat) => ({ playerId: seat.id, stack: state.restack ?? seat.stack }));
  if (stacks.filter(({ stack }) => stack > 0).length < 2) {
    return { ...state, sessionOver: true };
  }

  const fresh = startHand({
    seed: handSeed(state) + 1,
    players: state.seats.map((seat) => seat.id),
    stacks,
    dealerSeat: (state.dealerSeat + 1) % state.seats.length,
    nowMs,
    dictionary: state.dictionary,
    wordBuilding: { autoSubmitDrafts: state.autoSubmitDrafts },
    stakes: {
      smallBlind: state.stakes.smallBlind,
      bigBlind: state.stakes.bigBlind,
      ...(state.restack === undefined ? {} : { startingStack: state.restack }),
    },
    ...(state.restack === undefined ? {} : { restack: true }),
    turnDurationMs: state.turnDurationMs,
    wordWindowMs: state.wordWindowMs,
    ...(state.powers === undefined ? {} : { powerUps: { deal: "choose3" } }),
    ...(state.bosses === undefined ? {} : { bosses: state.bosses }),
    ...(state.noFoldAfterFlop === undefined ? {} : { noFoldAfterFlop: state.noFoldAfterFlop }),
    ...(state.stones === undefined
      ? {}
      : { stones: Object.fromEntries(Object.entries(state.stones).map(([id, stone]) => [id, stone.points])) }),
    ...(state.glass === undefined ? {} : { glass: state.glass }),
    ...(state.blindRiver === undefined ? {} : { blindRiver: state.blindRiver }),
  });

  return { ...fresh, hand: state.hand + 1 };
}
