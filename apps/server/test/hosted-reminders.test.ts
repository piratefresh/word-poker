import assert from "node:assert/strict";
import type { MikroORM } from "@mikro-orm/postgresql";
import { Client } from "pg";
import {
  attachHostedRoom, createHostedTable, notifyUsers, readHostedTables, savePushToken, settleWalletEvent,
  updateHostedSignup,
} from "@wordpoker/db";

import { runHostedSchedule } from "../src/hosted-scheduler.js";
import { createRunTarget, openRunOrm, serverUrl, type RunTarget } from "../../../packages/db/test/run-target.js";

interface Push {
  to: string;
  title: string;
  body: string;
  data: { url: string };
  expiration: number;
}

(serverUrl ? describe : describe.skip)("hosted reminders", () => {
  let admin: Client;
  let target: RunTarget;
  let orm: MikroORM;
  const users = ["paid", "interested", "reminder", "muted", "seat-only", "no-device"];
  const sent: Push[] = [];
  const pending: Promise<void>[] = [];

  before(async () => {
    admin = new Client({ connectionString: serverUrl });
    await admin.connect();
    target = await createRunTarget(admin, "hosted reminders");
    orm = await openRunOrm(target);
    await orm.migrator.up();
    for (const id of users) {
      await orm.em.getConnection().execute('insert into "user" (id, name, "notifyHostedTables") values (?, ?, ?)',
        [id, id, id !== "muted"]);
      if (id !== "no-device") await savePushToken(id, `ExponentPushToken[${id}]`, { orm });
    }
  });

  after(async () => {
    await orm?.close(true);
    await target?.drop(admin);
    await admin?.end();
  });

  // Use the real account preferences, token lookup and Expo payload. Mock only the network.
  const push: typeof notifyUsers = (ids, kind, message, options) => {
    const result = notifyUsers(ids, kind, message, { ...options, fetch: async (_, init) => {
      const batch = JSON.parse(String(init?.body)) as Push[];
      sent.push(...batch);
      return Response.json({ data: batch.map(() => ({ status: "ok" })) });
    } });
    pending.push(result);
    return result;
  };

  const tick = async () => {
    const run = () => runHostedSchedule(orm, (key) => attachHostedRoom(orm, key, "hosted-room"), undefined, push);
    await Promise.all([run(), run(), run()]);
    await Promise.all(pending.splice(0));
    return sent.splice(0);
  };

  it("sends one private check-in link per eligible device and a separate opening push only to seats", async () => {
    const tableId = await createHostedTable("paid", {
      name: "Sunday words", deal: "off", buyIn: 250, visibility: "private", format: "cash", split: [],
      startsAt: new Date(Date.now() + 3600_000).toISOString(),
    }, { orm });
    const [table] = await readHostedTables("paid", { tableId }, { orm });
    assert.ok(table?.code);
    const target = { tableId, code: table.code };
    const paid = ["paid", "seat-only", "muted"];
    for (const id of paid) {
      const result = await updateHostedSignup(id, { ...target, action: "register", version: 0 }, { orm });
      assert.ok(result.ok && result.event);
      await settleWalletEvent(result.event.id, { status: "applied" }, { orm });
    }
    for (const id of ["paid", "interested"]) {
      assert.ok((await updateHostedSignup(id, { ...target, action: "interested", interested: true }, { orm })).ok);
    }
    for (const id of ["reminder", "seat-only", "no-device"]) {
      const result = await updateHostedSignup(id, { ...target, action: "reminder", reminder: id !== "seat-only" }, { orm });
      assert.deepEqual(result, { ok: true, event: null });
    }
    for (const id of users) {
      const [view] = await readHostedTables(id, target, { orm });
      assert.equal(view?.pushStatus, id === "no-device" ? "no-device" : id === "muted" ? "muted" : "enabled");
    }
    assert.deepEqual(await tick(), []);
    const start = Date.now() + 599_000;
    const moveStart = (ms: number) => orm.em.getConnection().execute("update hosted_table set starts_at = ? where id = ?",
      [new Date(ms).toISOString(), tableId]);
    await moveStart(start);
    const invites = await tick();
    assert.deepEqual(invites.map((p) => p.to).sort(), ["interested", "paid", "reminder"].map((id) => `ExponentPushToken[${id}]`));
    for (const message of invites) {
      assert.equal(message.title, "Check-in is open");
      assert.match(message.body, /Sunday words starts in 10 min/);
      assert.equal(message.data.url, `wordpoker://hosted?code=${target.code}`);
      assert.equal(message.expiration, Math.floor(start / 1000));
    }
    assert.deepEqual(await tick(), []);
    for (const id of paid) {
      assert.ok((await updateHostedSignup(id, { tableId, action: "check-in", version: 1 }, { orm })).ok);
    }
    const now = Date.now();
    await moveStart(now);
    const seats = await tick();
    assert.deepEqual(seats.map((p) => p.to).sort(), ["ExponentPushToken[paid]", "ExponentPushToken[seat-only]"]);
    for (const message of seats) {
      assert.equal(message.title, "Your table is open");
      assert.equal(message.data.url, `wordpoker://hosted?tableId=${tableId}`);
      assert.ok(message.expiration >= Math.floor(now / 1000) + 60 && message.expiration <= Math.floor(Date.now() / 1000) + 60);
    }
    assert.deepEqual(await tick(), []);
  });
});
