import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  IDLE_TIMEOUTS_TO_SIT_OUT,
  NEXT_HAND_COUNTDOWN_MS,
  RESULTS_HOLD_MS,
  SAT_OUT_HANDS_TO_REMOVE,
  SEATED,
  afterDeal,
  afterOwnAction,
  afterTurnTimeout,
  chooseSitOut,
  dealtInNext,
  nextHandAt,
  nextHandCountdown,
  removedBeforeDeal,
} from "../src/table/continuous-play";
import { reduce, startHand } from "../src/table/offline";
import { OfflineActionError } from "../src/core/errors";
import { TEST_DICTIONARY } from "./fixtures";

const NOW = 1_000_000;

describe("continuous play timing (STO-1110)", () => {
  it("holds the results 4 s, then counts down 3 s to the next deal", () => {
    assert.equal(RESULTS_HOLD_MS, 4_000);
    assert.equal(NEXT_HAND_COUNTDOWN_MS, 3_000);
    const dealAt = nextHandAt(NOW);
    assert.equal(dealAt, NOW + 7_000);
    assert.equal(nextHandCountdown(NOW, dealAt), null, "the results hold first");
    assert.equal(nextHandCountdown(NOW + 3_999, dealAt), null);
    assert.equal(nextHandCountdown(NOW + 4_000, dealAt), 3);
    assert.equal(nextHandCountdown(NOW + 5_500, dealAt), 2);
    assert.equal(nextHandCountdown(NOW + 6_999, dealAt), 1);
    assert.equal(nextHandCountdown(NOW + 7_000, dealAt), 0);
    assert.equal(nextHandCountdown(NOW + 9_000, dealAt), 0);
    assert.equal(nextHandCountdown(NOW, null), null);
    assert.equal(nextHandCountdown(NOW, 0), null, "a room projects 0 for no deal");
  });
});

describe("seat presence (STO-1110)", () => {
  it("sits a seat out after two expired turns in a row, and an action in between resets it", () => {
    assert.equal(IDLE_TIMEOUTS_TO_SIT_OUT, 2);
    const once = afterTurnTimeout(SEATED);
    assert.equal(once.sitOutNext, false);
    assert.equal(afterTurnTimeout(afterOwnAction(once)).sitOutNext, false);
    const twice = afterTurnTimeout(once);
    assert.equal(twice.sitOutNext, true);
    assert.equal(chooseSitOut(twice, false).idleTimeouts, 0, "coming back clears the idle count");
  });

  it("counts hands sat out and removes a seat before its fourth", () => {
    assert.equal(SAT_OUT_HANDS_TO_REMOVE, 3);
    let presence = chooseSitOut(SEATED, true);
    for (let hand = 0; hand < SAT_OUT_HANDS_TO_REMOVE; hand += 1) {
      assert.equal(removedBeforeDeal(presence, 500), false);
      presence = afterDeal(presence, true);
    }
    assert.equal(removedBeforeDeal(presence, 500), true);
    assert.equal(removedBeforeDeal(chooseSitOut(presence, false), 500), false, "a seat that came back plays");
    assert.equal(removedBeforeDeal(chooseSitOut(presence, false), 0), true, "a busted seat that sat out three is removed");
    assert.equal(afterDeal(presence, false).satOutHands, 0);
  });

  it("deals in only seats with chips that are not sitting out", () => {
    assert.deepEqual(
      dealtInNext([
        { playerId: "a", stack: 100, sitOut: false },
        { playerId: "b", stack: 0, sitOut: false },
        { playerId: "c", stack: 100, sitOut: true },
        { playerId: "d", stack: 5, sitOut: false },
      ]),
      ["a", "d"],
    );
  });
});

describe("the engine's sit-out deal (STO-1110)", () => {
  const settled = () => {
    let state = startHand({ seed: 3, players: ["hero", "ellis", "jay"], nowMs: NOW, dictionary: TEST_DICTIONARY });
    while (state.phase !== "payout") {
      const index = state.toActIndex;
      if (index === null) break;
      state = reduce(state, { type: "fold", playerId: state.seats[index]!.id }, NOW + 1);
    }
    return state;
  };

  it("keeps a sat-out seat at the table with its chips, out of the blinds and the turn order", () => {
    const before = settled();
    assert.equal(before.phase, "payout");
    const stack = before.seats.find((seat) => seat.id === "hero")!.stack;
    const next = reduce(before, { type: "deal", sitOut: ["hero"] }, NOW + 10);
    const hero = next.seats.find((seat) => seat.id === "hero")!;
    assert.equal(next.hand, 2);
    assert.equal(hero.sittingOut, true);
    assert.equal(hero.stack, stack);
    assert.equal(hero.committedHand, 0);
    assert.notEqual(next.seats[next.toActIndex ?? -1]?.id, "hero");
    const back = reduce({ ...next, phase: "payout", betting: null, toActIndex: null }, { type: "deal" }, NOW + 20);
    assert.equal(back.seats.find((seat) => seat.id === "hero")!.sittingOut, false, "the next deal deals it back in");
  });

  it("refuses a deal the sit-outs leave with fewer than two seats", () => {
    assert.throws(() => reduce(settled(), { type: "deal", sitOut: ["hero", "ellis"] }, NOW + 10), OfflineActionError);
  });
});
