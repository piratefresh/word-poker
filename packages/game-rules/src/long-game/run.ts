/**
 * run.ts — one Long Game run (STO-1147, `docs/rules/long-game.md`): heads-up tables against a
 * rival, each with a point target and a hand budget, where only showdown wins bank points. Pure
 * like the rest of the engine: each hand is the ordinary offline table, dealt from the seed and
 * stacks `handSetup` gives, and what comes back from it (`handOutcome`) is all the run reads.
 *
 * `LongGameRun` is the whole save: plain data the app stores as JSON and hands back.
 */

import { mixSeed } from "../core/rng";
import type { OfflineState } from "../table/offline";

/** The run's numbers: starting points for playtests, tuned by the probe (STO-1148). */
export const LONG_GAME_RULES = {
  /** Hands a table gives to reach its target. */
  handsPerTable: 3,
  /** Both stacks at the start of every table, and a busted rival's refill. */
  startingStack: 1000,
  /** The targets of tables 1, 2, 3 …; past the list the endless curve takes over. */
  targets: [20, 25, 30],
  /** The first table past the list rises by this much on the table before it … */
  endlessStep: 4,
  /** … and the step grows by this much every `bossEvery` tables after that. */
  endlessStepGrowth: 1,
  /** Every this-many tables is a boss table; clearing the first one is the run win. */
  bossEvery: 3,
} as const;

/** The seats of a Long Game hand, in seat order. */
export const LONG_GAME_HERO = "hero";
export const LONG_GAME_RIVAL = "rival";
export const LONG_GAME_PLAYERS = [LONG_GAME_HERO, LONG_GAME_RIVAL] as const;

export type LongGameStatus = "playing" | "drafting" | "ended";

export type LongGameEndReason = "busted" | "out-of-hands";

export interface LongGameRun {
  readonly seed: number;
  /** The table being played (or just cleared, while drafting), 1-based. */
  readonly table: number;
  readonly target: number;
  /** Points banked at this table. */
  readonly banked: number;
  /** Hands finished at this table. */
  readonly handsUsed: number;
  readonly heroStack: number;
  readonly rivalStack: number;
  /** The picks held; empty until the draft lands (STO-1149). */
  readonly loadout: readonly string[];
  /** `playing` a table; `drafting` once it is cleared, until `nextTable`; `ended` for good. */
  readonly status: LongGameStatus;
  /** The first boss table has been cleared: the run is won, and may keep going. */
  readonly won: boolean;
  /** Why and where the run ended; `null` while it goes on. */
  readonly end: { readonly reason: LongGameEndReason; readonly table: number } | null;
}

/** The target of a table: the listed ones, then a curve whose step grows every boss cycle. */
export function tableTarget(table: number): number {
  if (!Number.isSafeInteger(table) || table < 1) throw new RangeError(`No table ${table}.`);
  const { targets, endlessStep, endlessStepGrowth, bossEvery } = LONG_GAME_RULES;
  const listed = targets[table - 1];
  if (listed !== undefined) return listed;
  let target = targets[targets.length - 1] ?? 0;
  for (let past = 0; past < table - targets.length; past += 1) {
    target += endlessStep + Math.floor(past / bossEvery) * endlessStepGrowth;
  }
  return target;
}

/**
 * A new run at table 1. Every number is drawn from `seed`, so the same seed plays the same run.
 *
 * @throws {RangeError} For a seed that is not a safe integer.
 */
export function startRun(seed: number): LongGameRun {
  if (!Number.isSafeInteger(seed)) throw new RangeError(`A run seed is an integer, not ${seed}.`);
  return { seed, ...freshTable(1), loadout: [], status: "playing", won: false, end: null };
}

function freshTable(table: number) {
  return {
    table,
    target: tableTarget(table),
    banked: 0,
    handsUsed: 0,
    heroStack: LONG_GAME_RULES.startingStack,
    rivalStack: LONG_GAME_RULES.startingStack,
  };
}

/** What `startHand` needs for the run's next hand. */
export interface LongGameHandSetup {
  readonly seed: number;
  readonly players: typeof LONG_GAME_PLAYERS;
  readonly stacks: readonly { readonly playerId: string; readonly stack: number }[];
  /** The button alternates hand by hand, the hero first. */
  readonly dealerSeat: number;
}

/**
 * The next hand's deal: its seed mixed from the run seed, the table and the hand, and the stacks
 * the table carries. A rival busted on the last hand sits down again on a fresh stack.
 *
 * @throws {RangeError} When the run is not playing a table.
 */
export function handSetup(run: LongGameRun): LongGameHandSetup {
  if (run.status !== "playing") throw new RangeError(`No hand to deal while the run is ${run.status}.`);
  const handIndex = (run.table - 1) * LONG_GAME_RULES.handsPerTable + run.handsUsed;
  const rivalStack = run.rivalStack > 0 ? run.rivalStack : LONG_GAME_RULES.startingStack;
  return {
    seed: mixSeed(run.seed, handIndex, "long-game"),
    players: LONG_GAME_PLAYERS,
    stacks: [
      { playerId: LONG_GAME_HERO, stack: run.heroStack },
      { playerId: LONG_GAME_RIVAL, stack: rivalStack },
    ],
    dealerSeat: run.handsUsed % 2,
  };
}

/** How a hand ended for the hero, and the stacks it left. */
export interface LongGameHand {
  readonly end: "showdown" | "rival-folded" | "hero-folded";
  /** At a showdown, the hero took the top place (a split counts). */
  readonly won: boolean;
  /** The hero's word score at a showdown; 0 otherwise. */
  readonly score: number;
  readonly heroStack: number;
  readonly rivalStack: number;
}

/**
 * Reads a settled offline hand as the run sees it.
 *
 * @throws {RangeError} When the hand has not reached its payout.
 */
export function handOutcome(state: OfflineState): LongGameHand {
  const result = state.result;
  if (state.phase !== "payout" || result === null) throw new RangeError("The hand has not been settled.");
  const stackOf = (id: string) => state.seats.find((seat) => seat.id === id)?.stack ?? 0;
  const heroStack = stackOf(LONG_GAME_HERO);
  const rivalStack = stackOf(LONG_GAME_RIVAL);
  if (result.standings.length === 0) {
    const end = result.winner === LONG_GAME_HERO ? "rival-folded" : "hero-folded";
    return { end, won: end === "rival-folded", score: 0, heroStack, rivalStack };
  }
  const hero = result.standings.find((standing) => standing.playerId === LONG_GAME_HERO);
  return { end: "showdown", won: hero?.place === 1, score: hero?.score ?? 0, heroStack, rivalStack };
}

/** Only a showdown win banks: the hero's word score. */
export function bankedPoints(hand: LongGameHand): number {
  return hand.end === "showdown" && hand.won ? hand.score : 0;
}

export interface RecordedLongGameHand {
  readonly run: LongGameRun;
  readonly banked: number;
  /** The hand reached the target: the run moves to the draft. */
  readonly cleared: boolean;
  /** This clear was the first boss table's: the run is won from here. */
  readonly wonNow: boolean;
}

/**
 * Records a finished hand: it uses one of the table's hands and banks per `bankedPoints`. The
 * target reached clears the table, hands left or not. Otherwise a busted hero, or the last hand
 * used below the target, ends the run.
 *
 * @throws {RangeError} When the run is not playing a table.
 */
export function recordHand(run: LongGameRun, hand: LongGameHand): RecordedLongGameHand {
  if (run.status !== "playing") throw new RangeError(`No hand to record while the run is ${run.status}.`);
  const banked = bankedPoints(hand);
  const next = {
    ...run,
    banked: run.banked + banked,
    handsUsed: run.handsUsed + 1,
    heroStack: hand.heroStack,
    rivalStack: hand.rivalStack,
  };
  if (next.banked >= next.target) {
    const wonNow = !run.won && run.table === LONG_GAME_RULES.bossEvery;
    return { run: { ...next, status: "drafting", won: run.won || wonNow }, banked, cleared: true, wonNow };
  }
  const reason: LongGameEndReason | null =
    next.heroStack <= 0 ? "busted" : next.handsUsed >= LONG_GAME_RULES.handsPerTable ? "out-of-hands" : null;
  const status = reason === null ? "playing" : "ended";
  return {
    run: { ...next, status, end: reason === null ? null : { reason, table: run.table } },
    banked,
    cleared: false,
    wonNow: false,
  };
}

/**
 * Leaves a cleared table for the next one, with both stacks refilled and the loadout kept.
 *
 * @throws {RangeError} When no table has just been cleared.
 */
export function nextTable(run: LongGameRun): LongGameRun {
  if (run.status !== "drafting") throw new RangeError(`No cleared table to leave while the run is ${run.status}.`);
  return { ...run, ...freshTable(run.table + 1), status: "playing" };
}
