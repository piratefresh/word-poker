import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { decideBotWord, decideOfflineMove } from "../src/bot/bot";
import {
  LONG_GAME_RULES,
  bankedPoints,
  handOutcome,
  handSetup,
  nextTable,
  recordHand,
  startRun,
  tableTarget,
  type LongGameHand,
  type LongGameRun,
} from "../src/long-game/run";
import { reduce, startHand } from "../src/table/offline";
import { loadDictionary } from "../src/words/dictionary";

const START = LONG_GAME_RULES.startingStack;
const hand = (over: Partial<LongGameHand>): LongGameHand => ({
  end: "showdown",
  won: true,
  score: 0,
  heroStack: START,
  rivalStack: START,
  ...over,
});
const WIN = (score: number, heroStack = START + 100, rivalStack = START - 100) =>
  hand({ score, heroStack, rivalStack });
const LOSS = (score: number) => hand({ won: false, score, heroStack: START - 100, rivalStack: START + 100 });

/** Clears the run's current table with one big showdown win and moves on. */
function clear(run: LongGameRun): LongGameRun {
  return nextTable(recordHand(run, WIN(run.target)).run);
}

describe("Long Game banking", () => {
  it("banks the word score of a showdown win only", () => {
    assert.equal(bankedPoints(WIN(12)), 12);
    assert.equal(bankedPoints(LOSS(30)), 0);
    assert.equal(bankedPoints(hand({ end: "rival-folded", won: true, score: 0, heroStack: START + 30 })), 0);
    assert.equal(bankedPoints(hand({ end: "hero-folded", won: false, score: 0, heroStack: START - 20 })), 0);
  });

  it("uses a hand for every ending and adds what banks to the total", () => {
    let run = startRun(1);
    for (const [outcome, total] of [
      [hand({ end: "rival-folded", heroStack: START + 30, rivalStack: START - 30 }), 0],
      [WIN(9), 9],
    ] as const) {
      run = recordHand(run, outcome).run;
      assert.equal(run.banked, total);
    }
    assert.equal(run.handsUsed, 2);
    assert.equal(run.status, "playing");
  });
});

describe("Long Game tables", () => {
  it("starts at table 1 on full stacks with the first target", () => {
    const run = startRun(42);
    assert.deepEqual(
      [run.table, run.target, run.banked, run.handsUsed, run.heroStack, run.rivalStack, run.status, run.won],
      [1, 20, 0, 0, START, START, "playing", false],
    );
  });

  it("follows the config targets, then a rising curve", () => {
    assert.deepEqual([1, 2, 3].map(tableTarget), [20, 25, 30]);
    const endless = [4, 5, 6, 7, 8, 9, 10].map(tableTarget);
    const steps = endless.map((target, i) => target - (endless[i - 1] ?? 30));
    assert.ok(steps.every((step, i) => step > 0 && step >= (steps[i - 1] ?? 0)), `steps ${steps}`);
    assert.throws(() => tableTarget(0), RangeError);
  });

  it("clears the table the moment the total reaches the target, hands left or not", () => {
    const recorded = recordHand(startRun(1), WIN(20));
    assert.equal(recorded.cleared, true);
    assert.equal(recorded.run.status, "drafting");
    assert.equal(recorded.run.handsUsed, 1);
  });

  it("carries chips between hands and refills both stacks at the next table", () => {
    let run = recordHand(startRun(1), WIN(5, 1300, 700)).run;
    assert.deepEqual(handSetup(run).stacks.map((seat) => seat.stack), [1300, 700]);
    run = nextTable(recordHand(run, WIN(15, 1500, 500)).run);
    assert.deepEqual([run.table, run.banked, run.handsUsed, run.heroStack, run.rivalStack], [2, 0, 0, START, START]);
  });

  it("refills a busted rival for the table's next hand", () => {
    const run = recordHand(startRun(1), WIN(5, 2 * START, 0)).run;
    assert.equal(run.status, "playing");
    assert.deepEqual(handSetup(run).stacks.map((seat) => seat.stack), [2 * START, START]);
  });

  it("ends the run when the hero busts", () => {
    const recorded = recordHand(startRun(1), hand({ won: false, score: 10, heroStack: 0, rivalStack: 2 * START }));
    assert.equal(recorded.run.status, "ended");
    assert.deepEqual(recorded.run.end, { reason: "busted", table: 1 });
    assert.throws(() => handSetup(recorded.run), RangeError);
    assert.throws(() => recordHand(recorded.run, WIN(30)), RangeError);
  });

  it("ends the run when the hands run out below the target", () => {
    let run = startRun(1);
    for (let i = 0; i < LONG_GAME_RULES.handsPerTable; i += 1) run = recordHand(run, WIN(6)).run;
    assert.equal(run.banked, 18);
    assert.deepEqual([run.status, run.end], ["ended", { reason: "out-of-hands", table: 1 }]);
  });

  it("wins the run at the first boss table and keeps going past it", () => {
    let run = clear(clear(startRun(1)));
    assert.equal(run.table, 3);
    const recorded = recordHand(run, WIN(run.target));
    assert.deepEqual([recorded.cleared, recorded.wonNow, recorded.run.won], [true, true, true]);
    run = nextTable(recorded.run);
    assert.deepEqual([run.table, run.target, run.won, run.status], [4, tableTarget(4), true, "playing"]);
    const later = recordHand(clear(clear(run)), WIN(tableTarget(6)));
    assert.equal(later.wonNow, false);
  });

  it("only leaves a cleared table", () => {
    assert.throws(() => nextTable(startRun(1)), RangeError);
  });

  it("survives a JSON round trip", () => {
    const run = recordHand(startRun(7), WIN(4, 1200, 800)).run;
    assert.deepEqual(JSON.parse(JSON.stringify(run)), run);
  });
});

describe("Long Game seeds", () => {
  it("deals every hand of a run from its own seed, the same for the same run seed", () => {
    const seeds = (seed: number) => {
      const out: number[] = [];
      let run = startRun(seed);
      for (let table = 0; table < 3; table += 1) {
        for (let h = 0; h < LONG_GAME_RULES.handsPerTable; h += 1) {
          out.push(handSetup(run).seed);
          run = recordHand(run, WIN(h === LONG_GAME_RULES.handsPerTable - 1 ? run.target : 0)).run;
        }
        run = nextTable(run);
      }
      return out;
    };
    assert.deepEqual(seeds(99), seeds(99));
    assert.equal(new Set(seeds(99)).size, 9);
    assert.notDeepEqual(seeds(99), seeds(100));
  });

  it("alternates the button hand by hand", () => {
    let run = startRun(1);
    const buttons: number[] = [];
    for (let i = 0; i < LONG_GAME_RULES.handsPerTable; i += 1) {
      buttons.push(handSetup(run).dealerSeat);
      run = recordHand(run, WIN(1)).run;
    }
    assert.deepEqual(buttons, [0, 1, 0]);
  });

  it("plays the same run from the same seed on the offline table", async () => {
    const dictionary = await loadDictionary();
    const playRun = (seed: number) => {
      let run = startRun(seed);
      const outcomes: LongGameHand[] = [];
      while (run.status === "playing" && outcomes.length < 6) {
        let state = startHand({ ...handSetup(run), nowMs: 0, dictionary });
        for (let step = 0; state.phase !== "payout"; step += 1) {
          assert.ok(step < 300);
          if (state.wordWindow?.status === "open") {
            for (const slot of state.wordWindow.slots) {
              const submission = state.wordWindow?.status === "open" ? decideBotWord(state, slot.seat) : null;
              if (submission) state = reduce(state, { type: "confirmWord", playerId: slot.playerId, submission }, 0);
            }
            if (state.wordWindow?.status === "open") state = reduce(state, { type: "timeoutWords" }, state.endsAtMs);
            continue;
          }
          const actor = state.toActIndex === null ? undefined : state.seats[state.toActIndex];
          assert.ok(actor);
          state = reduce(state, decideOfflineMove(state, actor.id), 0);
        }
        const outcome = handOutcome(state);
        outcomes.push(outcome);
        const recorded = recordHand(run, outcome);
        run = recorded.run.status === "drafting" ? nextTable(recorded.run) : recorded.run;
      }
      return { run, outcomes };
    };
    const first = playRun(2026);
    assert.deepEqual(playRun(2026), first);
    assert.ok(first.outcomes.length > 0);
    for (const outcome of first.outcomes) {
      if (outcome.end !== "showdown") assert.equal(outcome.score, 0);
    }
  });
});
