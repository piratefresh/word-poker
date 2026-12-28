import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  knockOutAfterHand,
  knockoutBlinds,
  knockoutEarns,
  knockoutOver,
  knockoutPrizes,
  leaveKnockout,
  placeByStack,
} from "../src/table/knockout";

const SEATS = ["a", "cpu:1", "b", "cpu:2"];
const human = (id: string) => !id.startsWith("cpu:");

describe("knockout blinds (§41)", () => {
  it("rises every 4 hands from 10/20 and doubles past the table", () => {
    assert.deepEqual(knockoutBlinds(1), { smallBlind: 10, bigBlind: 20 });
    assert.deepEqual(knockoutBlinds(4), { smallBlind: 10, bigBlind: 20 });
    assert.deepEqual(knockoutBlinds(5), { smallBlind: 25, bigBlind: 50 });
    assert.deepEqual(knockoutBlinds(20), { smallBlind: 200, bigBlind: 400 });
    assert.deepEqual(knockoutBlinds(21), { smallBlind: 400, bigBlind: 800 });
    assert.deepEqual(knockoutBlinds(25), { smallBlind: 800, bigBlind: 1_600 });
  });
});

describe("knockout places", () => {
  it("places the first seat out last, and same-hand busts by starting stack", () => {
    let places = knockOutAfterHand({}, SEATS, { a: 500, "cpu:1": 500, b: 500, "cpu:2": 500 },
      { a: 1_000, "cpu:1": 0, b: 1_000, "cpu:2": 0 });
    assert.deepEqual(places, { "cpu:1": 3, "cpu:2": 3 }, "level starting stacks share 3rd and 4th");
    places = knockOutAfterHand({}, SEATS, { a: 500, "cpu:1": 300, b: 500, "cpu:2": 700 },
      { a: 1_500, "cpu:1": 0, b: 500, "cpu:2": 0 });
    assert.deepEqual(places, { "cpu:2": 3, "cpu:1": 4 });
    assert.equal(knockoutOver(places, SEATS, human), false);
    places = knockOutAfterHand(places, SEATS, { a: 1_500, b: 500 }, { a: 2_000, b: 0 });
    assert.equal(places.b, 2);
    assert.equal(knockoutOver(places, SEATS, human), true);
    assert.deepEqual(placeByStack(places, SEATS, { a: 2_000 }), { "cpu:2": 3, "cpu:1": 4, b: 2, a: 1 });
  });

  it("ends when the last human is out, CPUs placed above by stack", () => {
    const places = leaveKnockout(leaveKnockout({}, SEATS, "a"), SEATS, "b");
    assert.deepEqual(places, { a: 4, b: 3 });
    assert.equal(knockoutOver(places, SEATS, human), true);
    assert.deepEqual(placeByStack(places, SEATS, { "cpu:1": 900, "cpu:2": 900 }),
      { a: 4, b: 3, "cpu:1": 1, "cpu:2": 1 });
  });
});

describe("knockout prizes", () => {
  it("matches §41's example: CPU, A, CPU, B on 50/30/20 pays 625 and 375", () => {
    const places = { "cpu:1": 1, a: 2, "cpu:2": 3, b: 4 };
    assert.deepEqual(knockoutPrizes(1_000, [50, 30, 20], SEATS, places, human), { a: 625, b: 375 });
  });

  it("rounds each share down and gives the leftover to the highest place", () => {
    const seats = ["a", "b", "c"];
    const prizes = knockoutPrizes(100, [50, 30, 20], seats, { c: 1, a: 2, b: 3 }, human);
    assert.deepEqual(prizes, { a: 30, b: 20, c: 50 });
    const odd = knockoutPrizes(301, [70, 30], seats, { a: 1, b: 2, c: 3 }, human);
    assert.deepEqual(odd, { a: 211, b: 90, c: 0 });
  });

  it("splits shared places evenly, odd Coin to the earlier seat", () => {
    const seats = ["a", "b", "c", "d"];
    const prizes = knockoutPrizes(1_001, [50, 30, 20], seats, { d: 1, b: 2, a: 2, c: 4 }, human);
    // 500 + 1 leftover to d; a and b share 300 + 200.
    assert.deepEqual(prizes, { d: 501, a: 250, b: 250, c: 0 });
    const odd = knockoutPrizes(5, [100], ["a", "b"], { a: 1, b: 1 }, human);
    assert.deepEqual(odd, { a: 3, b: 2 });
  });

  it("pays nothing from an empty pool", () => {
    assert.deepEqual(knockoutPrizes(0, [100], SEATS, { a: 1, "cpu:1": 2, b: 3, "cpu:2": 4 }, human), { a: 0, b: 0 });
  });
});

describe("knockout rewards (STO-1325)", () => {
  it("earns only with two or more humans", () => {
    assert.equal(knockoutEarns(1), false);
    assert.equal(knockoutEarns(2), true);
    assert.equal(knockoutEarns(4), true);
  });
});
