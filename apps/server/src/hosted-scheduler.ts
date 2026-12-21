import type { MikroORM } from "@mikro-orm/postgresql";
import { matchMaker } from "colyseus";
import { GAME_ROOM_NAME } from "@wordpoker/contracts";
import { claimCheckInReminder, claimHostedStart, notifyUsers, recoverHostedRoom, type WalletEventRecord } from "@wordpoker/db";
import { retryPending, type WalletDeps } from "@wordpoker/economy";

import { serverOrm } from "./database.js";
import { HOSTED_ARRIVAL_MS } from "./rooms/hosted-seats.js";
import { walletStoreFor } from "./wallet/table-wallet.js";

type OpenRoom = (key: string) => Promise<unknown>;
const openRoom: OpenRoom = (hostedKey) => matchMaker.createRoom(GAME_ROOM_NAME, { hostedKey });

function sendRefunds(refunds: readonly WalletEventRecord[], wallet: WalletDeps) {
  // The matching credits are already durable. Retry oldest first so a delayed charge is
  // confirmed before its credit. A slow Wallet must never delay the first deal.
  for (const id of new Set(refunds.map((event) => event.userId))) {
    void retryPending(id, wallet).catch(() => {
      console.error("hosted: refund retained for Wallet retry");
    });
  }
}

/** A bounded pass, safe to run on every room worker. A failed start cannot be re-dealt. */
export async function runHostedSchedule(
  orm: MikroORM,
  create: OpenRoom = openRoom,
  wallet: WalletDeps = { store: walletStoreFor(orm) },
  push: typeof notifyUsers = notifyUsers,
): Promise<void> {
  for (let count = 0; count < 20; count++) {
    const due = await claimHostedStart(orm);
    if (!due) break;
    sendRefunds(due.refunds, wallet);
    if (!due.key) continue;
    try {
      await create(due.key);
      void push(due.players, "hostedTables", {
        title: "Your table is open", body: `Take your seat at ${due.name} within a minute.`,
        url: `wordpoker://hosted?tableId=${due.id}`,
        expiration: Math.floor((Date.now() + HOSTED_ARRIVAL_MS) / 1000),
      }, { orm });
      // No-shows no longer have a seat. Preserve a private invitation without auto-buying another.
      const query = due.code ? `code=${due.code}` : `tableId=${due.id}`;
      void push(due.missed, "hostedTables", {
        title: `${due.name} is open`, body: "You missed check-in. Your buy-in is being returned.",
        url: `wordpoker://hosted?${query}`,
      }, { orm });
    } catch {
      // Once a room has bound the key it owns the stacks. Only an unbound claim can refund.
      const failed = await claimHostedStart(orm, due.key);
      if (failed) sendRefunds(failed.refunds, wallet);
      console.error("hosted: room creation failed", due.id);
    }
  }
  const recovered = await recoverHostedRoom(orm);
  if (recovered) sendRefunds(recovered, wallet);
  for (let count = 0; count < 20; count++) {
    const reminder = await claimCheckInReminder(orm);
    if (!reminder) break;
    const query = reminder.code ? `code=${reminder.code}` : `tableId=${reminder.id}`;
    const minutes = Math.ceil((reminder.expiresAt * 1000 - Date.now()) / 60_000);
    const when = minutes > 1 ? `in ${minutes} min` : "soon";
    void push(reminder.players, "hostedTables", {
      title: "Check-in is open", body: `${reminder.name} starts ${when}. Tap to view the table or check in.`,
      url: `wordpoker://hosted?${query}`, expiration: reminder.expiresAt,
    }, { orm });
  }
}

export async function startHostedScheduler(): Promise<(() => void) | null> {
  if (process.env.HOSTED_TABLES_ENABLED !== "1") return null;
  const orm = await serverOrm();
  if (!orm || !process.env.REVENUECAT_PROJECT_ID || !process.env.REVENUECAT_SECRET_API_KEY) {
    throw new Error("Hosted tables require the shared room database and Wallet configuration.");
  }
  let running = false;
  // beforeListen has to return before the first matchMaker request can run.
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    void runHostedSchedule(orm)
      .catch((error) => console.error("hosted: schedule pass failed", error))
      .finally(() => { running = false; });
  }, 1_000);
  timer.unref();
  return () => clearInterval(timer);
}
