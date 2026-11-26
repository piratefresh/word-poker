/**
 * run.ts — one Long Game run (STO-1147, `docs/rules/long-game.md`): heads-up tables against a
 * rival, each with a point target and a hand budget, where only showdown wins bank points. Pure
 * like the rest of the engine: each hand is the ordinary offline table, dealt from the seed and
 * stacks `handSetup` gives, and what comes back from it (`handOutcome`) is all the run reads.
 *
 * Between tables the run drafts (STO-1149): three seeded offers from `LONG_GAME_PICK_POOL`, kept
 * in the save so reopening cannot reroll them, and a loadout of up to three picks.
 *
 * Every third table is a boss table (STO-1150): the rival plays as a seeded Story boss, and the
 * table carries a boss rule that limits which wins bank.
 *
 * The run-only picks that bank (STO-1152) apply when a hand is recorded, in loadout order after
 * the word score, and `handBanking` returns each step so the app can show them. Hooked and Stone
 * also change the table: `handSetup` hands them to `startHand`.
 *
 * The risk picks (STO-1153) trade a cost for a bigger bank: Devil's Bet and Blind River multiply
 * a banked word (Blind River also hides the hero's river tile from its word), and Glass triples
 * one private tile's letter but may shatter once played.
 *
 * `LongGameRun` is the whole save: plain data the app stores as JSON and hands back.
 */

import { POWER_UP_IDS, RUN_PICK_IDS, type LongGamePickId, type RunPickId } from "@wordpoker/contracts";

import { BOSS_IDS, type BossId } from "../bot/boss";
import { createRng, mixSeed } from "../core/rng";
import { weightedSampleWithoutReplacement } from "../core/sample";
import { keepPick } from "../story/chapter-run";
import { glassTileId, type OfflineState } from "../table/offline";
import { PRIVATE_TILES_PER_PLAYER } from "../tiles/deal";

/** The run's numbers: starting points for playtests, tuned by the probe (STO-1148). */
export const LONG_GAME_RULES = {
  /** Hands a table gives to reach its target. */
  handsPerTable: 3,
  /** Both stacks at the start of every table, and a busted rival's refill. */
  startingStack: 1000,
  /** The targets of tables 1, 2, 3 …; past the list the endless curve takes over. */
  targets: [15, 20, 24],
  /** The first table past the list rises by this much on the table before it … */
  endlessStep: 3,
  /** … and the step grows by this much every `bossEvery` tables after that. */
  endlessStepGrowth: 3,
  /** Every this-many tables is a boss table; clearing the first one is the run win. */
  bossEvery: 3,
  /** How many picks a draft offers. */
  draftOfferCount: 3,
  /** How many picks the loadout holds; taking one past this replaces a held one. */
  loadoutCap: 3,
  /** The run-only picks' values (STO-1152). */
  picks: {
    /** Cash In: one point banks per this many chips the hero wins on a hand. */
    cashInChipsPerPoint: 10,
    /** Insurance: a lost showdown banks the word score divided by this, rounded down. */
    insuranceDivisor: 2,
    /** Stone: what a stone tile adds to the hero's word score. */
    stonePoints: 10,
    /** Pocket Bonus: what a showdown win using both private tiles banks on top. */
    pocketBonus: 10,
    /** Devil's Bet: a showdown win banks the word times this … */
    devilsBetMultiplier: 3,
    /** … and a showdown loss takes this many points off the table's total, never below 0. */
    devilsBetLoss: 10,
    /** Glass: the chance a hand that played the glass tile shatters the pick (its letter counts triple). */
    glassShatterChance: 0.25,
    /** Blind River: a showdown win banks the word times this. */
    blindRiverMultiplier: 4,
  },
} as const;

/**
 * Everything a draft can offer: every power (held powers are what the hero's Power Draw offers
 * each hand), then the run-only picks, always on while held.
 */
export const LONG_GAME_PICK_POOL: readonly LongGamePickId[] = [...POWER_UP_IDS, ...RUN_PICK_IDS];

/** The seats of a Long Game hand, in seat order. */
export const LONG_GAME_HERO = "hero";
export const LONG_GAME_RIVAL = "rival";
export const LONG_GAME_PLAYERS = [LONG_GAME_HERO, LONG_GAME_RIVAL] as const;

/**
 * The rules a boss table can carry, as data so another can join later. `both-private-tiles`:
 * only showdown wins whose word uses both private tiles bank.
 */
export const LONG_GAME_BOSS_RULES = ["both-private-tiles"] as const;
export type LongGameBossRule = (typeof LONG_GAME_BOSS_RULES)[number];

/** A boss table's rival and rule. */
export interface LongGameBoss {
  readonly id: BossId;
  readonly rule: LongGameBossRule;
}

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
  /** This table's boss and its rule; `null` at a regular table, where the rival is the stock bot. */
  readonly boss: LongGameBoss | null;
  /** The picks held, at most `loadoutCap`, in the order taken. */
  readonly loadout: readonly LongGamePickId[];
  /**
   * The open draft's offers, stored when it opens so a reload shows the same ones; `null` once
   * a pick is taken or passed. Open on a new run (before table 1) and after every clear.
   */
  readonly draft: readonly LongGamePickId[] | null;
  /** Every pick a draft has offered this run, in the order first offered: the discovered list. */
  readonly offered: readonly LongGamePickId[];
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
 * A new run at table 1, its opening draft open. Every number is drawn from `seed`, so the same
 * seed plays the same run.
 *
 * @throws {RangeError} For a seed that is not a safe integer.
 */
export function startRun(seed: number): LongGameRun {
  if (!Number.isSafeInteger(seed)) throw new RangeError(`A run seed is an integer, not ${seed}.`);
  const draft = draftOffers(seed, 0, []);
  return { seed, ...freshTable(seed, 1), loadout: [], draft, offered: draft, status: "playing", won: false, end: null };
}

/**
 * The offers of a run's draft: `draftOfferCount` different picks from the pool, none of them
 * held, drawn evenly from a seed mixed from the run seed and the draft's index (0 before table 1,
 * then the number of the table just cleared), apart from every hand's deal.
 */
export function draftOffers(seed: number, draftIndex: number, held: readonly LongGamePickId[]): LongGamePickId[] {
  const pool = LONG_GAME_PICK_POOL.filter((id) => !held.includes(id));
  const rng = createRng(mixSeed(seed, draftIndex, "long-game-draft"));
  return weightedSampleWithoutReplacement(pool, () => 1, LONG_GAME_RULES.draftOfferCount, rng);
}

function openDraft(run: LongGameRun): Pick<LongGameRun, "draft" | "offered"> {
  const draft = draftOffers(run.seed, run.table, run.loadout);
  return { draft, offered: [...run.offered, ...draft.filter((id) => !run.offered.includes(id))] };
}

function assertNoDraft(run: LongGameRun, doing: string): void {
  if (run.draft !== null) throw new RangeError(`Take or pass the open draft before ${doing}.`);
}

/**
 * Takes one of the open draft's offers into the loadout: added below the cap, or in the place of
 * `replacing` at it. The draft closes; the run's status is unchanged.
 *
 * @throws {RangeError} With no draft open, for a pick it did not offer, or at the cap without a
 *   held pick to replace.
 */
export function takePick(run: LongGameRun, pick: LongGamePickId, replacing?: LongGamePickId): LongGameRun {
  if (run.draft === null || !run.draft.includes(pick)) throw new RangeError(`"${pick}" is not on offer.`);
  return { ...run, loadout: keepPick(run.loadout, pick, LONG_GAME_RULES.loadoutCap, replacing), draft: null };
}

/**
 * Passes on the open draft, keeping the loadout as it is.
 *
 * @throws {RangeError} With no draft open.
 */
export function passDraft(run: LongGameRun): LongGameRun {
  if (run.draft === null) throw new RangeError("No draft is open.");
  return { ...run, draft: null };
}

/** Every `bossEvery`-th table is a boss table: 3, 6, 9 … */
export function isBossTable(table: number): boolean {
  return table >= 1 && table % LONG_GAME_RULES.bossEvery === 0;
}

/**
 * A table's boss, or `null` at a regular table: drawn evenly from a seed mixed from the run seed
 * and the table, apart from every deal and draft. The first boss table never draws The Dealer.
 * There is one rule so far, so every boss carries it.
 */
export function tableBoss(seed: number, table: number): LongGameBoss | null {
  if (!isBossTable(table)) return null;
  const pool = table === LONG_GAME_RULES.bossEvery ? BOSS_IDS.filter((id) => id !== "dealer") : BOSS_IDS;
  const id = pool[Math.floor(createRng(mixSeed(seed, table, "long-game-boss"))() * pool.length)] ?? "professor";
  return { id, rule: "both-private-tiles" };
}

function freshTable(seed: number, table: number) {
  return {
    table,
    boss: tableBoss(seed, table),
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
  /** At a boss table, the rival's seat plays as the boss. */
  readonly bosses?: Readonly<Record<string, BossId>>;
  /** Hooked: the rival cannot fold once the flop is out. */
  readonly noFoldAfterFlop?: readonly string[];
  /** Stone: the hero may turn a private tile to stone, for these points. */
  readonly stones?: Readonly<Record<string, number>>;
  /** Glass: the hero's private-tile slot whose letter counts triple this hand. */
  readonly glass?: Readonly<Record<string, number>>;
  /** Blind River: the hero cannot build from the river tile. */
  readonly blindRiver?: readonly string[];
}

/** The run's hand number, counted from 0 across tables: what each hand's seeds mix in. */
function handIndex(run: Pick<LongGameRun, "table" | "handsUsed">): number {
  return (run.table - 1) * LONG_GAME_RULES.handsPerTable + run.handsUsed;
}

/**
 * Glass: which private-tile slot is glass on a hand, drawn evenly from a seed mixed from the run
 * seed and the hand, apart from the deal.
 */
export function glassSlot(seed: number, hand: number): number {
  return Math.floor(createRng(mixSeed(seed, hand, "long-game-glass"))() * PRIVATE_TILES_PER_PLAYER);
}

/**
 * Glass: whether a hand that played the glass tile shatters the pick, rolled from a seed mixed
 * from the run seed and the hand, apart from the deal and the glass slot.
 */
export function glassShatters(seed: number, hand: number): boolean {
  return createRng(mixSeed(seed, hand, "long-game-glass-shatter"))() < LONG_GAME_RULES.picks.glassShatterChance;
}

/**
 * The next hand's deal: its seed mixed from the run seed, the table and the hand, and the stacks
 * the table carries. A rival busted on the last hand sits down again on a fresh stack.
 *
 * @throws {RangeError} When the run is not playing a table.
 */
export function handSetup(run: LongGameRun): LongGameHandSetup {
  if (run.status !== "playing") throw new RangeError(`No hand to deal while the run is ${run.status}.`);
  assertNoDraft(run, "dealing");
  const hand = handIndex(run);
  const rivalStack = run.rivalStack > 0 ? run.rivalStack : LONG_GAME_RULES.startingStack;
  return {
    seed: mixSeed(run.seed, hand, "long-game"),
    players: LONG_GAME_PLAYERS,
    stacks: [
      { playerId: LONG_GAME_HERO, stack: run.heroStack },
      { playerId: LONG_GAME_RIVAL, stack: rivalStack },
    ],
    dealerSeat: run.handsUsed % 2,
    ...(run.boss === null ? {} : { bosses: { [LONG_GAME_RIVAL]: run.boss.id } }),
    ...(run.loadout.includes("hooked") ? { noFoldAfterFlop: [LONG_GAME_RIVAL] } : {}),
    ...(run.loadout.includes("stone") ? { stones: { [LONG_GAME_HERO]: LONG_GAME_RULES.picks.stonePoints } } : {}),
    ...(run.loadout.includes("glass") ? { glass: { [LONG_GAME_HERO]: glassSlot(run.seed, hand) } } : {}),
    ...(run.loadout.includes("blind_river") ? { blindRiver: [LONG_GAME_HERO] } : {}),
  };
}

/** How a hand ended for the hero, and the stacks it left. */
export interface LongGameHand {
  readonly end: "showdown" | "rival-folded" | "hero-folded";
  /** At a showdown, the hero took the top place (a split counts). */
  readonly won: boolean;
  /** The hero's word score at a showdown; 0 otherwise. */
  readonly score: number;
  /** How many of the hero's private tiles its word used at a showdown; 0 otherwise. */
  readonly privateTilesUsed: number;
  /** What a stone added to the hero's word score (already in `score`) at a showdown; 0 otherwise. */
  readonly stonePoints: number;
  /** What the glass tile's tripled letter added to the hero's word score (already in `score`) at a showdown; 0 otherwise. */
  readonly glassPoints: number;
  /** The hero's scored word played its glass tile at a showdown. */
  readonly glassPlayed: boolean;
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
    return {
      end,
      won: end === "rival-folded",
      score: 0,
      privateTilesUsed: 0,
      stonePoints: 0,
      glassPoints: 0,
      glassPlayed: false,
      heroStack,
      rivalStack,
    };
  }
  const hero = result.standings.find((standing) => standing.playerId === LONG_GAME_HERO);
  const heroSeat = state.seats.find((seat) => seat.id === LONG_GAME_HERO);
  const privateIds = new Set(heroSeat?.privateTiles.map((tile) => tile.id));
  const stone = state.stones?.[LONG_GAME_HERO];
  const stoned = stone?.tileId != null && privateIds.has(stone.tileId) && hero?.word != null;
  const slot = state.wordWindow?.slots.find((candidate) => candidate.playerId === LONG_GAME_HERO);
  // A word that scored nothing used no tiles that count.
  const plays = slot?.status === "confirmed" && hero?.word != null ? slot.submission.plays : [];
  const glass = glassTileId(state, LONG_GAME_HERO);
  const privateTilesUsed = new Set(plays.map((play) => play.tileId).filter((id) => privateIds.has(id))).size;
  return {
    end: "showdown",
    won: hero?.place === 1,
    score: hero?.score ?? 0,
    privateTilesUsed,
    stonePoints: stoned ? (stone?.points ?? 0) : 0,
    glassPoints: hero?.glassBonus ?? 0,
    glassPlayed: glass !== null && plays.some((play) => play.tileId === glass),
    heroStack,
    rivalStack,
  };
}

/** Whether a showdown win keeps a boss rule; a regular table (`null`) has none to break. */
export function keepsBossRule(hand: LongGameHand, rule: LongGameBossRule | null): boolean {
  if (rule === null) return true;
  return hand.privateTilesUsed >= 2;
}

/** One step of what a hand banks: the word, or a held pick that triggered. */
export type LongGameBankStep =
  | { readonly kind: "word"; readonly points: number }
  | { readonly kind: "pick"; readonly pick: RunPickId; readonly points: number };

/** What a hand banks, step by step; the steps add up to `total`. */
export interface LongGameBanking {
  readonly steps: readonly LongGameBankStep[];
  readonly total: number;
}

/**
 * What a hand banks, in order: the word score first, then the held picks that multiply it, then
 * each other held pick that triggered, each group in loadout order.
 *
 * - The word: a showdown win banks its word score, and at a boss table only when the word keeps
 *   the boss rule; a rule-breaking win still takes the pot and uses a hand. Every other ending
 *   banks 0 here.
 * - Glass: what the glass tile's tripled letter added, which is part of the word score, shows as
 *   its own step right after the word and banks only with it.
 * - Devil's Bet and Blind River: a word that banks is multiplied (`devilsBetMultiplier`,
 *   `blindRiverMultiplier`, stacking), Glass included; each step is what its multiplier added.
 * - Stone: the stone's points, which are part of the word score, show as their own step and bank
 *   only with the word; never multiplied.
 * - Pocket Bonus: a word that banks and used both private tiles adds `pocketBonus`.
 * - Insurance: a lost showdown banks the word score over `insuranceDivisor`, rounded down,
 *   whatever the boss rule.
 * - Cash In: every `cashInChipsPerPoint` chips the hero's stack grew by on the hand bank a point,
 *   fold-outs included, whatever the boss rule.
 * - Devil's Bet: a lost showdown is a step of minus `devilsBetLoss`.
 *
 * Hooked banks nothing: it changes the rival's play at the table. The total may be negative;
 * `recordHand` keeps the table's total from going below 0.
 */
export function handBanking(
  run: Pick<LongGameRun, "boss" | "loadout" | "heroStack">,
  hand: LongGameHand,
): LongGameBanking {
  const picks = LONG_GAME_RULES.picks;
  const lost = hand.end === "showdown" && !hand.won;
  const banks = hand.end === "showdown" && hand.won && keepsBossRule(hand, run.boss?.rule ?? null);
  const word = banks ? hand.score - hand.stonePoints - hand.glassPoints : 0;
  const steps: LongGameBankStep[] = [{ kind: "word", points: word }];
  const add = (pick: LongGamePickId, points: number) => {
    if (points !== 0) steps.push({ kind: "pick", pick: pick as RunPickId, points });
  };
  let multiplied = word;
  if (run.loadout.includes("glass") && banks) {
    add("glass", hand.glassPoints);
    multiplied += hand.glassPoints;
  }
  for (const pick of run.loadout) {
    const factor =
      pick === "devils_bet" ? picks.devilsBetMultiplier : pick === "blind_river" ? picks.blindRiverMultiplier : 1;
    if (!banks || factor === 1) continue;
    add(pick, multiplied * (factor - 1));
    multiplied *= factor;
  }
  for (const pick of run.loadout) {
    add(
      pick,
      pick === "stone" ? (banks ? hand.stonePoints : 0)
      : pick === "pocket_bonus" ? (banks && hand.privateTilesUsed >= 2 ? picks.pocketBonus : 0)
      : pick === "insurance" ? (lost ? Math.floor(hand.score / picks.insuranceDivisor) : 0)
      : pick === "cash_in" ? Math.floor(Math.max(0, hand.heroStack - run.heroStack) / picks.cashInChipsPerPoint)
      : pick === "devils_bet" ? (lost ? -picks.devilsBetLoss : 0)
      : 0,
    );
  }
  return { steps, total: steps.reduce((sum, step) => sum + step.points, 0) };
}

export interface RecordedLongGameHand {
  readonly run: LongGameRun;
  /** What the table's total changed by: the steps' sum, less any loss the floor of 0 absorbed. */
  readonly banked: number;
  /** How `banked` came about, for the app to show: the word, then each pick that triggered. */
  readonly steps: readonly LongGameBankStep[];
  /** The hand reached the target: the run moves to the draft. */
  readonly cleared: boolean;
  /** This clear was the first boss table's: the run is won from here. */
  readonly wonNow: boolean;
  /** Glass shattered on this hand and left the loadout. */
  readonly shattered: boolean;
}

/**
 * Records a finished hand: it uses one of the table's hands and banks per `handBanking`. The
 * target reached clears the table, hands left or not. Otherwise a busted hero, or the last hand
 * used below the target, ends the run.
 *
 * The table's total never goes below 0. A held Glass whose tile the hand played may shatter
 * (`glassShatters`), leaving the loadout before any draft opens, so a later draft may offer it again.
 *
 * A clear opens the next draft.
 *
 * @throws {RangeError} When the run is not playing a table, or a draft is open.
 */
export function recordHand(run: LongGameRun, hand: LongGameHand): RecordedLongGameHand {
  if (run.status !== "playing") throw new RangeError(`No hand to record while the run is ${run.status}.`);
  assertNoDraft(run, "a hand");
  const { steps, total } = handBanking(run, hand);
  const shattered = run.loadout.includes("glass") && hand.glassPlayed && glassShatters(run.seed, handIndex(run));
  const banked = Math.max(0, run.banked + total) - run.banked;
  const next = {
    ...run,
    banked: run.banked + banked,
    loadout: shattered ? run.loadout.filter((pick) => pick !== "glass") : run.loadout,
    handsUsed: run.handsUsed + 1,
    heroStack: hand.heroStack,
    rivalStack: hand.rivalStack,
  };
  if (next.banked >= next.target) {
    const wonNow = !run.won && run.table === LONG_GAME_RULES.bossEvery;
    const drafting = { ...next, ...openDraft(next), status: "drafting" as const, won: run.won || wonNow };
    return { run: drafting, banked, steps, cleared: true, wonNow, shattered };
  }
  const reason: LongGameEndReason | null =
    next.heroStack <= 0 ? "busted" : next.handsUsed >= LONG_GAME_RULES.handsPerTable ? "out-of-hands" : null;
  const status = reason === null ? "playing" : "ended";
  return {
    run: { ...next, status, end: reason === null ? null : { reason, table: run.table } },
    banked,
    steps,
    cleared: false,
    wonNow: false,
    shattered,
  };
}

/**
 * Leaves a cleared table for the next one, with both stacks refilled and the loadout kept.
 *
 * @throws {RangeError} When no table has just been cleared, or its draft is still open.
 */
export function nextTable(run: LongGameRun): LongGameRun {
  if (run.status !== "drafting") throw new RangeError(`No cleared table to leave while the run is ${run.status}.`);
  assertNoDraft(run, "the next table");
  return { ...run, ...freshTable(run.seed, run.table + 1), status: "playing" };
}
