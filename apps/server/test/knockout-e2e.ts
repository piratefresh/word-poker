/**
 * knockout-e2e.ts — one whole Knockout Sit & Go, check-in to payout, on a real Colyseus server,
 * a real Postgres and the real Wallet path (STO-1327). Only RevenueCat is faked: an in-memory
 * `COIN` ledger that honours idempotency keys, so every balance below is what a player would see.
 *
 * Its own process (it boots its own server; GameRoom.test.ts owns the shared one):
 *   TEST_DATABASE_URL=… pnpm --filter @wordpoker/server exec mocha -r tsx test/knockout-e2e.ts --exit --timeout 60000
 * or `node scripts/knockout-e2e.mjs`, which brings up a throwaway Postgres container for it.
 * Skips without a database, like the other DB-backed suites.
 */

import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { Room as ClientRoom } from "@colyseus/sdk";
import { boot, type ColyseusTestServer } from "@colyseus/testing";
import type { MikroORM } from "@mikro-orm/postgresql";
import { Client as PgClient } from "pg";
import {
  DEFAULT_PRIZE_SPLIT, GAME_EVENTS, GAME_MESSAGES, KNOCKOUT_OVER_CODE, type KnockoutStanding, type OnlineBettingAction,
} from "@wordpoker/contracts";
import {
  closeOrm, createHostedTable, readHostedTables, updateHostedSignup,
} from "@wordpoker/db";
import { applyPendingWalletChange, retryPending, type RevenueCatClient, type WalletDeps } from "@wordpoker/economy";
import { bettingBounds, type OfflineState } from "@wordpoker/game-rules";

import appConfig from "../src/app.config.js";
import { runHostedSchedule } from "../src/hosted-scheduler.js";
import { GameRoom } from "../src/rooms/GameRoom.js";
import { createTableWallet, walletStoreFor, type TableWallet } from "../src/wallet/table-wallet.js";
import { createRunTarget, openRunOrm, serverUrl, type RunTarget } from "../../../packages/db/test/run-target.js";

process.env.WORDPOKER_DETERMINISTIC_SEED = "1";

const BUY_IN = 250;
const START = 1_000;
const POOL = 2 * BUY_IN;

/** RevenueCat's `COIN` balance per customer. A repeated idempotency key applies once. */
const coins = new Map<string, number>();
const seenKeys = new Map<string, number>();
const revenueCat: RevenueCatClient = {
  async getCoinBalance(userId) { return coins.get(userId) ?? 0; },
  async adjustCoins(userId, amount, key) {
    if (seenKeys.has(key)) return seenKeys.get(key)!;
    const balance = (coins.get(userId) ?? 0) + amount;
    assert.ok(balance >= 0, `${userId} would go below zero`);
    coins.set(userId, balance);
    seenKeys.set(key, balance);
    return balance;
  },
  async listCoinGrants() { return []; },
  async deleteCustomer() {},
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(done: () => boolean | Promise<boolean>, what: string, ms = 5_000) {
  for (const end = Date.now() + ms; Date.now() < end;) {
    if (await done()) return;
    await sleep(10);
  }
  assert.fail(`timed out: ${what}`);
}

type Policy = (game: OfflineState, index: number) => OnlineBettingAction;
const allIn: Policy = () => ({ type: "allIn" });
/** Never puts chips in beyond the blinds: the seat lasts until the blinds take it. */
const checkOrFold: Policy = (game, index) =>
  bettingBounds(game.seats, game.betting!, index, game.stakes.bigBlind)!.canCheck ? { type: "check" } : { type: "fold" };

(serverUrl ? describe : describe.skip)("knockout end to end (STO-1327)", function () {
  this.timeout(120_000);
  let colyseus: ColyseusTestServer<typeof appConfig>;
  let admin: PgClient;
  let target: RunTarget;
  let orm: MikroORM;
  let directory: string;
  /** When set, the room's prize cash-outs never reach the Wallet: the process died first. */
  let deadWallet: { userId: string; amount: number; ref: string }[] | null = null;
  /** Every cash-out a room asked the Wallet for, landed or not. */
  const cashOutCalls: { userId: string; amount: number; ref: string }[] = [];
  const auth = createServer((request, response) => {
    // Bearer <user id>: a protocol fixture; joins still go through the real verifier.
    const id = request.headers.authorization?.replace(/^Bearer /, "");
    response.setHeader("content-type", "application/json");
    response.end(id?.startsWith("ko-")
      ? JSON.stringify({ user: { id }, session: { expiresAt: new Date(Date.now() + 600_000).toISOString() } })
      : "null");
  });

  before(async () => {
    await new Promise<void>((resolve) => auth.listen(0, "127.0.0.1", resolve));
    const address = auth.address();
    assert.ok(address && typeof address !== "string");
    process.env.AUTH_API_URL = `http://127.0.0.1:${address.port}`;
    colyseus = await boot(appConfig);
    admin = new PgClient({ connectionString: serverUrl });
    await admin.connect();
    target = await createRunTarget(admin, "knockout e2e");
    orm = await openRunOrm(target);
    await orm.migrator.up();
    const url = new URL(target.url);
    if (target.schema) url.searchParams.set("options", `-c search_path=${target.schema}`);
    directory = await mkdtemp(join(tmpdir(), "knockout-e2e-"));
    // After boot: the hosted scheduler must not start on its own; each test runs its passes.
    process.env.HOSTED_TABLES_ENABLED = "1";
    process.env.WORDPOKER_HISTORY_JOURNAL_DIR = directory;
    process.env.WORDPOKER_DATABASE_URL = url.toString();
    // The CPUs' beat and the word window are driven by the test; nothing else times out under it.
    process.env.WORDPOKER_SMOKE_ROOM = JSON.stringify({ seed: 1327, turnDuration: 60_000, resultsHoldMs: 60_000 });
    GameRoom.walletFromEnv = async (tableId) => {
      const real = createTableWallet({ client: revenueCat, store: walletStoreFor(orm, tableId) });
      return {
        buyIn: real.buyIn,
        async cashOut(userId, amount, ref) {
          cashOutCalls.push({ userId, amount, ref });
          if (deadWallet) deadWallet.push({ userId, amount, ref });
          else await real.cashOut(userId, amount, ref);
        },
      } satisfies TableWallet;
    };
    GameRoom.vipFromEnv = async () => null;
  });

  after(async () => {
    await colyseus?.shutdown();
    await new Promise<void>((resolve) => auth.close(() => resolve()));
    await closeOrm();
    await orm?.close(true);
    await target?.drop(admin);
    await admin?.end();
    if (directory) await rm(directory, { recursive: true, force: true });
  });

  beforeEach(() => { deadWallet = null; cashOutCalls.length = 0; });

  const wallet = (): WalletDeps => ({ client: revenueCat, store: walletStoreFor(orm) });

  /** Two funded players register (the debit goes through the Wallet), check in, and the room opens. */
  async function open(name: string) {
    const users = [`ko-${name}-a`, `ko-${name}-b`];
    for (const id of users) {
      await orm.em.getConnection().execute(`insert into "user" (id, name) values (?, ?)`, [id, id]);
      coins.set(id, START);
    }
    const tableId = await createHostedTable(users[0]!, {
      name: `Knockout ${name}`, buyIn: BUY_IN, deal: "off", visibility: "private", format: "knockout",
      split: [...DEFAULT_PRIZE_SPLIT], startsAt: new Date(Date.now() + 120_000).toISOString(),
    }, { orm });
    const [table] = await readHostedTables(users[0]!, { tableId }, { orm });
    assert.ok(table?.code);
    const refs: string[] = [];
    for (const id of users) {
      const debit = await updateHostedSignup(id, { action: "register", tableId, code: table.code, version: 0 }, { orm });
      assert.ok(debit.ok && debit.event?.ref, `${id} registers`);
      refs.push(debit.event.ref);
      assert.equal((await applyPendingWalletChange(debit.event, wallet())).applied, true);
      assert.ok((await updateHostedSignup(id, { action: "check-in", tableId, version: 1 }, { orm })).ok, `${id} checks in`);
    }
    assert.deepEqual(users.map((id) => coins.get(id)), [START - BUY_IN, START - BUY_IN]);
    await orm.em.getConnection().execute("update hosted_table set starts_at = now() where id = ?", [tableId]);
    await runHostedSchedule(orm, undefined, wallet());
    const [live] = await readHostedTables(users[0]!, { tableId }, { orm });
    assert.ok(live?.roomId && live.status === "open", "the scheduler opened the room");
    const room = colyseus.getRoomById<GameRoom>(live.roomId);
    assert.ok(room);
    const clients: ClientRoom[] = [];
    const standings = new Map<ClientRoom, KnockoutStanding[]>();
    const leaves = new Map<ClientRoom, number>();
    for (const id of users) {
      colyseus.sdk.auth.token = id;
      const client = await colyseus.connectTo(room);
      standings.set(client, []);
      client.onMessage("*", () => {});
      client.onMessage(GAME_EVENTS.knockout, (standing: KnockoutStanding) => standings.get(client)!.push(standing));
      client.onLeave((code) => leaves.set(client, code));
      clients.push(client);
    }
    await until(() => room["game"] !== null, "the first hand deals");
    assert.equal(room["game"]!.seats.length, 4, "two humans and two CPUs");
    assert.equal(room["hosted"]!.cpus.size, 2);
    return { room, tableId, users, refs, clients, standings, leaves };
  }

  type Table = Awaited<ReturnType<typeof open>>;

  /**
   * Plays the hand in progress to payout. A connected human acts through its own socket by
   * `policy`; CPUs and away seats move on the room's own tick, only without the 850 ms beat.
   */
  async function playHand({ room, clients }: Table, policy: Policy, observe?: (game: OfflineState) => void) {
    for (let step = 0; step < 400; step++) {
      const game = room["game"];
      assert.ok(game, "a hand is in progress");
      observe?.(game);
      if (game.phase === "payout") return;
      const index = game.toActIndex;
      const actor = index === null ? undefined : game.seats[index];
      const person = actor && room["bindings"].get(actor.id);
      const client = person?.connected ? clients.find((item) => item.sessionId === actor!.id) : undefined;
      if (game.betting && client && index !== null) {
        client.send(GAME_MESSAGES.betting, policy(game, index));
        await until(() => room["game"] !== game, `${actor!.id} acted`);
      } else {
        room["hosted"]!.nextMoveAt = 0;
        room["onTick"]();
        if (game.wordWindow?.status === "open" && game === room["game"]) room["authoritative"].timeoutWords(game.endsAtMs);
        if (game === room["game"]) await sleep(1);
      }
    }
    assert.fail("the hand did not pay out");
  }

  async function settle(room: GameRoom) {
    await until(() => !room["settlements"].pending && !room["hosted"]!.pending, "the hand's records are durable");
    await room["hosted"]!.idle();
  }

  /** Quiet through the first blind rise (hand 5), then all in every time: the game ends fast. */
  const quietThenAllIn = (table: Table): Policy => (game, index) =>
    (table.room["knockout"]!.hand > 5 ? allIn : checkOrFold)(game, index);

  /** Plays hands until the Knockout is over. The results hold is left running; `close` ends it. */
  async function playToEnd(table: Table, policy: Policy, observe?: (game: OfflineState) => void) {
    const knockout = table.room["knockout"]!;
    for (let hand = 0; hand < 200; hand++) {
      await playHand(table, policy, observe);
      await settle(table.room);
      if (knockout.over) return hand + 1;
      table.room["autoDeal"]();
      if (knockout.over) return hand + 1;
    }
    assert.fail("the knockout did not end in 200 hands");
  }

  /** The results countdown runs out: an ended Knockout closes its table. */
  /** The ended game holds its final standing up, then closes once the hold has run out. */
  function close(room: GameRoom) {
    if (!room["hosted"]!.closing) {
      room["autoDeal"]();
      assert.equal(room["hosted"]!.closing, false, "the final standing stays up first");
      room["knockoutClosesAt"] = 1;
      room["autoDeal"]();
    }
    assert.equal(room["hosted"]!.closing, true);
  }

  async function status(tableId: string) {
    const [row] = await orm.em.getConnection().execute<{ status: string }[]>(
      "select status from hosted_table where id = ?", [tableId]);
    return row!.status;
  }

  /** Every Wallet row the table wrote, per player. Nothing may be left pending or failed. */
  async function ledger(refs: readonly string[]) {
    const rows = await orm.em.getConnection().execute<{ user_id: string; kind: string; amount: number; status: string }[]>(
      `select user_id, kind, amount, status from wallet_event where ref in (${refs.map(() => "?").join(",")})
        order by user_id, kind`, [...refs]);
    assert.deepEqual(rows.filter((row) => row.status !== "applied"), [], "no wallet row left pending or failed");
    return rows;
  }

  async function noPending(users: readonly string[]) {
    await until(async () => {
      const [row] = await orm.em.getConnection().execute<{ n: number }[]>(
        `select count(*)::int as n from wallet_event where status = 'pending' and user_id in (?, ?)`, [...users]);
      return row!.n === 0;
    }, "the wallet rows settle");
  }

  /** Coins out of the humans' wallets: exactly the pool, once. */
  function assertConserved(users: readonly string[], paid: Record<string, number>) {
    const after = users.map((id) => coins.get(id)!);
    assert.deepEqual(after, users.map((id) => START - BUY_IN + (paid[id] ?? 0)), "wallet = before − buy-in + prize");
    assert.equal(after.reduce((sum, value) => sum + value, 0), START * users.length, "total Coins across the humans unchanged");
  }

  function prizesByUser(table: Table): Record<string, number> {
    const prizes = table.room["knockout"]!.prizes!;
    return Object.fromEntries(table.users.map((id, index) => [id, prizes[table.clients[index]!.sessionId] ?? 0]));
  }

  /** Simulates the process dying: nothing it would still do reaches the database or the Wallet. */
  async function crash(room: GameRoom) {
    await room["hosted"]!.idle();
    room["hosted"]!.lost = true;
    deadWallet = [];
    await room.disconnect();
  }

  /** Another worker's scheduler pass, once the dead room's lease has run out. */
  async function recover(tableId: string, users: readonly string[]) {
    await orm.em.getConnection().execute(
      "update hosted_table set last_seen_at = now() - interval '3 minutes' where id = ?", [tableId]);
    await runHostedSchedule(orm, undefined, wallet());
    await noPending(users);
  }

  it("1. two players play a whole Knockout against two CPUs; the pool is paid as prizes, once", async () => {
    const table = await open("full");
    const hands = await playToEnd(table, quietThenAllIn(table));
    assert.ok(hands > 5, "it went past the first blind level");
    const knockout = table.room["knockout"]!;
    assert.ok(knockout.stillIn().length <= 1 || knockout.stillIn().every((id) => id.startsWith("cpu")),
      "it ended because one seat was left, or no human was");
    close(table.room);
    await until(async () => await status(table.tableId) === "done", "the table closes as done");
    await until(() => table.clients.every((client) => table.leaves.has(client)), "both clients are let go");
    assert.deepEqual(table.clients.map((client) => table.leaves.get(client)), [KNOCKOUT_OVER_CODE, KNOCKOUT_OVER_CODE]);
    // The results each player was shown: everyone placed, prizes add up to the pool.
    for (const client of table.clients) {
      const last = table.standings.get(client)!.at(-1)!;
      assert.equal(last.over, true);
      assert.equal(last.pool, POOL);
      assert.equal(last.places.length, 4, "every seat is placed");
      assert.ok(last.places.every((place) => place.place >= 1 && place.place <= 4));
      assert.equal(Math.min(...last.places.map((place) => place.place)), 1);
      const prizes = last.places.filter((place) => place.prize !== null).map((place) => place.prize!);
      assert.equal(prizes.length, 2, "only humans are paid");
      assert.equal(prizes.reduce((sum, prize) => sum + prize, 0), POOL);
    }
    const paid = prizesByUser(table);
    assert.equal(Object.values(paid).reduce((sum, prize) => sum + prize, 0), POOL);
    await noPending(table.users);
    assertConserved(table.users, paid);
    const rows = await ledger(table.refs);
    assert.equal(rows.filter((row) => row.kind === "buy_in").length, 2);
    assert.deepEqual(
      rows.filter((row) => row.kind === "cash_out").map((row) => [row.user_id, row.amount]),
      table.users.filter((id) => paid[id]! > 0).map((id) => [id, paid[id]]),
    );
    console.log(`      run 1: ${hands} hands, prizes ${JSON.stringify(paid)}`);
  });

  it("2. a player who drops mid-game is folded whenever action reaches them, never removed, and placed", async () => {
    const table = await open("drop");
    // Both humans only ever pay blinds; the one dropped is the one whose blinds come round first.
    const [away] = table.clients as [ClientRoom, ClientRoom];
    const awayId = away.sessionId;
    const engine = table.room["authoritative"];
    const dispatch = engine.dispatch.bind(engine);
    const awayActions: { type: string; source: string | undefined }[] = [];
    engine.dispatch = (action, nowMs, source) => {
      const state = engine.state;
      const actor = state?.toActIndex == null ? undefined : state.seats[state.toActIndex]?.id;
      if (actor === awayId && state?.betting && action.type !== "timeoutWords" && action.type !== "deal") {
        awayActions.push({ type: action.type, source });
      }
      dispatch(action, nowMs, source);
    };
    const binding = table.room["bindings"].get(awayId)!;
    away.reconnection.enabled = false;
    away.connection.close();
    await until(() => !binding.connected, "the drop lands");
    const awayHands = new Set<number>();
    const hands = await playToEnd(table, checkOrFold, (game) => {
      assert.equal(table.room["bindings"].get(awayId), binding, "the away seat is never removed");
      assert.equal(binding.present, true);
      assert.ok(table.room.state.seats.has(awayId), "the away seat stays on the felt");
      if (game.seats.some((item) => item.id === awayId)) awayHands.add(table.room["knockout"]!.hand);
    });
    assert.ok(awayActions.length > 0, "action reached the away seat");
    assert.deepEqual(
      [...new Set(awayActions.map((action) => `${action.type}/${action.source}`))], ["foldTurn/disconnect"],
      "the away seat only ever folded, at once, as away",
    );
    const knockout = table.room["knockout"]!;
    assert.ok(knockout.over);
    assert.ok(knockout.places[awayId] !== undefined, "the away seat is placed");
    assert.equal(binding.tableStack, 0, "the away seat was blinded out");
    assert.ok(knockout.places[awayId]! > 1);
    close(table.room);
    await until(async () => await status(table.tableId) === "done", "the table closes as done");
    const paid = prizesByUser(table);
    await noPending(table.users);
    assertConserved(table.users, paid);
    await ledger(table.refs);
    console.log(`      run 2: ${hands} hands, away seat dealt ${awayHands.size}, folded ${awayActions.length}×, `
      + `place ${knockout.places[awayId]}, stack ${binding.tableStack}, places ${JSON.stringify(knockout.places)}, prizes ${JSON.stringify(paid)}`);
  });

  it("3a. the process dies mid-hand: recovery refunds each buy-in once, and pays no prize", async () => {
    const table = await open("crash");
    await playHand(table, checkOrFold);
    await settle(table.room);
    table.room["autoDeal"]();
    assert.equal(table.room["game"]!.phase, "preflop");
    assert.equal(table.room["knockout"]!.over, false);
    await crash(table.room);
    assert.equal(await status(table.tableId), "open", "nothing closed the table");
    await recover(table.tableId, table.users);
    assert.equal(await status(table.tableId), "done");
    await recover(table.tableId, table.users);
    for (const id of table.users) await retryPending(id, wallet());
    assertConserved(table.users, Object.fromEntries(table.users.map((id) => [id, BUY_IN])));
    const rows = await ledger(table.refs);
    assert.deepEqual(rows.filter((row) => row.kind === "cash_out").map((row) => row.amount), [BUY_IN, BUY_IN]);
    assert.deepEqual(deadWallet, []);
  });

  it("3b. the room loses its lease mid-game: recovery refunds, and the stale room's prizes are refused", async () => {
    const table = await open("lease");
    await playHand(table, checkOrFold);
    await settle(table.room);
    table.room["autoDeal"]();
    // The process stalls: no heartbeat reaches Postgres, so another worker recovers the table.
    table.room["hosted"]!.heartbeatAt = Number.POSITIVE_INFINITY;
    await table.room["hosted"]!.idle();
    await recover(table.tableId, table.users);
    assert.equal(await status(table.tableId), "done");
    assertConserved(table.users, Object.fromEntries(table.users.map((id) => [id, BUY_IN])));
    // The stale room wakes up and both humans leave: that ends its Knockout and fixes prizes,
    // which it tries to pay under the same refs. The database's one-cash-out-per-ref refuses them.
    const disposed = new Promise<void>((resolve) => table.room["_events"].once("disconnect", resolve));
    await Promise.all(table.clients.map((client) => client.leave()));
    await until(() => table.room["knockout"]!.over, "the stale room fixes prizes");
    assert.equal(Object.values(table.room["knockout"]!.prizes!).reduce((sum, prize) => sum + prize, 0), POOL);
    const prizes = prizesByUser(table);
    await until(() => table.room["hosted"]!.lost, "the stale room learns it lost the table");
    assert.deepEqual(
      cashOutCalls.map((row) => [row.userId, row.amount]).sort(),
      table.users.filter((id) => prizes[id]! > 0).map((id) => [id, prizes[id]]).sort(),
      "the stale room did try to pay its prizes",
    );
    await Promise.race([disposed, sleep(3_000)]);
    await until(() => table.room["cashOuts"].size === 0, "the stale room's cash-outs finish");
    await noPending(table.users);
    assertConserved(table.users, Object.fromEntries(table.users.map((id) => [id, BUY_IN])));
    const rows = await ledger(table.refs);
    assert.deepEqual(rows.filter((row) => row.kind === "cash_out").map((row) => row.amount), [BUY_IN, BUY_IN]);
  });

  it("3c. the process dies after prizes are fixed, before any is paid: recovery pays each prize once, no refund", async () => {
    const table = await open("prizes");
    deadWallet = [];
    const knockout = table.room["knockout"]!;
    await playToEnd(table, quietThenAllIn(table));
    assert.ok(knockout.over);
    const paid = prizesByUser(table);
    assert.ok(Object.values(paid).some((prize) => prize !== BUY_IN), "prizes that a refund cannot be mistaken for");
    // The room did try to pay; none of it landed.
    assert.deepEqual(
      deadWallet.map((row) => [row.userId, row.amount]).sort(),
      table.users.filter((id) => paid[id]! > 0).map((id) => [id, paid[id]]).sort(),
    );
    await crash(table.room);
    assert.deepEqual(table.users.map((id) => coins.get(id)), [START - BUY_IN, START - BUY_IN]);
    await recover(table.tableId, table.users);
    await recover(table.tableId, table.users);
    for (const id of table.users) await retryPending(id, wallet());
    assertConserved(table.users, paid);
    const rows = await ledger(table.refs);
    assert.deepEqual(
      rows.filter((row) => row.kind === "cash_out").map((row) => [row.user_id, row.amount]),
      table.users.filter((id) => paid[id]! > 0).map((id) => [id, paid[id]]),
    );
    console.log(`      run 3c: prizes ${JSON.stringify(paid)}`);
  });
});
