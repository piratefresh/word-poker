/**
 * Run: node --import tsx packages/game-rules/scripts/simulate-knockout.ts [games] [firstSeed]
 *
 * How long does a 4-seat Knockout Sit & Go (formats §41) last? Plays `games` seeded 4-CPU games
 * per schedule, Classic and Wild, driving the CPUs one step at a time like the room's
 * `HostedSeats.nextMove` (850 ms beats on a fake clock; a deadline nobody beats is settled by its
 * timeout action, as `GameRoom.onTick` does). Prints hands per game and minutes at 1.0/1.5/2.0
 * min per hand. Every seat counts as "human" so CPUs play to the last seat. CPUs are looser than
 * people, so real games likely run somewhat longer.
 */
import assert from "node:assert/strict";

import type { OfflineAction, PlayerId } from "@wordpoker/contracts";
import { chooseBotPower, decideBotPowerUse } from "../src/bot/bot-power";
import { decideBotWord, decideOfflineMove } from "../src/bot/bot";
import { loadDictionary } from "../src/words/dictionary";
import { reduce, startHand, type OfflineState } from "../src/table/offline";
import {
  KNOCKOUT_STARTING_STACK, knockOutAfterHand, knockoutBlinds, knockoutOver, type KnockoutPlaces,
} from "../src/table/knockout";

type Blinds = (hand: number) => { smallBlind: number; bigBlind: number };
const games = Number(process.argv[2] ?? 200);
const firstSeed = Number(process.argv[3] ?? 41_000);
assert.ok(Number.isSafeInteger(games) && games > 0 && Number.isSafeInteger(firstSeed));
const dictionary = await loadDictionary();
const SEATS: PlayerId[] = ["cpu:1", "cpu:2", "cpu:3", "cpu:4"];
const BEAT_MS = 850;

/** A schedule like `knockoutBlinds`: `levels` then doubling the last, every `perLevel` hands. */
function schedule(perLevel: number, levels: readonly (readonly [number, number])[]): Blinds {
  return (hand) => {
    const level = Math.floor((Math.max(1, hand) - 1) / perLevel);
    const [small, big] = levels[Math.min(level, levels.length - 1)]!;
    const doubling = 2 ** Math.max(0, level - levels.length + 1);
    return { smallBlind: small * doubling, bigBlind: big * doubling };
  };
}
const SPEC = [[10, 20], [25, 50], [50, 100], [100, 200], [200, 400]] as const;
const STEEP = [[10, 20], [30, 60], [75, 150], [150, 300], [300, 600]] as const;
for (let hand = 1; hand <= 40; hand++) assert.deepEqual(schedule(4, SPEC)(hand), knockoutBlinds(hand));
const SCHEDULES: [string, Blinds][] = [
  ["§41 spec (4 hands/level)", knockoutBlinds],
  ["spec, 3 hands/level", schedule(3, SPEC)],
  ["spec, 5 hands/level", schedule(5, SPEC)],
  ["steep 10/20,30/60,75/150… (4/level)", schedule(4, STEEP)],
  ["steep, 3 hands/level", schedule(3, STEEP)],
];

/** One CPU beat, the same policy as `HostedSeats.nextMove`; null when no CPU can move. */
function nextMove(game: OfflineState, now: number): OfflineAction | null {
  const draw = game.powers?.draw;
  if (draw?.status === "open") {
    if (now >= draw.endsAtMs) return null;
    const slot = draw.slots.find((item) => item.picked === null);
    return slot ? { type: "pickPower", playerId: slot.playerId, powerUpId: chooseBotPower(game, slot.playerId) } : null;
  }
  if (now >= game.endsAtMs) return null;
  if (game.wordWindow?.status === "open") {
    for (const slot of game.wordWindow.slots) {
      if (slot.status !== "drafting") continue;
      const use = decideBotPowerUse(game, slot.playerId, now);
      if (use) return { type: "usePowerUp", playerId: slot.playerId, ...use };
      const submission = decideBotWord(game, slot.seat);
      if (submission) return { type: "confirmWord", playerId: slot.playerId, submission };
    }
    return null;
  }
  const actor = game.toActIndex === null ? undefined : game.seats[game.toActIndex];
  if (!actor || !game.betting) return null;
  const use = decideBotPowerUse(game, actor.id, now);
  return use ? { type: "usePowerUp", playerId: actor.id, ...use } : decideOfflineMove(game, actor.id);
}

/** Plays one hand to its payout on the fake clock, settling deadlines as the room's tick does. */
function playHand(state: OfflineState, clock: { now: number }): OfflineState {
  for (let step = 0; state.phase !== "payout"; step++) {
    assert.ok(step < 500, `hand ${state.seed} did not terminate`);
    clock.now += BEAT_MS;
    const move = nextMove(state, clock.now);
    if (move) { state = reduce(state, move, clock.now); continue; }
    const deadline = state.powers?.draw.status === "open" ? state.powers.draw.endsAtMs : state.endsAtMs;
    clock.now = Math.max(clock.now, deadline);
    state = reduce(state, {
      type: state.powers?.draw.status === "open" ? "timeoutPowerDraw"
        : state.wordWindow?.status === "open" ? "timeoutWords" : "timeoutTurn",
    }, clock.now);
  }
  return state;
}

function playGame(seed: number, blinds: Blinds, wild: boolean): { hands: number; ms: number } {
  const clock = { now: 0 };
  const stacksOf = (game: OfflineState) => Object.fromEntries(game.seats.map((seat) => [seat.id, seat.stack]));
  let places: KnockoutPlaces = {};
  let state = startHand({
    seed, players: SEATS, nowMs: 0, dictionary,
    stacks: SEATS.map((playerId) => ({ playerId, stack: KNOCKOUT_STARTING_STACK })),
    stakes: { ...blinds(1), startingStack: KNOCKOUT_STARTING_STACK },
    ...(wild ? { powerUps: { deal: "choose3" as const } } : {}),
  });
  for (let hands = 1; ; hands++) {
    assert.ok(hands < 1_000, `game ${seed} did not end`);
    const start = stacksOf(state);
    state = playHand(state, clock);
    places = knockOutAfterHand(places, SEATS, start, stacksOf(state));
    if (knockoutOver(places, SEATS, () => true)) return { hands, ms: clock.now };
    // A busted seat keeps its place with no chips, which `deal` sits out (STO-1110).
    state = reduce(state, { type: "deal", stakes: blinds(hands + 1) }, clock.now);
  }
}

const pct = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]!;
const row = (values: number[]) => {
  const s = [...values].sort((a, b) => a - b);
  return [s[0]!, pct(s, 0.25), pct(s, 0.5), pct(s, 0.75), pct(s, 0.9), s[s.length - 1]!];
};
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1)).padStart(5);
console.log(`${games} games per row, seeds ${firstSeed}…; cols: min p25 med p75 p90 max`);
for (const [name, blinds] of SCHEDULES) {
  for (const wild of [false, true]) {
    const results = Array.from({ length: games }, (_, g) => playGame(firstSeed + g * 7_919, blinds, wild));
    const hands = row(results.map((r) => r.hands));
    const cpuMin = row(results.map((r) => r.ms / 60_000));
    const inRange = results.filter((r) => r.hands * 1.5 >= 15 && r.hands * 1.5 <= 30).length;
    console.log(`\n${name} — ${wild ? "Wild" : "Classic"}`);
    console.log(`  hands           ${hands.map(fmt).join(" ")}`);
    for (const per of [1, 1.5, 2]) console.log(`  min @${per.toFixed(1)}/hand   ${hands.map((h) => fmt(h * per)).join(" ")}`);
    console.log(`  CPU-paced min   ${cpuMin.map(fmt).join(" ")}   (fake clock, 850 ms beats + timeouts)`);
    console.log(`  15–30 min @1.5  ${Math.round((100 * inRange) / games)}% of games`);
  }
}
