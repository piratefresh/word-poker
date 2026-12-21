import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { ColyseusTestServer } from "@colyseus/testing";
import type { MikroORM } from "@mikro-orm/postgresql";
import { KNOCKOUT_STARTING_STACK, replayHand, type OfflineState } from "@wordpoker/game-rules";
import { Client } from "pg";
import {
  DEFAULT_PRIZE_SPLIT, GAME_EVENTS, GAME_MESSAGES, isHostedCpu, type HostedTableOptions, type KnockoutStanding,
} from "@wordpoker/contracts";
import {
  closeOrm, createHostedTable, readHistoryHands, readHostedTables, settleWalletEvent, updateHostedSignup,
} from "@wordpoker/db";

import type appConfig from "../src/app.config.js";
import { runHostedSchedule } from "../src/hosted-scheduler.js";
import { GameRoom } from "../src/rooms/GameRoom.js";
import { createRunTarget, openRunOrm, serverUrl, type RunTarget } from "../../../packages/db/test/run-target.js";

/** Reuse the suite's one real matchmaker, session verifier and sockets. No payment traffic. */
export function hostedRoomTests(server: () => ColyseusTestServer<typeof appConfig>) {
  (serverUrl ? describe : describe.skip)("hosted rooms", () => {
    let admin: Client;
    let target: RunTarget;
    let orm: MikroORM;
    let directory: string;
    const bought: unknown[] = [];
    const rewarded: string[] = [];
    const returned: { id: string; amount: number; ref: string }[] = [];
    const originalWallet = GameRoom.walletFromEnv;
    const originalVip = GameRoom.vipFromEnv;
    const env = ["HOSTED_TABLES_ENABLED", "WORDPOKER_HISTORY_JOURNAL_DIR", "WORDPOKER_DATABASE_URL", "WORDPOKER_SMOKE_ROOM"];
    const saved = env.map((key) => process.env[key]);

    before(async () => {
      admin = new Client({ connectionString: serverUrl });
      await admin.connect();
      target = await createRunTarget(admin, "hosted rooms");
      orm = await openRunOrm(target);
      await orm.migrator.up();
      await orm.em.getConnection().execute(`insert into "user" (id, name) values
        ('same-account','Ada'), ('second-account','Bea'), ('third-account','Cai'), ('fourth-account','Dee')`);
      const url = new URL(target.url);
      if (target.schema) url.searchParams.set("options", `-c search_path=${target.schema}`);
      directory = await mkdtemp(join(tmpdir(), "hosted-room-"));
      process.env.HOSTED_TABLES_ENABLED = "1";
      process.env.WORDPOKER_HISTORY_JOURNAL_DIR = directory;
      process.env.WORDPOKER_DATABASE_URL = url.toString();
      process.env.WORDPOKER_SMOKE_ROOM = JSON.stringify({ seed: 408, resultsHoldMs: 60_000 });
      GameRoom.walletFromEnv = async () => ({
        async buyIn(id, amount, ref) { bought.push({ id, amount, ref }); return "paid"; },
        async cashOut(id, amount, ref) { returned.push({ id, amount, ref }); },
      });
      const award = { added: 0, play: 0, word: 0, bet: 0, state: { points: 0, tier: 0, playToday: 0 }, tierUp: null };
      GameRoom.vipFromEnv = async () => ({
        async hand(userId) { rewarded.push(userId); return award; },
        async match() { return award; },
      });
    });

    beforeEach(() => { bought.length = 0; returned.length = 0; rewarded.length = 0; });
    after(async () => {
      await server().cleanup();
      GameRoom.walletFromEnv = originalWallet;
      GameRoom.vipFromEnv = originalVip;
      env.forEach((key, index) => {
        if (saved[index] === undefined) delete process.env[key];
        else process.env[key] = saved[index];
      });
      await closeOrm();
      await orm?.close(true);
      await target?.drop(admin);
      await admin?.end();
      if (directory) await rm(directory, { recursive: true, force: true });
    });

    async function open(deal: HostedTableOptions["deal"], users = ["same-account"], format: HostedTableOptions["format"] = "cash") {
      const tableId = await createHostedTable("same-account", {
        name: "Friday words", buyIn: 250, deal, visibility: "private", format,
        split: format === "knockout" ? [...DEFAULT_PRIZE_SPLIT] : [],
        startsAt: new Date(Date.now() + 120_000).toISOString(),
      }, { orm });
      const [table] = await readHostedTables("same-account", { tableId }, { orm });
      assert.ok(table?.code);
      const refs: string[] = [];
      for (const user of users) {
        const debit = await updateHostedSignup(user, { action: "register", tableId, code: table.code, version: 0 }, { orm });
        assert.ok(debit.ok && debit.event?.ref);
        refs.push(debit.event.ref);
        await settleWalletEvent(debit.event.id, { status: "applied" }, { orm });
        assert.ok((await updateHostedSignup(user, { action: "check-in", tableId, version: 1 }, { orm })).ok);
      }
      await orm.em.getConnection().execute("update hosted_table set starts_at = now() where id = ?", [tableId]);
      await Promise.all([runHostedSchedule(orm), runHostedSchedule(orm), runHostedSchedule(orm)]);
      const [live] = await readHostedTables("same-account", { tableId }, { orm });
      assert.ok(live?.roomId && live.status === "open");
      const room = server().getRoomById<GameRoom>(live.roomId);
      assert.ok(room);
      return { room, tableId, refs, code: table.code };
    }

    for (const deal of ["off", "choose3"] as const) {
      it(`${deal}: uses the prepaid stack, plays CPUs and replaces one only for a confirmed buy-in`, async () => {
        const { room, refs, tableId, code } = await open(deal);
        const sdk = server();
        sdk.sdk.auth.token = "second-session";
        await assert.rejects(sdk.connectTo(room, { userId: "same-account", seat: 0 }));
        assert.equal(room.state.seats.size, 0);
        sdk.sdk.auth.token = "same-session";
        const human = await sdk.connectTo(room);
        assert.equal(room.state.table.smallBlind, 2);
        assert.equal(room.state.table.bigBlind, 5);
        assert.equal(room.state.table.powerUps.deal, deal);
        assert.equal(room.state.seats.size, 4);
        assert.equal(room.state.seats.get(human.sessionId)?.seat, 0);
        assert.equal(room["hosted"]?.cpus.size, 3);
        assert.deepEqual(bought, []);
        const cpuStacks = () => [...room["hosted"]!.cpus.values()].map((seat) => [seat.playerId, seat.tableStack]);
        const before = cpuStacks();
        human.reconnection.minUptime = 0;
        human.reconnection.minDelay = 1;
        human.reconnection.maxDelay = 5;
        human.reconnection.backoff = () => 1;
        const back = new Promise<void>((resolve) => human.onReconnect(resolve));
        human.connection.close();
        await back;
        assert.deepEqual(cpuStacks(), before);
        assert.equal(room["bindings"].get(human.sessionId)?.walletRef, refs[0]);
        assert.deepEqual(bought, []);
        const start = room["game"];
        assert.ok(start && start.seats.every((seat) => seat.stack + seat.committedHand === 250));
        const engine = room["authoritative"];
        const build = engine.handRecord.bind(engine);
        let replayed = false;
        engine.handRecord = (settled, identity) => {
          const record = build(settled, identity);
          replayed = replayHand(record, start.dictionary).ok;
          return record;
        };
        // Accelerate only the CPU beat. Every bet, pick and word still goes through the engine.
        for (let count = 0; count < 100; count++) {
          const game: OfflineState | null = engine.state;
          assert.ok(game);
          if (game.phase === "payout") break;
          const draw = game.powers?.draw;
          const hero = draw?.slots.find((slot) => slot.playerId === human.sessionId);
          if (draw?.status === "open" && hero?.picked === null) {
            room["authoritative"].dispatch({ type: "pickPower", playerId: human.sessionId, powerUpId: hero.offers[0]! }, room.clock.currentTime);
          } else if (draw?.status !== "open" && game.toActIndex !== null && game.seats[game.toActIndex]?.id === human.sessionId) {
            room.messages.betting(room["bindings"].get(human.sessionId)!.client, { type: "fold" });
          } else {
            room["hosted"]!.nextMoveAt = 0;
            room["onTick"]();
            if (game.wordWindow?.status === "open" && game === room["game"]) room["authoritative"].timeoutWords(game.endsAtMs);
          }
        }
        assert.equal(room["game"]?.phase, "payout");
        assert.ok(replayed);
        assert.equal(room["settlements"]["unwritable"], false);
        await room["settlements"].idle();
        const [hand] = await orm.em.getConnection().execute<{ ranked: boolean; bots: number }[]>(`
          select h.ranked, count(*) filter (where a.source = 'bot')::int as bots
          from game_hand h join hand_action a on h.id = a.hand_id
          where h.session_id = ? group by h.ranked`, [room["sessionId"]]);
        assert.ok(hand && !hand.ranked && hand.bots > 0);
        assert.deepEqual(rewarded, ["same-account"]);
        rewarded.length = 0;
        sdk.sdk.auth.token = "second-session";
        await assert.rejects(sdk.connectTo(room));
        await assert.rejects(sdk.connectTo(room, { hostedTableId: tableId, buyIn: 250, code: "WRONG" }));
        assert.deepEqual(bought, []);
        const second = await sdk.connectTo(room, { hostedTableId: tableId, buyIn: 250, code });
        assert.equal(bought.length, 1);
        assert.equal(room["hosted"]?.cpus.size, 2);
        assert.equal(room["bindings"].get(second.sessionId)?.tableStack, 250);
        assert.equal([...room.state.seats.keys()].filter(isHostedCpu).length, 2);
        await room["hosted"]?.idle();
        const [live] = await readHostedTables("second-account", { tableId }, { orm });
        assert.ok(live?.joinable && live.seats.some((seat) => seat.mine));
        assert.deepEqual(live.cpuSeats, [2, 3]);
        for (const token of ["third-session", "fourth-session"]) {
          sdk.sdk.auth.token = token;
          await sdk.connectTo(room, { hostedTableId: tableId, buyIn: 250, code });
        }
        await room["hosted"]?.idle();
        assert.equal(room["hosted"]?.cpus.size, 0);
        assert.equal(bought.length, 3);
        const mixedSession = room["sessionId"];
        room["autoDeal"]();
        assert.notEqual(room["sessionId"], mixedSession);
        assert.ok(engine.state?.seats.every((seat) => !isHostedCpu(seat.id)));
        const draw = engine.state?.powers?.draw;
        if (draw?.status === "open") {
          room["now"] = () => draw.endsAtMs;
          room["onTick"]();
        }
        for (let fold = 0; fold < 3; fold++) {
          const state = engine.state;
          assert.ok(state && state.toActIndex !== null);
          const actor = state.seats[state.toActIndex]!;
          room.messages.betting(room["bindings"].get(actor.id)!.client, { type: "fold" });
        }
        assert.equal(engine.state?.phase, "payout");
        await room["settlements"].idle();
        const [humans] = await orm.em.getConnection().execute<{ ranked: boolean }[]>(
          "select ranked from game_hand where session_id = ?", [room["sessionId"]],
        );
        assert.equal(humans?.ranked, true);
        assert.deepEqual(rewarded.sort(), ["fourth-account", "same-account", "second-account", "third-account"]);
        await room.disconnect();
        assert.equal(returned.filter((row) => row.ref === refs[0]).length, 1);
        assert.equal(returned.length, 4);
        const [ledger] = await orm.em.getConnection().execute<{ removed: number }[]>(
          "select sum(amount)::int as removed from hosted_table_stack where table_id = ? and user_id is null", [tableId],
        );
        assert.equal(returned.reduce((sum, row) => sum + row.amount, 0) - 1000, 750 - ledger!.removed);
        const [finished] = await readHostedTables("same-account", { tableId }, { orm });
        assert.equal(finished?.status, "done");
      });
    }

    for (const deal of ["off", "choose3"] as const) {
      it(`${deal}: gives the last player one minute for an opponent, then closes and returns all stacks once`, async () => {
        const accounts = ["same", "second", "third", "fourth"];
        const { room, refs, tableId } = await open(deal, accounts.map((name) => `${name}-account`));
        const sdk = server();
        const clients = [];
        for (const name of accounts) {
          sdk.sdk.auth.token = `${name}-session`;
          clients.push(await sdk.connectTo(room));
        }
        assert.equal(room.state.hosted, true);
        assert.equal(room.state.closesAt, 0);
        assert.equal(room["hosted"]!.cpus.size, 0);
        const draw = room["game"]?.powers?.draw;
        let now = draw?.endsAtMs ?? room.clock.currentTime;
        room["now"] = () => now;
        if (draw?.status === "open") room["onTick"]();
        for (let fold = 0; fold < 3; fold++) {
          const hand = room["game"];
          assert.ok(hand && hand.toActIndex !== null);
          const actor = hand.seats[hand.toActIndex]!;
          room.messages.betting(room["bindings"].get(actor.id)!.client, { type: "fold" });
        }
        await room["settlements"].idle();
        await Promise.all(clients.slice(1).map((client) => client.leave()));
        await room.waitForNextPatch();
        await room["hosted"]!.idle();
        room["autoDeal"]();
        assert.equal(room.state.closesAt, now + 60_000);
        const first = clients[0]!;
        const left = new Promise<number>((resolve) => first.onLeave(resolve));
        const disposed = once(room["_events"], "disconnect");
        now += 59_999;
        room["project"]();
        room["onTick"]();
        assert.equal(room.state.closesAt, now + 1);
        assert.equal(room["hosted"]!.closing, false);
        now++;
        room["onTick"]();
        assert.equal(await left, 4404);
        await disposed;
        assert.deepEqual(returned.map((entry) => entry.ref).sort(), refs.sort());
        assert.equal(returned.reduce((sum, entry) => sum + entry.amount, 0), 1000);
        const [closed] = await readHostedTables("same-account", { tableId }, { orm });
        assert.equal(closed?.status, "done");
      });
    }

    it("returns an unclaimed reservation once and never runs a CPU-only game", async () => {
      const { room, tableId, refs } = await open("off");
      room["now"] = () => room["hosted"]!.arrivalDeadline;
      room["onTick"]();
      room["onTick"]();
      assert.equal(room["game"], null);
      assert.deepEqual(returned, [{ id: "same-account", amount: 250, ref: refs[0] }]);
      await room.disconnect();
      assert.equal(returned.length, 1);
      const [cancelled] = await readHostedTables("same-account", { tableId }, { orm });
      assert.equal(cancelled?.status, "cancelled");
    });

    it("waits for the other checked-in player and ignores an attempt to unready a prepaid seat", async () => {
      const { room, refs } = await open("off", ["same-account", "second-account"]);
      const sdk = server();
      sdk.sdk.auth.token = "second-session";
      const player = await sdk.connectTo(room);
      player.send(GAME_MESSAGES.ready, { ready: false });
      assert.equal(room["game"], null);
      assert.equal(room.state.seats.get(player.sessionId)?.seat, 1);
      sdk.sdk.auth.token = "same-session";
      await sdk.connectTo(room);
      assert.equal(room.state.phase, "preflop");
      assert.equal(room["hosted"]?.cpus.size, 2);
      assert.deepEqual(bought, []);
      await room.disconnect();
      assert.deepEqual(returned.map((row) => row.ref).sort(), refs.sort());
    });

    /** Plays the hand in progress to payout: a connected person folds on their turn, CPUs move on the room's beat. */
    function playOut(room: GameRoom) {
      for (let step = 0; step < 300; step++) {
        const game = room["game"];
        assert.ok(game);
        if (game.phase === "payout") return;
        const actor = game.toActIndex === null ? undefined : game.seats[game.toActIndex];
        const person = actor && room["bindings"].get(actor.id);
        if (game.betting && person?.connected) {
          room.messages.betting(person.client, { type: "fold" });
        } else {
          room["hosted"]!.nextMoveAt = 0;
          room["onTick"]();
          if (game.wordWindow?.status === "open" && game === room["game"]) room["authoritative"].timeoutWords(game.endsAtMs);
        }
      }
      assert.fail("the hand did not pay out");
    }

    async function settle(room: GameRoom) {
      await room["settlements"].idle();
      await room["hosted"]!.idle();
    }

    async function drop(room: GameRoom, client: { sessionId: string; reconnection: { enabled: boolean }; connection: { close(): void } }) {
      const binding = room["bindings"].get(client.sessionId)!;
      client.reconnection.enabled = false;
      client.connection.close();
      while (binding.connected) await new Promise((resolve) => setTimeout(resolve, 10));
    }

    /** The room closes on its own once a Knockout is over; this waits for its close to land. */
    async function closed(tableId: string) {
      for (let tries = 0; tries < 200; tries++) {
        const [table] = await readHostedTables("same-account", { tableId }, { orm });
        if (table?.status === "done") return;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      assert.fail("the knockout table did not close");
    }

    it("knockout: seats everyone on 1,000 chips, ignores sit-out and raises the blinds on hand 5", async () => {
      const { room, tableId } = await open("off", ["same-account"], "knockout");
      const sdk = server();
      sdk.sdk.auth.token = "same-session";
      const human = await sdk.connectTo(room);
      const standings: KnockoutStanding[] = [];
      human.onMessage(GAME_EVENTS.knockout, (standing: KnockoutStanding) => standings.push(standing));
      const game = room["game"];
      assert.ok(game);
      assert.equal(game.seats.length, 4);
      assert.ok(game.seats.every((seat) => seat.stack + seat.committedHand === KNOCKOUT_STARTING_STACK));
      assert.deepEqual([game.stakes.smallBlind, game.stakes.bigBlind], [10, 20]);
      const binding = room["bindings"].get(human.sessionId)!;
      room.messages.sitOut(binding.client, { sitOut: true });
      assert.equal(binding.presence.sitOutNext, false);
      for (let hand = 1; hand < 5; hand++) {
        playOut(room);
        await settle(room);
        room["autoDeal"]();
      }
      assert.equal(room["knockout"]!.hand, 5);
      assert.deepEqual([room["game"]!.stakes.smallBlind, room["game"]!.stakes.bigBlind], [25, 50]);
      assert.equal(room.state.table.bigBlind, 50);
      assert.equal(binding.presence.sitOutNext, false);
      await new Promise((resolve) => setTimeout(resolve, 50));
      assert.deepEqual(standings.at(-1) && [standings.at(-1)!.hand, standings.at(-1)!.bigBlind, standings.at(-1)!.over], [5, 50, false]);
      assert.equal(standings.at(-1)!.pool, 250);
      await room.disconnect();
      // A Knockout cut short pays nothing as chips: the held buy-in goes back through the ledger.
      assert.deepEqual(returned, []);
      assert.deepEqual(bought, []);
      await closed(tableId);
      const [stack] = await orm.em.getConnection().execute<{ amount: number }[]>(
        "select amount from hosted_table_stack where table_id = ? and user_id = 'same-account'", [tableId],
      );
      assert.equal(stack?.amount, 250);
    });

    it("knockout: a drop keeps the seat, a leave is out at once, and the end pays the pool as prizes only", async () => {
      const { room, refs, tableId } = await open("off", ["same-account", "second-account"], "knockout");
      const sdk = server();
      sdk.sdk.auth.token = "same-session";
      const first = await sdk.connectTo(room);
      sdk.sdk.auth.token = "second-session";
      const second = await sdk.connectTo(room);
      assert.ok(room["game"]);
      const knockout = room["knockout"]!;
      await drop(room, second);
      assert.ok(room["bindings"].get(second.sessionId)?.present);
      assert.deepEqual(knockout.places, {});
      await first.leave();
      assert.deepEqual(knockout.places, { [first.sessionId]: 4 });
      assert.equal(knockout.over, false);
      playOut(room);
      await settle(room);
      // STO-1325: two humans earn as normal, once per hand each — the leaver too, dealt into it.
      assert.equal(knockout.earns, true);
      assert.deepEqual(rewarded.sort(), ["same-account", "second-account"]);
      // Nobody still in is connected when the next hand would be dealt: it ends here, by stack.
      room["autoDeal"]();
      assert.equal(knockout.over, true);
      assert.deepEqual(knockout.prizes, { [first.sessionId]: 187, [second.sessionId]: 313 });
      const standing = room["knockoutStanding"]()!;
      assert.equal(standing.over, true);
      assert.deepEqual(standing.places.map((place) => place.place).sort(), [1, 2, 3, 4]);
      assert.equal(standing.places.find((place) => place.place === 4)?.prize, 187);
      await closed(tableId);
      assert.deepEqual(
        [...returned].sort((a, b) => a.ref.localeCompare(b.ref)),
        [{ id: "same-account", amount: 187, ref: refs[0] }, { id: "second-account", amount: 313, ref: refs[1] }]
          .sort((a, b) => a.ref.localeCompare(b.ref)),
      );
      assert.equal(returned.reduce((sum, row) => sum + row.amount, 0), 500);
      assert.deepEqual(bought, []);
      const stacks = await orm.em.getConnection().execute<{ amount: number }[]>(
        "select amount from hosted_table_stack where table_id = ? and user_id is not null order by amount", [tableId],
      );
      assert.deepEqual(stacks.map((row) => row.amount), [187, 313]);
      // STO-1320/1324: each human's place and prize is in their history, the one who left included.
      await settle(room);
      const results = await orm.em.getConnection().execute<{ user_id: string; place: number; prize: number }[]>(
        "select user_id, place, prize from knockout_result where session_id = ? order by place", [room["sessionId"]],
      );
      assert.deepEqual(results.map((row) => [row.user_id, row.place, row.prize]),
        [["second-account", knockout.places[second.sessionId], 313], ["same-account", 4, 187]]);
      const leaver = (await readHistoryHands("same-account", null, { orm, limit: 50 })).hands
        .filter((hand) => hand.sessionId === room["sessionId"]);
      assert.ok(leaver.length > 0);
      assert.ok(leaver.every((hand) => hand.format === "knockout"));
      assert.deepEqual(leaver.at(-1)?.knockoutResult, { place: 4, prize: 187 });
    });

    it("knockout: one human with three CPUs gets the whole pool back", async () => {
      const { room, refs, tableId } = await open("off", ["same-account"], "knockout");
      const sdk = server();
      sdk.sdk.auth.token = "same-session";
      const human = await sdk.connectTo(room);
      await drop(room, human);
      assert.equal(room["knockoutStanding"]()!.earns, false);
      // The away seat folds as soon as action reaches it: no clock is waited on here.
      playOut(room);
      await settle(room);
      room["autoDeal"]();
      await closed(tableId);
      assert.deepEqual(returned, [{ id: "same-account", amount: 250, ref: refs[0] }]);
      // STO-1325: one human earns no VIP Points; the hand is unranked and marked a Knockout hand.
      assert.deepEqual(rewarded, []);
      const hands = await orm.em.getConnection().execute<{ ranked: boolean; format: string | null }[]>(
        "select ranked, config->>'format' as format from game_hand where session_id = ?", [room["sessionId"]],
      );
      assert.ok(hands.length > 0);
      assert.ok(hands.every((hand) => !hand.ranked && hand.format === "knockout"));
    });
  });
}
