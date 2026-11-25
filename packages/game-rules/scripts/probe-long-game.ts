/**
 * Samples The Long Game's proposed table (STO-1142): heads-up, three hands, a point target. Prints
 * the score distribution and the clear rate per target under each banking rule, for a hero that
 * bets like the stock bot and one that only checks and calls, then against each boss.
 *
 * Run: pnpm --filter @wordpoker/game-rules exec tsx scripts/probe-long-game.ts [firstSeed] [tables]
 */
import assert from "node:assert/strict";

import type { OfflineAction } from "@wordpoker/contracts";
import { decideBotWord, decideOfflineMove } from "../src/bot/bot";
import type { BossId } from "../src/bot/boss";
import { topWords, type BotWord } from "../src/bot/bot-word";
import { bettingBounds } from "../src/money/betting";
import { loadDictionary } from "../src/words/dictionary";
import { availableTiles, reduce, startHand } from "../src/table/offline";

const firstSeed = Number(process.argv[2] ?? 50_000);
const tables = Number(process.argv[3] ?? 2000);
assert.ok(Number.isSafeInteger(firstSeed) && Number.isSafeInteger(tables) && tables > 0);
const dictionary = await loadDictionary();
const HERO = "hero";
const RIVAL = "rival";
const START = 1000;
const TARGETS = [15, 20, 25, 30, 36, 40, 45, 50, 60, 70];
const BUDGET = 3;
const POCKET_BONUS = 4;
/** Held Back: what each private tile left out of a winning word banks. */
const HELD_BACK = 3;
/** Stone: the flat points a private tile banks once it is turned to stone (no letter). */
const STONE = 5;
/** Cash In: chips won per table point. */
const CASH_IN_RATES = [20, 40] as const;

/** `bot` bets like the stock CPU; `station` only checks and calls, so it never folds a rival out. */
type Policy = "bot" | "station";

interface Hand {
  kind: "hero-folded" | "rival-folded" | "showdown";
  won: boolean;
  /** The hero's showdown word score; 0 with no showdown. */
  score: number;
  /** Private tiles in the hero's showdown word. */
  priv: number;
  /** The best word on the full seven tiles, whatever the hand came to. */
  potential: number;
  potentialPriv: number;
  /** The best word using exactly 0, 1 and 2 private tiles; 0 when there is none. */
  bestByPriv: readonly [number, number, number];
  /** The best word with each private tile left out of the rack: what is left once it turns to stone. */
  bestWithout: readonly [number, number];
  /** The rival's showdown word score; 0 with no showdown. */
  rivalScore: number;
  /** Chips the hero won (or lost) on the hand. */
  net: number;
  heroStack: number;
  rivalStack: number;
}

interface Table {
  policy: Policy;
  boss?: BossId;
  /** Hooked: the rival cannot fold once the flop is out. */
  hooked?: boolean;
}

function playHand(seed: number, { policy, boss, hooked }: Table, stacks: readonly [number, number], dealerSeat: number): Hand {
  let state = startHand({
    seed, players: [HERO, RIVAL], nowMs: 0, dictionary, dealerSeat,
    stacks: [{ playerId: HERO, stack: stacks[0] }, { playerId: RIVAL, stack: stacks[1] }],
    ...(boss ? { bosses: { [RIVAL]: boss } } : {}),
  });
  const hero = state.seats[0];
  assert.ok(hero);
  const privIds = new Set(hero.privateTiles.map((tile) => tile.id));
  const privCount = (word: BotWord) => word.submission.plays.filter((play) => privIds.has(play.tileId)).length;
  const all = topWords({ available: [...hero.privateTiles, ...state.community], dictionary }, Number.MAX_SAFE_INTEGER);
  const potential = all[0]?.score ?? 0;
  const potentialPriv = Math.max(0, ...all.filter((word) => word.score === potential).map(privCount));
  const bestWith = (k: number) => all.find((word) => privCount(word) === k)?.score ?? 0;
  const bestLeaving = (index: number) => {
    const out = hero.privateTiles[index]?.id;
    return all.find((word) => word.submission.plays.every((play) => play.tileId !== out))?.score ?? 0;
  };

  let heroFolded = false;
  let heroWord: BotWord | null = null;
  for (let step = 0; state.phase !== "payout"; step += 1) {
    assert.ok(step < 300, `seed ${seed} did not terminate`);
    if (state.wordWindow?.status === "open") {
      for (const slot of state.wordWindow.slots) {
        if (state.wordWindow?.status !== "open") break;
        if (slot.playerId === HERO) {
          // The hero plays for the target: among its best-scoring words, the one using more private tiles.
          const words = topWords({ available: availableTiles(state, slot.seat), dictionary }, Number.MAX_SAFE_INTEGER);
          heroWord = words.filter((word) => word.score === words[0]?.score).sort((a, b) => privCount(b) - privCount(a))[0] ?? null;
          if (heroWord) state = reduce(state, { type: "confirmWord", playerId: HERO, submission: heroWord.submission }, 0);
        } else {
          const submission = decideBotWord(state, slot.seat);
          if (submission) state = reduce(state, { type: "confirmWord", playerId: slot.playerId, submission }, 0);
        }
      }
      if (state.wordWindow?.status === "open") state = reduce(state, { type: "timeoutWords" }, state.endsAtMs);
      continue;
    }
    const seat = state.toActIndex;
    const actor = seat === null ? undefined : state.seats[seat];
    assert.ok(seat !== null && actor && state.betting);
    let action: OfflineAction;
    if (actor.id === HERO && policy === "station") {
      const bounds = bettingBounds(state.seats, state.betting, seat, state.stakes.bigBlind);
      action = bounds?.canCheck ? { type: "check", playerId: HERO } : { type: "call", playerId: HERO };
    } else {
      action = decideOfflineMove(state, actor.id);
    }
    if (hooked && actor.id === RIVAL && action.type === "fold" && state.phase !== "preflop") {
      const bounds = bettingBounds(state.seats, state.betting, seat, state.stakes.bigBlind);
      action = bounds?.canCheck ? { type: "check", playerId: RIVAL } : { type: "call", playerId: RIVAL };
    }
    if (actor.id === HERO && action.type === "fold") heroFolded = true;
    state = reduce(state, action, 0);
  }
  const result = state.result;
  assert.ok(result);
  const showdown = result.standings.length > 0;
  const standing = result.standings.find((entry) => entry.playerId === HERO);
  const score = showdown ? (standing?.score ?? 0) : 0;
  return {
    kind: heroFolded ? "hero-folded" : showdown ? "showdown" : "rival-folded",
    won: showdown ? standing?.place === 1 : result.winner === HERO,
    score,
    priv: heroWord !== null && score > 0 ? privCount(heroWord) : 0,
    potential, potentialPriv,
    bestByPriv: [bestWith(0), bestWith(1), bestWith(2)],
    bestWithout: [bestLeaving(0), bestLeaving(1)],
    rivalScore: showdown ? (result.standings.find((entry) => entry.playerId === RIVAL)?.score ?? 0) : 0,
    net: (state.seats[0]?.stack ?? 0) - stacks[0],
    heroStack: state.seats[0]?.stack ?? 0,
    rivalStack: state.seats[1]?.stack ?? 0,
  };
}

/**
 * What a showdown banks when the hero plays a word worth `value` instead of its best one: the pick
 * that pays for a weaker word can also lose the showdown. The chips that loss would cost are not
 * replayed.
 */
function banks(hand: Hand, value: number, bonus: number): number {
  if (hand.kind !== "showdown" || value === 0) return 0;
  const wins = value === hand.score ? hand.won : value > hand.rivalScore;
  return wins ? value + bonus : 0;
}

/** The best of the hero's options under a pick that pays `bonus(k)` for a word using `k` private tiles. */
function byPrivateTiles(hand: Hand, bonus: (k: number) => number): number {
  const options = hand.bestByPriv.map((value, k) => ({ value, bonus: bonus(k) })).filter((option) => option.value > 0);
  const pick = options.sort((a, b) => b.value + b.bonus - (a.value + a.bonus))[0];
  return pick === undefined ? 0 : banks(hand, pick.value, pick.bonus);
}

/** What each banking rule adds to the table's target for one hand. */
const RULES = {
  /** The ticket's rule: a showdown win banks its score. */
  winsOnly: (hand: Hand) => banks(hand, hand.score, 0),
  /** The alternative: any valid showdown word banks its score. */
  anyWord: (hand: Hand) => hand.score,
  /** The proposed boss rule: only wins using at least one private tile count. */
  bossRule: (hand: Hand) => (hand.priv >= 1 ? banks(hand, hand.score, 0) : 0),
  /** Pocket Bonus: a winning word using both private tiles banks extra. */
  pocketBonus: (hand: Hand) => byPrivateTiles(hand, (k) => (k === 2 ? POCKET_BONUS : 0)),
  /** Held Back: each private tile left out of a winning word banks extra. */
  heldBack: (hand: Hand) => byPrivateTiles(hand, (k) => (2 - k) * HELD_BACK),
  /** Insurance: a lost showdown still banks half the word (the chip fee is not charged here). */
  insurance: (hand: Hand) => (hand.kind !== "showdown" ? 0 : hand.won ? hand.score : Math.floor(hand.score / 2)),
  /** Stone: one private tile may turn to stone, with the whole board in view (so an upper bound). */
  stone: (hand: Hand) => Math.max(banks(hand, hand.score, 0), ...hand.bestWithout.map((value) => banks(hand, value, STONE))),
  /** Cash In: chips won, fold-outs included, bank as points on top of wins-only. */
  cashIn20: (hand: Hand) => banks(hand, hand.score, 0) + Math.floor(Math.max(0, hand.net) / CASH_IN_RATES[0]),
  cashIn40: (hand: Hand) => banks(hand, hand.score, 0) + Math.floor(Math.max(0, hand.net) / CASH_IN_RATES[1]),
} as const;
type Rule = keyof typeof RULES;
const RULE_NAMES = Object.keys(RULES) as Rule[];

const pct = (n: number, d: number) => `${((100 * n) / Math.max(1, d)).toFixed(1)}%`;
const quant = (values: readonly number[], p: number) =>
  [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))] ?? 0;
const mean = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / Math.max(1, values.length);
const dist = (values: readonly number[]) =>
  `mean ${mean(values).toFixed(1)} | p10 ${quant(values, 0.1)} p25 ${quant(values, 0.25)} p50 ${quant(values, 0.5)} p75 ${quant(values, 0.75)} p90 ${quant(values, 0.9)} max ${quant(values, 1)}`;

function run(label: string, table: Table, n = tables): void {
  const hands: Hand[] = [];
  /** Per rule, per table: the running total after each hand of the budget. */
  const running = new Map<Rule, number[][]>(RULE_NAMES.map((rule) => [rule, []]));
  let busts = 0;
  for (let t = 0; t < n; t += 1) {
    let stacks: readonly [number, number] = [START, START];
    const totals = new Map<Rule, number>(RULE_NAMES.map((rule) => [rule, 0]));
    const track = new Map<Rule, number[]>(RULE_NAMES.map((rule) => [rule, []]));
    let bust = false;
    for (let h = 0; h < BUDGET; h += 1) {
      if (!bust) {
        const hand = playHand(firstSeed + t * 7 + h, table, stacks, h % 2);
        hands.push(hand);
        for (const rule of RULE_NAMES) totals.set(rule, (totals.get(rule) ?? 0) + RULES[rule](hand));
        // A busted rival is refilled for the next hand; a busted hero ends the run.
        stacks = [hand.heroStack, hand.rivalStack || START];
        bust = hand.heroStack <= 0;
      }
      for (const rule of RULE_NAMES) track.get(rule)?.push(totals.get(rule) ?? 0);
    }
    if (bust) busts += 1;
    for (const rule of RULE_NAMES) running.get(rule)?.push(track.get(rule) ?? []);
  }
  const count = (kind: Hand["kind"]) => hands.filter((hand) => hand.kind === kind).length;
  const showdowns = hands.filter((hand) => hand.kind === "showdown");
  const wins = showdowns.filter((hand) => hand.won);
  const privShare = (k: number) => pct(hands.filter((hand) => hand.potentialPriv === k).length, hands.length);
  console.log(`\n=== ${label} (${n} tables, ${hands.length} hands) ===`);
  console.log(`hand ends: hero folds ${pct(count("hero-folded"), hands.length)} | rival folds ${pct(count("rival-folded"), hands.length)} | showdown ${pct(showdowns.length, hands.length)} (hero wins ${pct(wins.length, showdowns.length)} of them)`);
  console.log(`hands that bank points (wins-only): ${pct(wins.length, hands.length)}; hero busts within the table: ${pct(busts, n)}`);
  console.log(`best word on full 7 tiles:   ${dist(hands.map((hand) => hand.potential))}`);
  console.log(`score at showdown (all):     ${dist(showdowns.map((hand) => hand.score))}`);
  console.log(`score at showdown (wins):    ${dist(wins.map((hand) => hand.score))}`);
  console.log(`best word uses private tiles: 0 → ${privShare(0)}, 1 → ${privShare(1)}, 2 → ${privShare(2)}`);
  console.log(`chips won on a winning hand: ${dist(hands.filter((hand) => hand.net > 0).map((hand) => hand.net))}`);
  for (const rule of RULE_NAMES) {
    const banked = (running.get(rule) ?? []).map((row) => row[BUDGET - 1] ?? 0);
    console.log(`banked after ${BUDGET} hands [${rule}]: ${dist(banked)}`);
    console.log(`  clear rate by target: ${TARGETS.map((target) => `${target}:${pct(banked.filter((b) => b >= target).length, n)}`).join("  ")}`);
  }
}

run("regular rival, hero = stock bot policy", { policy: "bot" });
run("regular rival, hero = stock bot policy, Hooked", { policy: "bot", hooked: true });
run("regular rival, hero = never folds (check/call)", { policy: "station" });
for (const boss of ["professor", "vowel-vinny", "hustler", "lady-q"] as const) {
  run(`boss ${boss}, hero = never folds`, { policy: "station", boss }, Math.round(tables / 2));
}
