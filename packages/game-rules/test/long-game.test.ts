import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { decideBotWord, decideOfflineMove } from "../src/bot/bot";
import { POWER_UP_IDS, RUN_PICK_IDS, RUN_PICKS } from "@wordpoker/contracts";

import {
  LONG_GAME_PICK_POOL,
  LONG_GAME_RULES,
  bankedPoints,
  draftOffers,
  handOutcome,
  handSetup,
  isBossTable,
  nextTable,
  passDraft,
  recordHand,
  startRun,
  tableBoss,
  tableTarget,
  takePick,
  type LongGameHand,
  type LongGameRun,
} from "../src/long-game/run";
import { BOSS_IDS, bossTells } from "../src/bot/boss";
import { reduce, startHand } from "../src/table/offline";
import { loadDictionary } from "../src/words/dictionary";

const START = LONG_GAME_RULES.startingStack;
const hand = (over: Partial<LongGameHand>): LongGameHand => ({
  end: "showdown",
  won: true,
  score: 0,
  privateTilesUsed: 0,
  heroStack: START,
  rivalStack: START,
  ...over,
});
/** A showdown win whose word used both private tiles, so it banks at a boss table too. */
const WIN = (score: number, heroStack = START + 100, rivalStack = START - 100) =>
  hand({ score, privateTilesUsed: 2, heroStack, rivalStack });
const LOSS = (score: number) => hand({ won: false, score, heroStack: START - 100, rivalStack: START + 100 });

/** A new run with its opening draft passed: ready to deal table 1. */
const start = (seed: number): LongGameRun => passDraft(startRun(seed));

/** Clears the run's current table with one big showdown win, passes the draft and moves on. */
function clear(run: LongGameRun): LongGameRun {
  return nextTable(passDraft(recordHand(run, WIN(run.target)).run));
}

describe("Long Game banking", () => {
  it("banks the word score of a showdown win only", () => {
    assert.equal(bankedPoints(WIN(12)), 12);
    assert.equal(bankedPoints(LOSS(30)), 0);
    assert.equal(bankedPoints(hand({ end: "rival-folded", won: true, score: 0, heroStack: START + 30 })), 0);
    assert.equal(bankedPoints(hand({ end: "hero-folded", won: false, score: 0, heroStack: START - 20 })), 0);
  });

  it("uses a hand for every ending and adds what banks to the total", () => {
    let run = start(1);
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
    const run = start(42);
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
    const recorded = recordHand(start(1), WIN(20));
    assert.equal(recorded.cleared, true);
    assert.equal(recorded.run.status, "drafting");
    assert.equal(recorded.run.handsUsed, 1);
  });

  it("carries chips between hands and refills both stacks at the next table", () => {
    let run = recordHand(start(1), WIN(5, 1300, 700)).run;
    assert.deepEqual(handSetup(run).stacks.map((seat) => seat.stack), [1300, 700]);
    run = nextTable(passDraft(recordHand(run, WIN(15, 1500, 500)).run));
    assert.deepEqual([run.table, run.banked, run.handsUsed, run.heroStack, run.rivalStack], [2, 0, 0, START, START]);
  });

  it("refills a busted rival for the table's next hand", () => {
    const run = recordHand(start(1), WIN(5, 2 * START, 0)).run;
    assert.equal(run.status, "playing");
    assert.deepEqual(handSetup(run).stacks.map((seat) => seat.stack), [2 * START, START]);
  });

  it("ends the run when the hero busts", () => {
    const recorded = recordHand(start(1), hand({ won: false, score: 10, heroStack: 0, rivalStack: 2 * START }));
    assert.equal(recorded.run.status, "ended");
    assert.deepEqual(recorded.run.end, { reason: "busted", table: 1 });
    assert.throws(() => handSetup(recorded.run), RangeError);
    assert.throws(() => recordHand(recorded.run, WIN(30)), RangeError);
  });

  it("ends the run when the hands run out below the target", () => {
    let run = start(1);
    for (let i = 0; i < LONG_GAME_RULES.handsPerTable; i += 1) run = recordHand(run, WIN(6)).run;
    assert.equal(run.banked, 18);
    assert.deepEqual([run.status, run.end], ["ended", { reason: "out-of-hands", table: 1 }]);
  });

  it("wins the run at the first boss table and keeps going past it", () => {
    let run = clear(clear(start(1)));
    assert.equal(run.table, 3);
    const recorded = recordHand(run, WIN(run.target));
    assert.deepEqual([recorded.cleared, recorded.wonNow, recorded.run.won], [true, true, true]);
    run = nextTable(passDraft(recorded.run));
    assert.deepEqual([run.table, run.target, run.won, run.status], [4, tableTarget(4), true, "playing"]);
    const later = recordHand(clear(clear(run)), WIN(tableTarget(6)));
    assert.equal(later.wonNow, false);
  });

  it("only leaves a cleared table", () => {
    assert.throws(() => nextTable(start(1)), RangeError);
  });

  it("survives a JSON round trip", () => {
    const run = recordHand(start(7), WIN(4, 1200, 800)).run;
    assert.deepEqual(JSON.parse(JSON.stringify(run)), run);
  });
});

describe("Long Game seeds", () => {
  it("deals every hand of a run from its own seed, the same for the same run seed", () => {
    const seeds = (seed: number) => {
      const out: number[] = [];
      let run = start(seed);
      for (let table = 0; table < 3; table += 1) {
        for (let h = 0; h < LONG_GAME_RULES.handsPerTable; h += 1) {
          out.push(handSetup(run).seed);
          run = recordHand(run, WIN(h === LONG_GAME_RULES.handsPerTable - 1 ? run.target : 0)).run;
        }
        run = nextTable(passDraft(run));
      }
      return out;
    };
    assert.deepEqual(seeds(99), seeds(99));
    assert.equal(new Set(seeds(99)).size, 9);
    assert.notDeepEqual(seeds(99), seeds(100));
  });

  it("alternates the button hand by hand", () => {
    let run = start(1);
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
      let run = start(seed);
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
        run = recorded.run.status === "drafting" ? nextTable(passDraft(recorded.run)) : recorded.run;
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

describe("Long Game draft and loadout", () => {
  /** Takes the first offer of the open draft, replacing the first held pick at the cap. */
  const takeFirst = (run: LongGameRun): LongGameRun => {
    const pick = run.draft?.[0];
    assert.ok(pick);
    return takePick(run, pick, run.loadout.length >= LONG_GAME_RULES.loadoutCap ? run.loadout[0] : undefined);
  };
  /** Clears the table with the draft left open. */
  const clearToDraft = (run: LongGameRun): LongGameRun => recordHand(run, WIN(run.target)).run;

  it("pools every power and every run-only pick, each with a name and a line", () => {
    assert.deepEqual(LONG_GAME_PICK_POOL, [...POWER_UP_IDS, ...RUN_PICK_IDS]);
    assert.equal(new Set(LONG_GAME_PICK_POOL).size, LONG_GAME_PICK_POOL.length);
    for (const id of RUN_PICK_IDS) assert.ok(RUN_PICKS[id].title && RUN_PICKS[id].description, id);
  });

  it("opens a new run with a draft of 3 different picks before table 1", () => {
    const run = startRun(5);
    assert.equal(run.draft?.length, LONG_GAME_RULES.draftOfferCount);
    assert.equal(new Set(run.draft).size, 3);
    assert.ok(run.draft?.every((id) => LONG_GAME_PICK_POOL.includes(id)));
    assert.deepEqual(run.offered, run.draft);
    assert.deepEqual([run.table, run.status, run.loadout], [1, "playing", []]);
    assert.throws(() => handSetup(run), RangeError);
    assert.throws(() => recordHand(run, WIN(5)), RangeError);
  });

  it("takes a pick into the loadout and deals table 1", () => {
    const opened = startRun(5);
    const pick = opened.draft?.[1];
    assert.ok(pick);
    const run = takePick(opened, pick);
    assert.deepEqual([run.loadout, run.draft, run.table, run.status], [[pick], null, 1, "playing"]);
    assert.equal(handSetup(run).seed, handSetup(passDraft(opened)).seed);
  });

  it("passes, keeping the loadout as it is", () => {
    const run = passDraft(startRun(5));
    assert.deepEqual([run.loadout, run.draft], [[], null]);
    assert.throws(() => passDraft(run), RangeError);
  });

  it("refuses a pick the draft did not offer, or any pick with no draft open", () => {
    const run = startRun(5);
    const notOffered = LONG_GAME_PICK_POOL.find((id) => !run.draft?.includes(id));
    assert.ok(notOffered);
    assert.throws(() => takePick(run, notOffered), RangeError);
    assert.throws(() => takePick(passDraft(run), run.draft?.[0] ?? "hooked"), RangeError);
  });

  it("opens a draft after a clear, which must close before the next table", () => {
    const run = clearToDraft(takeFirst(startRun(8)));
    assert.equal(run.status, "drafting");
    assert.equal(run.draft?.length, 3);
    assert.throws(() => nextTable(run), RangeError);
    const next = nextTable(takeFirst(run));
    assert.deepEqual([next.table, next.loadout.length, next.draft], [2, 2, null]);
  });

  it("never offers a held pick", () => {
    for (let seed = 0; seed < 40; seed += 1) {
      let run = takeFirst(startRun(seed));
      for (let table = 0; table < 5; table += 1) {
        run = clearToDraft(run);
        assert.ok(run.draft?.every((id) => !run.loadout.includes(id)), `seed ${seed}`);
        run = nextTable(takeFirst(run));
      }
    }
    const held = LONG_GAME_PICK_POOL.slice(0, 3);
    for (let index = 0; index < 50; index += 1) {
      assert.ok(draftOffers(1, index, held).every((id) => !held.includes(id)));
    }
  });

  it("names the pick to replace at the cap of 3", () => {
    let run = takeFirst(startRun(13));
    while (run.loadout.length < LONG_GAME_RULES.loadoutCap) run = nextTable(takeFirst(clearToDraft(run)));
    run = clearToDraft(run);
    const [first, second, third] = run.loadout;
    const pick = run.draft?.[0];
    assert.ok(first && second && third && pick);
    assert.throws(() => takePick(run, pick), RangeError);
    assert.throws(() => takePick(run, pick, pick), RangeError);
    assert.deepEqual(takePick(run, pick, second).loadout, [first, pick, third]);
  });

  it("records every pick offered, once, in the order first offered", () => {
    let run = passDraft(startRun(21));
    for (let table = 0; table < 4; table += 1) run = nextTable(passDraft(clearToDraft(run)));
    const drafts = [startRun(21).draft, ...[1, 2, 3, 4].map((index) => draftOffers(21, index, []))];
    const expected = [...new Set(drafts.flatMap((draft) => draft ?? []))];
    assert.deepEqual(run.offered, expected);
  });

  it("keeps the offers through a save and load, and draws them from the seed alone", () => {
    const run = clearToDraft(takeFirst(startRun(34)));
    const loaded = JSON.parse(JSON.stringify(run)) as LongGameRun;
    assert.deepEqual(loaded, run);
    assert.deepEqual(loaded.draft, run.draft);
    assert.deepEqual(clearToDraft(takeFirst(startRun(34))).draft, run.draft);
    const offers = new Set(Array.from({ length: 20 }, (_, seed) => startRun(seed).draft?.join()));
    assert.ok(offers.size > 10);
  });

  it("draws the draft apart from the deal", () => {
    const seed = 77;
    assert.notEqual(draftOffers(seed, 1, []).join(), draftOffers(seed, 2, []).join());
    assert.equal(handSetup(passDraft(startRun(seed))).seed, handSetup(takeFirst(startRun(seed))).seed);
  });
});

describe("Long Game boss tables and endless play", () => {
  /** Clears tables until `table` is being played, drafts passed. */
  const reach = (seed: number, table: number): LongGameRun => {
    let run = start(seed);
    while (run.table < table) run = nextTable(passDraft(recordHand(run, WIN(run.target)).run));
    return run;
  };

  it("makes every third table a boss table", () => {
    assert.deepEqual(
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 12].map(isBossTable),
      [false, false, true, false, false, true, false, false, true, true],
    );
    assert.equal(reach(1, 2).boss, null);
    assert.equal(start(1).boss, null);
    const boss = reach(1, 3).boss;
    assert.ok(boss && BOSS_IDS.includes(boss.id));
    assert.equal(boss.rule, "both-private-tiles");
    assert.equal(reach(1, 4).boss, null);
    assert.ok(reach(1, 6).boss);
  });

  it("draws the same boss for the same seed, never The Dealer at the first boss table", () => {
    for (let seed = 0; seed < 200; seed += 1) {
      assert.deepEqual(tableBoss(seed, 3), tableBoss(seed, 3));
      assert.notEqual(tableBoss(seed, 3)?.id, "dealer");
    }
    assert.deepEqual(reach(42, 3).boss, tableBoss(42, 3));
    const firsts = new Set(Array.from({ length: 200 }, (_, seed) => tableBoss(seed, 3)?.id));
    assert.equal(firsts.size, 4);
    const laters = new Set(Array.from({ length: 200 }, (_, seed) => tableBoss(seed, 6)?.id));
    assert.ok(laters.has("dealer"));
  });

  it("seats the boss as the rival at a boss table only", () => {
    assert.equal(handSetup(start(1)).bosses, undefined);
    const run = reach(9, 3);
    assert.deepEqual(handSetup(run).bosses, { rival: run.boss?.id });
  });

  it("banks nothing for a boss-table win that breaks the rule, but still uses a hand and takes the pot", () => {
    const run = reach(5, 3);
    for (const used of [0, 1]) {
      const breaking = hand({ score: run.target, privateTilesUsed: used, heroStack: START + 200, rivalStack: START - 200 });
      assert.equal(bankedPoints(breaking, "both-private-tiles"), 0);
      const recorded = recordHand(run, breaking);
      assert.equal(recorded.banked, 0);
      assert.equal(recorded.cleared, false);
      assert.deepEqual([recorded.run.handsUsed, recorded.run.heroStack], [1, START + 200]);
    }
  });

  it("banks a boss-table win that uses both private tiles, and the same win anywhere else", () => {
    const run = reach(5, 3);
    const keeping = recordHand(run, WIN(run.target));
    assert.equal(keeping.banked, run.target);
    assert.deepEqual([keeping.cleared, keeping.wonNow], [true, true]);
    assert.equal(recordHand(start(5), hand({ score: 7, privateTilesUsed: 0 })).banked, 7);
  });

  it("follows the endless curve past table 3", () => {
    assert.deepEqual([4, 5, 6, 7, 8, 9, 10].map(tableTarget), [34, 38, 42, 47, 52, 57, 63]);
    const run = reach(3, 7);
    assert.deepEqual([run.target, run.won, run.status], [47, true, "playing"]);
  });

  it("counts the private tiles the hero's word used at a real showdown, and plays the boss", async () => {
    const dictionary = await loadDictionary();
    let checked = 0;
    for (let seed = 1; seed <= 20 && checked < 3; seed += 1) {
      let state = startHand({ ...handSetup(reach(seed, 3)), nowMs: 0, dictionary });
      assert.equal(bossTells(state).length, 1);
      let heroPlays: readonly string[] = [];
      for (let step = 0; state.phase !== "payout"; step += 1) {
        assert.ok(step < 300);
        if (state.wordWindow?.status === "open") {
          for (const slot of state.wordWindow.slots) {
            const submission = state.wordWindow?.status === "open" ? decideBotWord(state, slot.seat) : null;
            if (!submission) continue;
            if (slot.playerId === "hero") heroPlays = submission.plays.map((play) => play.tileId);
            state = reduce(state, { type: "confirmWord", playerId: slot.playerId, submission }, 0);
          }
          if (state.wordWindow?.status === "open") state = reduce(state, { type: "timeoutWords" }, state.endsAtMs);
          continue;
        }
        const actor = state.toActIndex === null ? undefined : state.seats[state.toActIndex];
        assert.ok(actor);
        state = reduce(state, decideOfflineMove(state, actor.id), 0);
      }
      const outcome = handOutcome(state);
      if (outcome.end !== "showdown" || outcome.score === 0) {
        assert.equal(outcome.privateTilesUsed, 0);
        continue;
      }
      const privateIds = state.seats.find((seat) => seat.id === "hero")?.privateTiles.map((tile) => tile.id) ?? [];
      assert.equal(outcome.privateTilesUsed, heroPlays.filter((id) => privateIds.includes(id)).length);
      checked += 1;
    }
    assert.ok(checked > 0);
  });
});
