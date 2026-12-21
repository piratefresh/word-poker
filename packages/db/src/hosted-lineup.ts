import type { MikroORM, Transaction } from "@mikro-orm/postgresql";
import { openWalletEvent, type OpenWalletEventInput, type WalletEventRecord } from "./wallet-event";

export interface HostedStack {
  readonly ref: string;
  readonly userId: string | null;
  readonly seat: number;
  /** Includes chips in play until the hand pays out. Recovery voids an unfinished hand. */
  readonly amount: number;
}

/**
 * A live join has a gap between sending the debit and taking a seat. Record the original
 * stack with the debit, so a crash in that gap pays it back. An unseated payment never
 * displaces a CPU or appears on the felt.
 */
export async function openHostedBuyIn(orm: MikroORM, tableId: string, input: OpenWalletEventInput) {
  if (input.kind !== "buy_in" || !input.ref) throw new Error("Expected a hosted buy-in.");
  const db = orm.em.getConnection();
  return db.transactional(async (trx: Transaction) => {
    const [table] = await db.execute<{ buy_in: number }[]>(`
      select buy_in from hosted_table where id = ? and status = 'open' and room_id is not null
        and played and joinable for update`, [tableId], "all", trx);
    if (!table || input.amount !== -table.buy_in) return null;
    const debit = await openWalletEvent(input, { orm, trx });
    if (debit) {
      await db.execute(`insert into hosted_table_stack (table_id, ref, user_id, amount)
        values (?, ?, ?, ?)`, [tableId, input.ref, input.userId, table.buy_in], "run", trx);
    }
    return debit;
  });
}

/** Serialize with recovery. A process that lost the lease can no longer update the table. */
export async function saveHostedLineup(
  orm: MikroORM,
  roomId: string,
  stacks: readonly HostedStack[],
  played: boolean,
  joinable: boolean,
): Promise<boolean> {
  const db = orm.em.getConnection();
  return db.transactional(async (trx: Transaction) => {
    const run = <T>(sql: string, args: unknown[]) => db.execute<T[]>(sql, args, "all", trx);
    const [table] = await run<{ id: string }>(`
      update hosted_table set last_seen_at = now(), played = ?, joinable = ?
       where room_id = ? and status = 'open' returning id`, [played, joinable, roomId]);
    if (!table) return false;
    const entries = JSON.stringify(stacks);
    // Release first so a new human may occupy a departing opponent's seat in this transaction.
    await run(`update hosted_table_stack set released = true where table_id = ? and not released and seat is not null
      and ref not in (select ref from jsonb_to_recordset(?::jsonb) as s(ref text))`, [table.id, entries]);
    const rows = await run<{ ref: string }>(`
      insert into hosted_table_stack (table_id, ref, user_id, seat, amount)
      select ?, ref, "userId", seat, amount from jsonb_to_recordset(?::jsonb)
        as s(ref text, "userId" text, seat smallint, amount integer)
      on conflict (table_id, ref) do update set amount = excluded.amount, seat = excluded.seat
      where not hosted_table_stack.released
        and (hosted_table_stack.seat is null or hosted_table_stack.seat = excluded.seat)
        and hosted_table_stack.user_id is not distinct from excluded.user_id
      returning ref`, [table.id, entries]);
    if (rows.length !== stacks.length) throw new Error("Cannot revive or transfer a hosted stack.");
    return true;
  });
}

export async function finishHostedRoom(orm: MikroORM, roomId: string, played: boolean): Promise<void> {
  await closeRoom(orm, { roomId, played });
}

export function recoverHostedRoom(orm: MikroORM): Promise<WalletEventRecord[] | null> {
  return closeRoom(orm);
}

/** Finish or recover one room. The original refs make this safe even after a partial cash-out. */
async function closeRoom(orm: MikroORM, closing?: { roomId: string; played: boolean }) {
  const db = orm.em.getConnection();
  return db.transactional(async (trx: Transaction) => {
    const run = <T>(sql: string, args: unknown[]) => db.execute<T[]>(sql, args, "all", trx);
    const [table] = closing ? await run<{ id: string }>(`
      update hosted_table set status = ?, joinable = false where room_id = ? and status = 'open'
       returning id`, [closing.played ? "done" : "cancelled", closing.roomId]) : await run<{ id: string }>(`
      update hosted_table set status = case when played then 'done' else 'cancelled' end, joinable = false
       where id = (select id from hosted_table where status = 'open' and room_id is not null
          and last_seen_at < now() - interval '2 minutes'
          order by last_seen_at limit 1 for update skip locked)
       returning id`, []);
    if (!table) return null;
    const stopped = await run<Pick<HostedStack, "userId" | "ref" | "amount">>(`
      with stopped as (
        update hosted_table_stack set released = true where table_id = ? returning user_id, ref, amount
      )
      select s.user_id as "userId", s.ref, s.amount from stopped s
        join wallet_event w on w.ref = s.ref and w.user_id = s.user_id and w.kind = 'buy_in'
        where w.status in ('pending', 'applied') and s.amount > 0 and not exists (
          select from wallet_event c where c.user_id = s.user_id and c.ref = s.ref and c.kind = 'cash_out'
        )`, [table.id]);
    const refunds: WalletEventRecord[] = [];
    for (const seat of stopped) {
      if (!seat.userId || seat.amount === 0) continue;
      const event = await openWalletEvent({
        userId: seat.userId, kind: "cash_out", amount: seat.amount, ref: seat.ref,
      }, { orm, trx });
      if (event) refunds.push(event);
    }
    return refunds;
  });
}
