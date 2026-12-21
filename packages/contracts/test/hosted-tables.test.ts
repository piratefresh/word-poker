import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  blindsFor,
  hostedTableWindow,
  isHostedSignupRequest,
  validateHostedTable,
} from "../src/index";

const now = Date.parse("2026-12-25T15:00:00Z");
const options = {
  name: "  Friday Word Night  ",
  startsAt: "2026-12-25T15:10:00.000Z",
  buyIn: 250,
  visibility: "private",
  deal: "choose3",
};

describe("hosted tables", () => {
  it("uses the regular whole-chip blinds on every hosted stake", () => {
    assert.deepEqual([100, 250, 500, 1000, 2500, 5000, 50000].map(blindsFor), [
      { smallBlind: 1, bigBlind: 2 }, { smallBlind: 2, bigBlind: 5 }, { smallBlind: 5, bigBlind: 10 },
      { smallBlind: 10, bigBlind: 20 }, { smallBlind: 25, bigBlind: 50 }, { smallBlind: 50, bigBlind: 100 },
      { smallBlind: 500, bigBlind: 1000 },
    ]);
  });

  it("keeps only the schedule settings and never takes the host, status or seats from a client", () => {
    for (const buyIn of [100, 250, 500, 1000, 2500]) {
      const result = validateHostedTable({ ...options, buyIn, host: null, status: "open", seats: 6 }, now);
      assert.deepEqual(result, { ok: true, options: { ...options, name: "Friday Word Night", buyIn, format: "cash", split: [] } });
    }
  });

  it("takes a Knockout's prize split, and drops a split sent with a cash table (§41)", () => {
    const knockout = validateHostedTable({ ...options, format: "knockout", split: [70, 30] }, now);
    assert.deepEqual(knockout.ok && [knockout.options.format, knockout.options.split], ["knockout", [70, 30]]);
    const cash = validateHostedTable({ ...options, format: "cash", split: [100] }, now);
    assert.deepEqual(cash.ok && cash.options.split, []);
  });

  it("refuses invalid settings, past starts and ambiguous local timestamps", () => {
    for (const change of [
      { name: " " }, { name: "a".repeat(33) }, { buyIn: 5000 }, { buyIn: "500" },
      { visibility: "friends" }, { deal: "wild" }, { startsAt: "not a date" },
      { startsAt: "2026-12-25T15:00:00.000Z" }, { startsAt: "2026-12-25T15:10" },
      { startsAt: "2027-02-30T15:00:00.000Z" }, { format: "league" },
      { format: "knockout" }, { format: "knockout", split: [50, 30] }, { format: "knockout", split: [60, 50, -10] },
      { format: "knockout", split: [20, 20, 20, 20, 20] }, { format: "knockout", split: [50.5, 49.5] },
    ]) {
      assert.equal(validateHostedTable({ ...options, ...change }, now).ok, false);
    }
  });

  it("closes refunds exactly when check-in opens, and closes check-in at the start", () => {
    assert.equal(hostedTableWindow(options.startsAt, now - 1), "upcoming");
    assert.equal(hostedTableWindow(options.startsAt, now), "check-in");
    assert.equal(hostedTableWindow(options.startsAt, now + 599999), "check-in");
    assert.equal(hostedTableWindow(options.startsAt, now + 600000), "started");
  });

  it("requires an explicit boolean to set a reminder, without a reservation", () => {
    const input = { tableId: "92146938-6a33-4186-a7a4-29fa354ad6f1", action: "reminder" };
    assert.equal(isHostedSignupRequest({ ...input, reminder: true }), true);
    assert.equal(isHostedSignupRequest({ ...input, reminder: false }), true);
    for (const reminder of ["false", 1, null, undefined]) {
      assert.equal(isHostedSignupRequest({ ...input, reminder }), false);
    }
  });

  it("validates signup commands, including the version of the seat a player saw", () => {
    const input = { tableId: "92146938-6a33-4186-a7a4-29fa354ad6f1", action: "register", version: 0 };
    assert.equal(isHostedSignupRequest(input), true);
    assert.equal(isHostedSignupRequest({ ...input, version: -1 }), false);
    assert.equal(isHostedSignupRequest({ ...input, tableId: "other" }), false);
    assert.equal(isHostedSignupRequest({ ...input, action: "interested" }), false);
    assert.equal(isHostedSignupRequest({ ...input, action: "interested", interested: true }), true);
    assert.equal(isHostedSignupRequest({ ...input, code: "" }), false);
    assert.equal(isHostedSignupRequest({ ...input, action: "open" }), false);
  });
});
