/**
 * Continuous play (STO-1110, table-lifecycle §30): the table deals the next hand on its own.
 * A paid-out hand shows its results, a short countdown runs, and the next hand is dealt with
 * every seat still seated — no "play again" tap. A seat can sit the next hand out, a seat that
 * lets its clock run out twice in a row is sat out for it, and a seat that sits out too many
 * hands in a row loses its place.
 *
 * Pure: every reading of time is the caller's, so the room and the offline table run the same
 * rules on their own clocks.
 */

import type { PlayerId } from "@wordpoker/contracts";

import type { OfflineState } from "./offline";

/** How long a paid-out hand's results show before the countdown starts. */
export const RESULTS_HOLD_MS = 4_000;
/** The countdown to the next deal, after the results hold. */
export const NEXT_HAND_COUNTDOWN_MS = 3_000;
/** Consecutive expired betting turns that sit a seat out of the next hand. */
export const IDLE_TIMEOUTS_TO_SIT_OUT = 2;
/** Consecutive hands sat out after which a seat is removed from the table instead of sitting out again. */
export const SAT_OUT_HANDS_TO_REMOVE = 3;

/**
 * When the next hand deals, for a hand that paid out at `settledAtMs`. `holdMs` is the results
 * hold; only a smoke test running several slow browsers asks for a longer one.
 */
export function nextHandAt(settledAtMs: number, holdMs: number = RESULTS_HOLD_MS): number {
  return settledAtMs + holdMs + NEXT_HAND_COUNTDOWN_MS;
}

/**
 * The countdown's whole seconds left at `nowMs`, or `null` while the results are still holding
 * (or no deal is scheduled). Reads 3, 2, 1, then 0 once the deal is due.
 */
export function nextHandCountdown(nowMs: number, dealAtMs: number | null): number | null {
  if (dealAtMs === null || dealAtMs <= 0) return null;
  const left = dealAtMs - nowMs;
  if (left > NEXT_HAND_COUNTDOWN_MS) return null;
  return Math.max(0, Math.ceil(left / 1_000));
}

/** One seat's standing between hands. */
export interface SeatPresence {
  /** Sits the next hand out: the seat's own toggle, or the table's after idling. */
  readonly sitOutNext: boolean;
  /** Betting turns in a row this seat let its clock run out on. */
  readonly idleTimeouts: number;
  /** Hands in a row dealt without this seat. */
  readonly satOutHands: number;
}

export const SEATED: SeatPresence = { sitOutNext: false, idleTimeouts: 0, satOutHands: 0 };

/** The seat's own "Sit out next hand" toggle. Coming back clears its idle count. */
export function chooseSitOut(presence: SeatPresence, sitOut: boolean): SeatPresence {
  return sitOut ? { ...presence, sitOutNext: true } : { ...presence, sitOutNext: false, idleTimeouts: 0 };
}

/** The seat's betting clock ran out (§15): the second in a row sits it out of the next hand. */
export function afterTurnTimeout(presence: SeatPresence): SeatPresence {
  const idleTimeouts = presence.idleTimeouts + 1;
  return {
    ...presence,
    idleTimeouts,
    sitOutNext: presence.sitOutNext || idleTimeouts >= IDLE_TIMEOUTS_TO_SIT_OUT,
  };
}

/** The seat acted on its own turn: it is not idle. */
export function afterOwnAction(presence: SeatPresence): SeatPresence {
  return presence.idleTimeouts === 0 ? presence : { ...presence, idleTimeouts: 0 };
}

/** A hand was dealt: a seat dealt in starts counting afresh, a seat sat out counts one more. */
export function afterDeal(presence: SeatPresence, satOut: boolean): SeatPresence {
  return { ...presence, satOutHands: satOut ? presence.satOutHands + 1 : 0 };
}

/**
 * Whether a seat about to sit out another hand is removed instead: it has already sat out
 * `SAT_OUT_HANDS_TO_REMOVE` in a row. A seat with no chips counts as sitting out (§27) — it is
 * offered coins, not removed, until it has sat out that many.
 */
export function removedBeforeDeal(presence: SeatPresence, stack: number): boolean {
  return (presence.sitOutNext || stack <= 0) && presence.satOutHands >= SAT_OUT_HANDS_TO_REMOVE;
}

/**
 * The seats that would be dealt into the next hand: chips, and not sitting out. The table deals
 * only when at least two are; otherwise it waits for players (§29).
 */
export function dealtInNext(
  seats: readonly { readonly playerId: PlayerId; readonly stack: number; readonly sitOut: boolean }[],
): readonly PlayerId[] {
  return seats.filter((seat) => seat.stack > 0 && !seat.sitOut).map((seat) => seat.playerId);
}

/** The ids of an engine hand's seats, in its order — what a dealt lineup is compared against. */
export function lineupOf(state: OfflineState | null): readonly PlayerId[] {
  return state?.seats.map((seat) => seat.id) ?? [];
}
