import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import type { MikroORM } from "@mikro-orm/postgresql";
import { Client } from "pg";
import { isHostedTable, type HostedTableOptions } from "@wordpoker/contracts";

import {
  attachHostedRoom, claimCheckInReminder, claimHostedStart, finishHostedRoom, hostedPlan,
  recoverHostedRoom, saveHostedLineup, openWalletEvent, openHostedBuyIn,
  createHostedTable, pendingWalletEvents, readHostedTables, settleWalletEvent, updateHostedSignup,
} from "../src/index";
import { createRunTarget, openRunOrm, serverUrl, type RunTarget } from "./run-target";

describe("hosted tables", { skip: !serverUrl && "no TEST_DATABASE_URL or DATABASE_URL" }, () => {
  let admin: Client;
  let target: RunTarget;
  let orm: MikroORM;
  const players = ["A", "B", "C", "D", "E"];
  const options: HostedTableOptions = {
    name: "Friday Word Night", buyIn: 250, deal: "choose3", visibility: "public",
    format: "cash", split: [], startsAt: new Date(Date.now() + 3600_000).toISOString(),
  };
  before(async () => {
    admin = new Client({ connectionString: serverUrl });
    await admin.connect();
    target = await createRunTarget(admin, "hosted tables");
    orm = await openRunOrm(target);
    await orm.migrator.up();
    await orm.em.getConnection().execute(`insert into "user" (id, name) values
      ('A','Ada'), ('B','Bea'), ('C','Cal'), ('D','Dan'), ('E','Eve')`);
  });
  beforeEach(async () => {
    await orm.em.getConnection().execute("delete from hosted_table");
  });
  after(async () => {
    await orm?.close(true);
    await target?.drop(admin);
    await admin?.end();
  });

  async function view(user: string, tableId: string) {
    const [table] = await readHostedTables(user, { tableId }, { orm });
    assert.ok(isHostedTable(table));
    return table;
  }

  it("keeps the house public, scheduling free and private access scoped to each table", async () => {
    const houseId = await createHostedTable(null, options, { orm });
    assert.equal((await view("A", houseId)).hostName, null);
    assert.equal((await view("B", houseId)).code, null);
    const privateOptions = { ...options, visibility: "private" } as const;
    await assert.rejects(createHostedTable(null, privateOptions, { orm }));
    const tableId = await createHostedTable("A", privateOptions, { orm });
    const table = await view("A", tableId);
    assert.ok(table.hosting && table.code);
    assert.equal(table.hostName, "Ada");
    assert.equal(table.startsAt, options.startsAt);
    assert.deepEqual(table.seats, []);
    assert.deepEqual(await pendingWalletEvents("A", { orm }), []);
    assert.deepEqual(await readHostedTables("B", { tableId }, { orm }), []);
    const code = table.code;
    const byCode = await readHostedTables("B", { code }, { orm });
    assert.deepEqual(byCode.map((t) => t.id), [tableId]);
    const interest = { tableId, action: "interested", interested: true } as const;
    assert.deepEqual(await updateHostedSignup("B", interest, { orm }), { ok: false, reason: "not_found" });
    await updateHostedSignup("B", { ...interest, code }, { orm });
    assert.equal((await view("A", tableId)).interestedCount, 1);
    assert.equal((await readHostedTables("B", {}, { orm })).some((t) => t.id === tableId), false);
    await updateHostedSignup("B", { ...interest, code, interested: false }, { orm });
    assert.equal((await view("A", tableId)).interestedCount, 0);
    assert.deepEqual(await pendingWalletEvents("B", { orm }), []);
    const register = { tableId, action: "register", version: 0 } as const;
    assert.deepEqual(await updateHostedSignup("B", register, { orm }), { ok: false, reason: "not_found" });
    const result = await updateHostedSignup("B", { ...register, code }, { orm });
    assert.ok(result.ok && result.event);
    await settleWalletEvent(result.event.id, { status: "applied" }, { orm });
    assert.equal((await view("B", tableId)).seats[0]?.mine, true);
    assert.deepEqual(await readHostedTables("C", { tableId }, { orm }), []);
    await updateHostedSignup("B", { tableId, action: "unregister", version: 1 }, { orm });
    assert.deepEqual(await readHostedTables("B", { tableId }, { orm }), []);
    const [invited] = await readHostedTables("B", { code }, { orm });
    assert.equal(invited?.id, tableId);
    assert.deepEqual(invited?.seats, []);
  });

  it("reserves four seats across concurrent buyers, then releases a refused debit", async () => {
    const tableId = await createHostedTable("A", options, { orm });
    const request = { tableId, action: "register", version: 0 } as const;
    const results = await Promise.all(players.map((id) => updateHostedSignup(id, request, { orm })));
    assert.equal(results.filter((r) => r.ok && r.event?.amount === -250).length, 4);
    const refused = results.findIndex((r) => !r.ok && r.reason === "full");
    const fifth = players[refused];
    assert.ok(fifth);
    const table = await view("A", tableId);
    assert.deepEqual(table.seats.map((s) => s.seat), [0, 1, 2, 3]);
    assert.ok(table.seats.every((s) => s.pending));
    const debit = results.find((r) => r.ok);
    assert.ok(debit?.ok && debit.event);
    await settleWalletEvent(debit.event.id, { status: "failed" }, { orm });
    assert.equal((await view("A", tableId)).seats.length, 3);
    assert.ok((await updateHostedSignup(fifth, request, { orm })).ok);
    assert.equal((await view(fifth, tableId)).seats.length, 4);
  });

  it("charges once per registration, refunds once on its original ref and rejects delayed retries", async () => {
    const tableId = await createHostedTable("A", options, { orm });
    const request = { tableId, action: "register", version: 0 } as const;
    const register = () => updateHostedSignup("A", request, { orm });
    const results = await Promise.all([register(), register(), register()]);
    const charges = results.flatMap((result) => result.ok && result.event ? [result.event] : []);
    assert.equal(charges.length, 1);
    const debit = charges[0];
    assert.ok(debit);
    assert.equal(debit.kind, "buy_in");
    assert.equal(debit.amount, -250);
    await settleWalletEvent(debit.id, { status: "applied" }, { orm });
    await settleWalletEvent(debit.id, { status: "pending" }, { orm });
    assert.equal((await view("A", tableId)).pending, false);
    const undo = () => updateHostedSignup("A", { tableId, action: "unregister", version: 1 }, { orm });
    const refunds = await Promise.all([undo(), undo()]);
    const credits = refunds.flatMap((result) => result.ok && result.event ? [result.event] : []);
    assert.equal(credits.length, 1);
    assert.equal(credits[0]?.amount, 250);
    assert.equal(credits[0]?.kind, "cash_out");
    assert.equal(credits[0]?.ref, debit.ref);
    assert.deepEqual(await register(), { ok: false, reason: "changed" });
    assert.equal((await view("A", tableId)).seats.length, 0);
    const again = await updateHostedSignup("A", { ...request, version: 2 }, { orm });
    assert.ok(again.ok && again.event);
    assert.notEqual(again.event.ref, debit.ref);
    assert.deepEqual(await undo(), { ok: false, reason: "changed" });
  });

  it("only paid players may check in during the final ten minutes, when refunds are locked", async () => {
    const tableId = await createHostedTable("A", options, { orm });
    const checkIn = () => updateHostedSignup("A", { tableId, action: "check-in", version: 1 }, { orm });
    const paid = await updateHostedSignup("A", { tableId, action: "register", version: 0 }, { orm });
    assert.ok(paid.ok && paid.event);
    assert.deepEqual(await checkIn(), { ok: false, reason: "not_registered" });
    await settleWalletEvent(paid.event.id, { status: "applied" }, { orm });
    assert.deepEqual(await checkIn(), { ok: false, reason: "too_early" });
    const db = orm.em.getConnection();
    await db.execute("update hosted_table set starts_at = now() + interval '9 minutes' where id = ?", [tableId]);
    assert.deepEqual(await updateHostedSignup("A", { tableId, action: "unregister", version: 1 }, { orm }),
      { ok: false, reason: "locked" });
    assert.ok((await checkIn()).ok);
    assert.ok((await checkIn()).ok);
    assert.equal((await view("A", tableId)).seats[0]?.checkedIn, true);
    await db.execute("update hosted_table set starts_at = now() - interval '1 second' where id = ?", [tableId]);
    assert.deepEqual(await checkIn(), { ok: false, reason: "closed" });
  });

  async function readyTable(count: number, deal: HostedTableOptions["deal"]): Promise<string> {
    const tableId = await createHostedTable("A", {
      ...options, deal, startsAt: new Date(Date.now() + 540_000).toISOString(),
    }, { orm });
    for (const [index, id] of players.slice(0, 4).entries()) {
      const result = await updateHostedSignup(id, { tableId, action: "register", version: 0 }, { orm });
      assert.ok(result.ok && result.event);
      await settleWalletEvent(result.event.id, { status: "applied" }, { orm });
      if (index < count) {
        assert.ok((await updateHostedSignup(id, { tableId, action: "check-in", version: 1 }, { orm })).ok);
      }
    }
    return tableId;
  }

  it("allows a private reminder with the code, without a seat, public interest or a Wallet change", async () => {
    const tableId = await createHostedTable("A", { ...options, visibility: "private" }, { orm });
    const { code } = await view("A", tableId);
    assert.ok(code);
    const set = { tableId, action: "reminder", reminder: true } as const;
    assert.deepEqual(await updateHostedSignup("C", set, { orm }), { ok: false, reason: "not_found" });
    for (const reminder of [true, true, false, true]) {
      const result = await updateHostedSignup("C", { ...set, code, reminder }, { orm });
      assert.deepEqual(result, { ok: true, event: null });
      const [mine] = await readHostedTables("C", { code }, { orm });
      assert.equal(mine?.reminder, reminder);
      assert.equal(mine.version, 0);
      assert.equal(mine.interestedCount, 0);
      assert.deepEqual(mine.seats, []);
    }
    assert.equal((await view("A", tableId)).reminder, false);
    assert.deepEqual(await readHostedTables("C", { tableId }, { orm }), []);
    const events = await orm.em.getConnection().execute("select id from wallet_event where ref like ?", [`hosted:${tableId}:%`]);
    assert.deepEqual(events, []);
    assert.equal(await claimCheckInReminder(orm), null);
    await orm.em.getConnection().execute("update hosted_table set starts_at = now() + interval '10 minutes'");
    assert.deepEqual(await updateHostedSignup("C", { ...set, code }, { orm }), { ok: false, reason: "reminder_closed" });
    const reminder = await claimCheckInReminder(orm);
    assert.deepEqual(reminder?.players, ["C"]);
    assert.equal(reminder.code, code);
    assert.equal(reminder.expiresAt, Math.floor(Date.parse((await view("A", tableId)).startsAt) / 1000));
  });

  it("follows interest or payment by default and keeps a per-table opt-out through registration", async () => {
    const tableId = await createHostedTable("A", options, { orm });
    const interest = { tableId, action: "interested", interested: true } as const;
    for (const interested of [true, false, true]) {
      await updateHostedSignup("A", { ...interest, interested }, { orm });
      assert.equal((await view("A", tableId)).reminder, interested);
    }
    await updateHostedSignup("A", { tableId, action: "reminder", reminder: false }, { orm });
    for (const id of ["A", "B", "D"]) {
      const paid = await updateHostedSignup(id, { tableId, action: "register", version: 0 }, { orm });
      assert.ok(paid.ok && paid.event);
      assert.equal((await view(id, tableId)).reminder, false);
      await settleWalletEvent(paid.event.id, { status: "applied" }, { orm });
      assert.equal((await view(id, tableId)).reminder, id !== "A");
    }
    await updateHostedSignup("D", { tableId, action: "unregister", version: 1 }, { orm });
    assert.equal((await view("D", tableId)).reminder, false);
    assert.equal((await view("A", tableId)).interested, true);
    const other = await createHostedTable("A", options, { orm });
    await updateHostedSignup("A", { ...interest, tableId: other }, { orm });
    assert.equal((await view("A", other)).reminder, true);
    await orm.em.getConnection().execute("update hosted_table set starts_at = now() + interval '5 minutes' where id = ?", [tableId]);
    assert.deepEqual((await claimCheckInReminder(orm))?.players, ["B"]);
  });

  it("round-trips a Knockout's format and prize split from creation to its room plan", async () => {
    const tableId = await createHostedTable("A", {
      ...options, format: "knockout", split: [70, 30], startsAt: new Date(Date.now() + 540_000).toISOString(),
    }, { orm });
    assert.deepEqual((await view("B", tableId)).split, [70, 30]);
    assert.equal((await view("B", tableId)).format, "knockout");
    const result = await updateHostedSignup("A", { tableId, action: "register", version: 0 }, { orm });
    assert.ok(result.ok && result.event);
    await settleWalletEvent(result.event.id, { status: "applied" }, { orm });
    assert.ok((await updateHostedSignup("A", { tableId, action: "check-in", version: 1 }, { orm })).ok);
    await orm.em.getConnection().execute("update hosted_table set starts_at = now() where id = ?", [tableId]);
    const claim = await claimHostedStart(orm);
    assert.ok(claim?.key);
    const plan = await hostedPlan(orm, claim.key);
    assert.equal(plan?.format, "knockout");
    assert.deepEqual(plan?.split, [70, 30]);
    await assert.rejects(createHostedTable("A", { ...options, format: "knockout", split: [] }, { orm }));
  });

  it("claims one reminder for interested and paid players, including a player in both groups only once", async () => {
    const tableId = await readyTable(1, "off");
    for (const userId of ["A", "E"]) {
      await updateHostedSignup(userId, { tableId, action: "interested", interested: true }, { orm });
    }
    const reminders = await Promise.all([claimCheckInReminder(orm), claimCheckInReminder(orm)]);
    assert.equal(reminders.filter(Boolean).length, 1);
    assert.deepEqual(reminders.find(Boolean)?.players.sort(), players);
    assert.equal(await claimHostedStart(orm), null);
  });

  it("keeps an interrupted live buy-in refundable without offering its owner a CPU's seat", async () => {
    const tableId = await readyTable(1, "off");
    const db = orm.em.getConnection();
    await db.execute("update hosted_table set starts_at = now() where id = ?", [tableId]);
    const claim = await claimHostedStart(orm);
    assert.ok(claim?.key);
    const plan = await hostedPlan(orm, claim.key);
    assert.ok(plan && await attachHostedRoom(orm, claim.key, "test-live"));
    const buy = (ref: string, userId: string, amount = -250) =>
      openHostedBuyIn(orm, tableId, { kind: "buy_in", userId, ref, amount });
    assert.equal(await buy("too-early", "B"), null);
    const stacks = [
      ...plan.entries.map((entry) => ({ ...entry, amount: 250 })),
      ...[1, 2, 3].map((seat) => ({ ref: `cpu:${seat + 1}`, seat, amount: 250, userId: null })),
    ];
    assert.ok(await saveHostedLineup(orm, "test-live", stacks, true, true));
    assert.equal(await buy("bad-stake", "B", -100), null);
    const accepted = await buy("charged", "B");
    const refused = await buy("refused", "C");
    const pending = await buy("unresolved", "D");
    assert.ok(accepted && refused && pending);
    await settleWalletEvent(accepted.id, { status: "applied" }, { orm });
    await settleWalletEvent(refused.id, { status: "failed" }, { orm });
    assert.equal(await buy("charged", "B"), null);
    assert.ok(await saveHostedLineup(orm, "test-live", stacks, true, true));
    const live = await view("B", tableId);
    assert.deepEqual(live.cpuSeats, [1, 2, 3]);
    assert.equal(live.seats.length, 1);
    await db.execute("update hosted_table set last_seen_at = now() - interval '3 minutes' where id = ?", [tableId]);
    const refunds = await recoverHostedRoom(orm);
    assert.deepEqual(refunds?.map((row) => row.userId).sort(), ["A", "B", "D"]);
    assert.equal(refunds?.find((row) => row.ref === "charged")?.amount, 250);
    assert.equal(await recoverHostedRoom(orm), null);
    assert.equal(await buy("too-late", "B"), null);
  });

  it("replaces a CPU with a live purchase and settles only the final chips on a graceful close", async () => {
    const tableId = await readyTable(1, "choose3");
    const db = orm.em.getConnection();
    await db.execute("update hosted_table set starts_at = now() where id = ?", [tableId]);
    const claim = await claimHostedStart(orm);
    assert.ok(claim?.key);
    const plan = await hostedPlan(orm, claim.key);
    assert.ok(plan && await attachHostedRoom(orm, claim.key, "joined"));
    const hero = { ...plan.entries[0]!, amount: 250 };
    const cpu = { ref: "cpu:2", seat: 1, amount: 250, userId: null };
    await saveHostedLineup(orm, "joined", [hero, cpu], true, true);
    const debit = await openHostedBuyIn(orm, tableId, { kind: "buy_in", userId: "E", ref: "paid", amount: -250 });
    assert.ok(debit);
    await settleWalletEvent(debit.id, { status: "applied" }, { orm });
    await saveHostedLineup(orm, "joined", [
      { ...hero, amount: 175 }, { ref: "paid", seat: 1, amount: 325, userId: "E" },
    ], true, false);
    const live = await view("E", tableId);
    assert.ok(live.seats[1]?.mine);
    assert.deepEqual(live.cpuSeats, []);
    await finishHostedRoom(orm, "joined", true);
    await finishHostedRoom(orm, "joined", true);
    const cashOut = (await pendingWalletEvents("E", { orm })).filter((row) => row.ref === "paid");
    assert.deepEqual(cashOut.map((row) => row.amount), [325]);
  });

  for (const deal of ["off", "choose3"] as const) {
    it(`recovers the last stacks once after a lost room and never revives a CPU (${deal})`, async () => {
      const tableId = await readyTable(2, deal);
      const db = orm.em.getConnection();
      await db.execute("update hosted_table set starts_at = now() where id = ?", [tableId]);
      const claim = await claimHostedStart(orm);
      assert.ok(claim?.key);
      const plan = await hostedPlan(orm, claim.key);
      assert.ok(plan);
      assert.equal(await attachHostedRoom(orm, claim.key, "bound-room"), true);
      const people = plan.entries.map((entry, index) => ({ ...entry, amount: index === 0 ? 400 : 150 }));
      const cpu = { ref: "cpu:3", userId: null, seat: 2, amount: 450 };
      const bust = { ref: "cpu:4", userId: null, seat: 3, amount: 0 };
      assert.ok(await saveHostedLineup(orm, "bound-room", [...people, cpu, bust], true, false));
      assert.equal(await recoverHostedRoom(orm), null);
      assert.ok(await saveHostedLineup(orm, "bound-room", [...people, cpu], true, true));
      const live = await view("A", tableId);
      assert.deepEqual(live.cpuSeats, [2]);
      assert.ok(live.joinable && live.seats[0]?.mine);
      assert.equal(live.seats.length, 2);
      await assert.rejects(saveHostedLineup(orm, "bound-room", [...people, cpu, bust], true, true));
      const paid = people[1];
      assert.ok(paid);
      const credit = await openWalletEvent({ userId: paid.userId, kind: "cash_out", amount: paid.amount, ref: paid.ref }, { orm });
      assert.ok(credit);
      await db.execute("update hosted_table set last_seen_at = now() - interval '3 minutes' where id = ?", [tableId]);
      const results = await Promise.all([recoverHostedRoom(orm), recoverHostedRoom(orm), recoverHostedRoom(orm)]);
      assert.equal(results.filter(Boolean).length, 1);
      const credits = results.find(Boolean);
      assert.deepEqual(credits?.map(({ userId, amount }) => ({ userId, amount })), [{ userId: "A", amount: 400 }]);
      assert.equal(credits?.[0]?.ref, people[0]?.ref);
      assert.equal(await saveHostedLineup(orm, "bound-room", people, true, true), false);
      assert.equal((await view("A", tableId)).status, "done");
      // Human cash-outs less buy-ins equal virtual chips issued less CPU chips retired.
      assert.equal(credit.amount + (credits?.[0]?.amount ?? 0) - 500, 500 - cpu.amount);
    });

    for (let count = 0; count <= 4; count++) {
      it(`claims one start and refunds no-shows once with ${count} checked in (${deal})`, async () => {
        const tableId = await readyTable(count, deal);
        await orm.em.getConnection().execute("update hosted_table set starts_at = now() where id = ?", [tableId]);
        const starts = await Promise.all(Array.from({ length: 5 }, () => claimHostedStart(orm)));
        assert.equal(starts.filter(Boolean).length, 1);
        const start = starts.find(Boolean);
        assert.ok(start);
        assert.deepEqual(start.players, players.slice(0, count));
        assert.deepEqual(start.missed, players.slice(count, 4));
        assert.equal(start.code, null);
        assert.deepEqual(start.refunds.map((event) => event.userId), players.slice(count, 4));
        assert.equal(start.refunds.reduce((sum, event) => sum + event.amount, 0), (4 - count) * 250);
        if (!count) {
          assert.equal(start.key, null);
          assert.equal((await view("A", tableId)).status, "cancelled");
          return;
        }
        assert.ok(start.key);
        const plan = await hostedPlan(orm, start.key);
        assert.equal(plan?.deal, deal);
        assert.equal(plan?.entries.length, count);
        assert.equal(await attachHostedRoom(orm, start.key, "room1"), true);
        assert.equal(await attachHostedRoom(orm, start.key, "room2"), false);
        assert.equal(await hostedPlan(orm, start.key), null);
        assert.equal((await view("A", tableId)).roomId, "room1");
        await finishHostedRoom(orm, "room1", true);
        assert.equal((await view("A", tableId)).status, "done");
      });
    }
  }

  it("refunds the remaining checked-in seats on a failed room launch and revokes late starts", async () => {
    const tableId = await readyTable(2, "off");
    await orm.em.getConnection().execute("update hosted_table set starts_at = now() where id = ?", [tableId]);
    const claim = await claimHostedStart(orm);
    assert.ok(claim?.key);
    const failed = await claimHostedStart(orm, claim.key);
    assert.deepEqual(failed?.refunds.map((event) => event.userId), ["A", "B"]);
    assert.equal(await claimHostedStart(orm, claim.key), null);
    assert.equal(await attachHostedRoom(orm, claim.key, "late"), false);
    assert.equal((await view("A", tableId)).status, "cancelled");
    assert.equal((await view("A", tableId)).seats.length, 0);
  });
});
