import { historyHand, type HandRecord, type HistoryHand } from "@wordpoker/contracts";
import { ordinal } from "@/features/online/hosted/hosted-view";
import { formatCoins } from "@/lib/ui/format";
import { countPendingSessions, readHandPage, readHistoryRow, readPendingRows, readSessionPage, writeHistoryRow, readHistoryCursor, writeHistoryCursor } from "./history-storage";

export interface LocalHistoryHand {
  hand: HistoryHand;
  status: "pending" | "synced" | "rejected";
  error: string | null;
  record: HandRecord | null;
  attempts: number;
  retryAtMs: number;
}

/** A session's card: its newest hand plus the counts the list shows. */
export interface HistorySession {
  sessionId: string;
  endedAtMs: number;
  startedAtMs: number;
  hands: number;
  pending: boolean;
  rejected: { handNo: number; reason: string }[];
  latest: LocalHistoryHand;
}

export function sessionStatus(session: HistorySession, uploadingSessionId: string | null = null): "synced" | "onDevice" | "uploading" | "verified" | "rejected" {
  if (session.latest.hand.mode === "online") return "synced";
  if (session.rejected.length) return "rejected";
  if (session.pending) return uploadingSessionId === session.sessionId ? "uploading" : "onDevice";
  return "verified";
}
export function sessionName(session: HistorySession): string {
  return handTableName(session.latest.hand);
}
/** The room's title; a Knockout's hands say so (§41): "Knockout · Friday words". */
export function handTableName(hand: HistoryHand): string {
  const name = hand.tableName ?? (hand.mode === "offline" ? "Practice vs bots" : "Online session");
  return hand.format === "knockout" ? `Knockout · ${name}` : name;
}
/** A finished Knockout's line on its session: "2nd · 375 Coins prize", or "4th · no prize". */
export function knockoutResultLabel(hand: HistoryHand): string | null {
  const result = hand.knockoutResult;
  if (!result) return null;
  return `${ordinal(result.place)} · ${result.prize > 0 ? `${formatCoins(result.prize)} Coins prize` : "no prize"}`;
}

export interface SessionCursor { endedAtMs: number; sessionId: string }
export interface HandCursor { endedAtMs: number; id: string }

export function localHistoryId(hand: Pick<HistoryHand, "sessionId" | "handNo">): string {
  return `${hand.sessionId}:${hand.handNo}`;
}

/** Resolves only after commit; the table holds settlement until then. */
export async function captureHistoryHand(ownerId: string, record: HandRecord): Promise<void> {
  const id = localHistoryId(record);
  const existing = await readHistoryRow(ownerId, id);
  if (existing) {
    if (existing.record && JSON.stringify(existing.record) !== JSON.stringify(record)) throw new Error("Conflicting saved hand.");
    return;
  }
  await writeHistoryRow(ownerId, id, {
    hand: historyHand(record, id, "hero"), record, status: "pending", error: null,
    attempts: 0, retryAtMs: 0,
  });
}

export async function acceptHistoryHand(ownerId: string, hand: HistoryHand): Promise<void> {
  await writeHistoryRow(ownerId, localHistoryId(hand), {
    hand, record: null, status: "synced", error: null, attempts: 0, retryAtMs: 0,
  });
}

export async function historyRetry(ownerId: string, id: string, error: string, permanent: boolean, attempts: number): Promise<void> {
  const row = await readHistoryRow(ownerId, id);
  if (!row || row.status === "synced") return;
  await writeHistoryRow(ownerId, id, {
    ...row, status: permanent ? "rejected" : "pending", error, attempts,
    retryAtMs: Date.now() + Math.min(300_000, 1000 * 2 ** Math.min(attempts, 8)),
  });
}

export const historyRow = readHistoryRow;
export const pendingHistory = readPendingRows;
export const pendingSessionCount = countPendingSessions;
export const historySessions = readSessionPage;
export async function historySession(ownerId: string, sessionId: string): Promise<HistorySession | null> {
  return (await readSessionPage(ownerId, null, 1, sessionId))[0] ?? null;
}
export const sessionHands = readHandPage;
export const historyCursor = readHistoryCursor;
export const setHistoryCursor = writeHistoryCursor;
