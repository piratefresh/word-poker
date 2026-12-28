import type { MikroORM, Transaction } from "@mikro-orm/postgresql";
import { CHECK_IN_MS, type HostedTableOptions } from "@wordpoker/contracts";

import { openWalletEvent, type WalletEventRecord } from "./wallet-event";

export interface HostedEntry {
  readonly userId: string;
  readonly seat: number;
  readonly ref: string;
}

export interface HostedPlan {
  readonly id: string;
  readonly name: string;
  readonly buyIn: HostedTableOptions["buyIn"];
  readonly deal: HostedTableOptions["deal"];
  readonly format: HostedTableOptions["format"];
  /** A Knockout's prize split; empty for a cash table. */
  readonly split: readonly number[];
  readonly code: string | null;
  readonly entries: HostedEntry[];
}

interface DueTable {
  id: string;
  name: string;
  buy_in: HostedTableOptions["buyIn"];
  deal: HostedTableOptions["deal"];
  format: HostedTableOptions["format"];
  split: number[];
  code: string | null;
  opening_key: string | null;
}

interface DueEntry extends HostedEntry {
  checked: boolean;
  paid: boolean;
}

export interface HostedStart {
  readonly id: string;
  readonly name: string;
  /** Server-only capability to construct this room, consumed before its first join. */
  readonly key: string | null;
  readonly players: string[];
  readonly missed: string[];
  readonly code: string | null;
  readonly refunds: WalletEventRecord[];
}

/**
 * One due table per transaction. SKIP LOCKED lets other room processes open different tables.
 * Expired claims are cancelled, never re-dealt. A late room cannot bind a revoked key.
 */
export async function claimHostedStart(orm: MikroORM, failedKey?: string): Promise<HostedStart | null> {
  const db = orm.em.getConnection();
  return db.transactional(async (trx: Transaction) => {
    const run = <T>(sql: string, args: unknown[]) => db.execute<T[]>(sql, args, "all", trx);
    const [table] = await run<DueTable>(`
      select id, name, buy_in, deal, format, split::int[] as split, opening_key, case when visibility = 'private' then invite_code end as code
       from hosted_table
       where ${failedKey
        ? "status = 'open' and room_id is null and opening_key = ?"
        : `(status = 'scheduled' and starts_at <= now()) or
           (status = 'open' and room_id is null and claimed_at < now() - interval '90 seconds')`}
       order by starts_at limit 1 for update skip locked`, failedKey ? [failedKey] : []);
    if (!table) return null;
    const rows = await run<DueEntry>(`
      select s.user_id as "userId", s.seat, w.ref, w.status = 'applied' as paid,
             (s.checked_in_at is not null and w.status = 'applied') as checked
        from hosted_table_signup s join wallet_event w on w.id = s.buy_in_id
       where s.table_id = ? and w.status in ('pending','applied') order by s.seat`, [table.id]);
    const refunds: WalletEventRecord[] = [];
    const players: string[] = [];
    const missed: string[] = [];
    for (const row of rows) {
      if (row.checked && table.opening_key === null) {
        players.push(row.userId);
        continue;
      }
      if (row.paid && !row.checked) missed.push(row.userId);
      // A pending debit may still land. Its matching cash-out waits for it in the Wallet log.
      const event = await openWalletEvent(
        { userId: row.userId, kind: "cash_out", amount: table.buy_in, ref: row.ref }, { orm, trx },
      );
      if (event) refunds.push(event);
      await run(`update hosted_table_signup
        set seat = null, checked_in_at = null, buy_in_id = null, version = version + 1
        where table_id = ? and user_id = ?`, [table.id, row.userId]);
    }
    const [claim] = await run<{ key: string | null }>(`
      update hosted_table set status = ?, claimed_at = now(),
        opening_key = case when ? then gen_random_uuid() end
        where id = ? returning opening_key as key`,
      [players.length ? "open" : "cancelled", players.length > 0, table.id]);
    if (!claim) throw new Error("Lost the locked table.");
    return { id: table.id, name: table.name, code: table.code, key: claim.key, players, missed, refunds };
  });
}

/** Load trusted settings and prepaid entries. A client cannot supply either through room options. */
export async function hostedPlan(orm: MikroORM, key: string): Promise<HostedPlan | null> {
  const db = orm.em.getConnection();
  const [table] = await db.execute<DueTable[]>(`
    select id, name, buy_in, deal, format, split::int[] as split,
           case when visibility = 'private' then invite_code end as code
    from hosted_table where opening_key = ? and status = 'open' and room_id is null`, [key]);
  if (!table) return null;
  const entries = await db.execute<HostedEntry[]>(`
    select s.user_id as "userId", s.seat, w.ref
      from hosted_table_signup s join wallet_event w on w.id = s.buy_in_id
     where s.table_id = ? and s.checked_in_at is not null and w.status = 'applied'
     order by s.seat`, [table.id]);
  if (!entries.length) return null;
  return {
    id: table.id, name: table.name, buyIn: table.buy_in, deal: table.deal,
    format: table.format, split: table.split, code: table.code, entries,
  };
}

/** Publish at most one room, even if a create was delivered twice. */
export async function attachHostedRoom(orm: MikroORM, key: string, roomId: string): Promise<boolean> {
  const rows = await orm.em.getConnection().execute<{ id: string }[]>(`
    with attached as (
      update hosted_table set room_id = ?, opening_key = null, last_seen_at = now()
       where status = 'open' and room_id is null and opening_key = ? returning id, buy_in
    )
    insert into hosted_table_stack (table_id, ref, user_id, seat, amount)
    select t.id, w.ref, s.user_id, s.seat, t.buy_in from attached t
      join hosted_table_signup s on s.table_id = t.id
      join wallet_event w on w.id = s.buy_in_id
      where s.checked_in_at is not null and w.status = 'applied' returning table_id as id`, [roomId, key]);
  return rows.length > 0;
}

interface CheckInReminder {
  id: string;
  name: string;
  code: string | null;
  /** Expo expiration is in whole Unix seconds. */
  expiresAt: number;
  players: string[];
}

/** The reminder is best effort, like a friend invite. Claim before sending to avoid repeated pushes. */
export async function claimCheckInReminder(orm: MikroORM): Promise<CheckInReminder | null> {
  const [row] = await orm.em.getConnection().execute<CheckInReminder[]>(`
    with reminder as (
      update hosted_table set reminded_at = now() where id = (
        select id from hosted_table where status = 'scheduled' and reminded_at is null
          and starts_at > now() and starts_at <= now() + ? * interval '1 millisecond'
          order by starts_at limit 1 for update skip locked
      ) returning id, name, visibility, invite_code, starts_at
    )
    select r.id, r.name, case when r.visibility = 'private' then r.invite_code end as code,
      floor(extract(epoch from r.starts_at))::double precision as "expiresAt",
      array(select s.user_id from hosted_table_signup s left join wallet_event w on w.id = s.buy_in_id
        where s.table_id = r.id and coalesce(s.reminder, s.interested or w.status = 'applied')) as players
    from reminder r`, [CHECK_IN_MS]);
  return row ?? null;
}
