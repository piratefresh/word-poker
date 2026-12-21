import { randomInt, randomUUID } from "node:crypto";
import type { MikroORM, Transaction } from "@mikro-orm/postgresql";
import {
  HOSTED_CODE_ALPHABET, HOSTED_CODE_LENGTH, MAX_SEATS, hostedTableWindow,
  type HostedSignupRequest, type HostedTable, type HostedTableOptions,
} from "@wordpoker/contracts";

import { getOrm } from "./orm";
import { openWalletEvent, type WalletEventRecord } from "./wallet-event";

type DbOptions = { orm?: MikroORM };
type Lookup = { tableId?: string; code?: string };

type TableRow = Omit<HostedTable, "startsAt"> & { startsAt: Date | string };

/** A list, an individual table or an exact invite lookup. The ID is never a private invitation. */
export async function readHostedTables(
  viewer: string,
  lookup: Lookup = {},
  options: DbOptions = {},
): Promise<HostedTable[]> {
  const db = (options.orm ?? await getOrm()).em.getConnection();
  const rows = await db.execute<TableRow[]>(`
    select t.id, t.name, t.starts_at as "startsAt", t.buy_in as "buyIn", t.visibility, t.deal,
           t.format, t.split::int[] as split,
           case when t.status = 'open' and t.room_id is null then 'scheduled' else t.status end as status,
           t.room_id as "roomId", coalesce(t.host_id = viewer.id, false) as hosting,
           case when not t.house then coalesce(host.name, 'A player') end as "hostName",
           case when t.visibility = 'private' then t.invite_code end as code,
           coalesce(me.interested, false) as interested, coalesce(me.version, 0) as version,
           coalesce(me.reminder, me.interested or paid.status = 'applied', false) as reminder,
           case when viewer."notifyHostedTables" is not true then 'muted'
                when exists (select 1 from push_token where user_id = viewer.id) then 'enabled'
                else 'no-device' end as "pushStatus",
           coalesce(paid.status = 'pending', false) as pending,
           signups.interested as "interestedCount", t.joinable, live.cpus as "cpuSeats",
           case when t.room_id is null then signups.seats else live.humans end as seats
      from hosted_table t
      join "user" viewer on viewer.id = ?
      left join "user" host on host.id = t.host_id
      left join hosted_table_signup me on me.table_id = t.id and me.user_id = viewer.id
      left join wallet_event paid on paid.id = me.buy_in_id
      cross join lateral (
        select count(*) filter (where s.interested)::int as interested,
               coalesce(json_agg(json_build_object(
                 'seat', s.seat, 'name', player.name, 'mine', s.user_id = viewer.id,
                 'pending', w.status = 'pending', 'checkedIn', s.checked_in_at is not null
               ) order by s.seat) filter (where w.status in ('pending', 'applied')), '[]') as seats
          from hosted_table_signup s
          join "user" player on player.id = s.user_id
          left join wallet_event w on w.id = s.buy_in_id
         where s.table_id = t.id
      ) signups
      cross join lateral (
        select coalesce(json_agg(json_build_object(
                 'seat', p.seat, 'name', u.name, 'mine', p.user_id = viewer.id,
                 'pending', false, 'checkedIn', true
               ) order by p.seat) filter (where p.user_id is not null), '[]') as humans,
               coalesce(json_agg(p.seat order by p.seat) filter (where p.user_id is null), '[]') as cpus,
               bool_or(p.user_id = viewer.id) as seated
          from hosted_table_stack p left join "user" u on u.id = p.user_id
         where p.table_id = t.id and not p.released and p.seat is not null
      ) live
     where (t.visibility = 'public' or t.host_id = viewer.id or paid.status in ('applied', 'pending')
            or live.seated or t.invite_code = ?)
       and ${lookup.tableId ? "t.id = ?" : lookup.code ? "t.invite_code = ?" : "t.status in ('scheduled', 'open')"}
     order by t.starts_at, t.id`,
    [viewer, lookup.code ?? null,
      ...(lookup.tableId ? [lookup.tableId] : lookup.code ? [lookup.code] : [])],
  );
  return rows.map((row) => ({ ...row, startsAt: new Date(row.startsAt).toISOString() }));
}

/** Only a trusted server caller can supply null for a Word Poker table. */
export async function createHostedTable(
  hostId: string | null,
  table: HostedTableOptions,
  options: DbOptions = {},
): Promise<string> {
  if (hostId === null && table.visibility !== "public") throw new Error("House tables must be public.");
  const db = (options.orm ?? await getOrm()).em.getConnection();
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = Array.from({ length: HOSTED_CODE_LENGTH },
      () => HOSTED_CODE_ALPHABET[randomInt(HOSTED_CODE_ALPHABET.length)]).join("");
    const [row] = await db.execute<{ id: string }[]>(`
      insert into hosted_table (name, starts_at, buy_in, visibility, deal, format, split, host_id, house, invite_code)
      values (?, ?, ?, ?, ?, ?, ?::smallint[], ?, ?, ?) on conflict (invite_code) do nothing returning id`,
      [table.name, table.startsAt, table.buyIn, table.visibility, table.deal, table.format, `{${table.split.join(",")}}`, hostId, hostId === null, code],
    );
    if (row) return row.id;
  }
  throw new Error("Could not allocate a hosted table code.");
}

export type HostedRefusal = "not_found" | "closed" | "full" | "changed" | "locked" | "too_early" | "not_registered"
  | "reminder_closed";
export type HostedSignupResult =
  | { ok: false; reason: HostedRefusal }
  | { ok: true; event: WalletEventRecord | null };

interface LockedTable {
  status: HostedTable["status"];
  starts_at: Date | string;
  buy_in: number;
  visibility: HostedTable["visibility"];
  host_id: string | null;
  invite_code: string;
}

interface Reservation {
  user_id: string;
  version: number;
  seat: number | null;
  status: WalletEventRecord["status"] | null;
  ref: string | null;
}

/**
 * Serialize against the table, including the scheduler. The seat and its pending Wallet event
 * commit together. RevenueCat runs only after commit, so a slow payment never holds this lock.
 */
export async function updateHostedSignup(
  userId: string,
  request: HostedSignupRequest,
  options: DbOptions = {},
): Promise<HostedSignupResult> {
  const orm = options.orm ?? await getOrm();
  const db = orm.em.getConnection();
  const { tableId, action } = request;
  return db.transactional(async (trx: Transaction): Promise<HostedSignupResult> => {
    const run = <T>(sql: string, args: unknown[]) => db.execute<T[]>(sql, args, "all", trx);
    const [table] = await run<LockedTable>("select * from hosted_table where id = ? for update", [tableId]);
    if (!table) return { ok: false, reason: "not_found" };

    const rows = await run<Reservation>(`
      select s.user_id, s.version, s.seat, w.status, w.ref
        from hosted_table_signup s left join wallet_event w on w.id = s.buy_in_id
       where s.table_id = ? and (s.seat is not null or s.user_id = ?)`, [tableId, userId]);
    const mine = rows.find((row) => row.user_id === userId);
    const registered = mine?.status === "applied";
    if (table.visibility === "private" && table.host_id !== userId && table.invite_code !== request.code &&
      !registered && mine?.status !== "pending") return { ok: false, reason: "not_found" };

    const [clock] = await run<{ now: Date | string }>("select clock_timestamp() as now", []);
    if (!clock) throw new Error("Missing database time.");
    const window = hostedTableWindow(new Date(table.starts_at).toISOString(), new Date(clock.now).getTime());
    if (table.status !== "scheduled" || window === "started") return { ok: false, reason: "closed" };
    if (action === "interested") {
      await run(`insert into hosted_table_signup (table_id, user_id, interested) values (?, ?, ?)
        on conflict (table_id, user_id) do update set interested = excluded.interested`,
        [tableId, userId, request.interested]);
      return { ok: true, event: null };
    }

    if (action === "reminder") {
      if (window !== "upcoming") return { ok: false, reason: "reminder_closed" };
      await run(`insert into hosted_table_signup (table_id, user_id, reminder) values (?, ?, ?)
        on conflict (table_id, user_id) do update set reminder = excluded.reminder`,
        [tableId, userId, request.reminder]);
      return { ok: true, event: null };
    }

    if (request.version !== (mine?.version ?? 0)) return { ok: false, reason: "changed" };
    if (action === "check-in") {
      if (!registered) return { ok: false, reason: "not_registered" };
      if (window !== "check-in") return { ok: false, reason: "too_early" };
      await run(`update hosted_table_signup set checked_in_at = coalesce(checked_in_at, clock_timestamp())
        where table_id = ? and user_id = ?`, [tableId, userId]);
      return { ok: true, event: null };
    }

    if (action === "unregister") {
      if (!registered || !mine.ref) return { ok: false, reason: "not_registered" };
      if (window !== "upcoming") return { ok: false, reason: "locked" };
      const event = await openWalletEvent(
        { userId, kind: "cash_out", amount: table.buy_in, ref: mine.ref }, { orm, trx },
      );
      if (!event) throw new Error("Registered seat already has a cash-out.");
      await run(`update hosted_table_signup set seat = null, buy_in_id = null, version = version + 1
        where table_id = ? and user_id = ?`, [tableId, userId]);
      return { ok: true, event };
    }

    if (registered || mine?.status === "pending") return { ok: true, event: null };
    // A refused debit never occupies a seat. Keep its version so a delayed retry cannot charge it.
    await run(`update hosted_table_signup s set seat = null, buy_in_id = null
      from wallet_event w where s.table_id = ? and s.buy_in_id = w.id and w.status = 'failed'`, [tableId]);
    const held = new Set(rows.filter((row) => row.status !== "failed").map((row) => row.seat));
    let seat = 0;
    while (held.has(seat)) seat++;
    if (seat >= MAX_SEATS) return { ok: false, reason: "full" };

    const event = await openWalletEvent(
      { userId, kind: "buy_in", amount: -table.buy_in, ref: `hosted:${tableId}:${randomUUID()}` }, { orm, trx },
    );
    if (!event) throw new Error("Duplicate hosted buy-in.");
    await run(`insert into hosted_table_signup (table_id, user_id, seat, buy_in_id, version)
      values (?, ?, ?, ?, 1) on conflict (table_id, user_id) do update
      set seat = excluded.seat, buy_in_id = excluded.buy_in_id, version = hosted_table_signup.version + 1`,
      [tableId, userId, seat, event.id]);
    return { ok: true, event };
  });
}
