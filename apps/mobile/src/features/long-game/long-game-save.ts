/**
 * long-game-save.ts — the Long Game on the device (STO-1155): the run in play, saved after every
 * hand and every draft choice, and the mode's records (furthest table, best word, run wins, the
 * picks ever offered). Both sit in the same durable slot as the Story save (`story-progress.ts`).
 *
 * The run is the engine's `LongGameRun`, stored as it is inside a versioned envelope: a save
 * written under another `LONG_GAME_SAVE_VERSION` is discarded, never read half-right.
 */

import { useSyncExternalStore } from "react";

import type { LongGamePickId } from "@wordpoker/contracts";
import type { LongGameEndReason, LongGameRun } from "@wordpoker/game-rules";

import { readItem, writeItem } from "@/lib/storage/claim-store";

/** Bump whenever `LongGameRun` or this envelope changes shape: older saves are then discarded. */
export const LONG_GAME_SAVE_VERSION = 1;

const RUN_KEY = "long-game-run";
const RECORDS_KEY = "long-game-records";

/** A word the hero played at a showdown, and what it scored. */
export interface LongGameWord {
  readonly word: string;
  readonly score: number;
}

/** The run in play, as the device keeps it. */
export interface SavedLongGame {
  readonly version: typeof LONG_GAME_SAVE_VERSION;
  readonly run: LongGameRun;
  /** The run's best showdown word so far. */
  readonly bestWord: LongGameWord | null;
  /** The records as the run began: what its results call a new best against. */
  readonly bestAtStart: { readonly table: number; readonly score: number };
}

/** What the mode remembers across runs. */
export interface LongGameRecords {
  readonly version: typeof LONG_GAME_SAVE_VERSION;
  readonly furthestTable: number;
  readonly bestWord: LongGameWord | null;
  readonly runWins: number;
  /** Every pick any run's draft has offered, in the order first offered. */
  readonly discovered: readonly LongGamePickId[];
}

export const EMPTY_LONG_GAME_RECORDS: LongGameRecords = {
  version: LONG_GAME_SAVE_VERSION,
  furthestTable: 0,
  bestWord: null,
  runWins: 0,
  discovered: [],
};

/** Parses a stored envelope of this version, or `null` for nothing, garbage or an older version. */
function readVersioned<T extends object>(key: string, has: string): T | null {
  try {
    const parsed: unknown = JSON.parse(readItem(key) ?? "null");
    if (typeof parsed === "object" && parsed !== null && has in parsed && (parsed as { version?: unknown }).version === LONG_GAME_SAVE_VERSION) {
      return parsed as T;
    }
  } catch {
    // fall through
  }
  return null;
}

/** The saved run, or `null` when there is none (or it was written by an older version). */
export function loadLongGame(): SavedLongGame | null {
  const saved = readVersioned<SavedLongGame>(RUN_KEY, "run");
  // An unreadable or older save is discarded, so it is never offered again.
  if (saved === null && (readItem(RUN_KEY) ?? "null") !== "null") saveLongGame(null);
  return saved;
}

/** Keeps the run in play, or clears the slot (`null`) once it has ended. */
export function saveLongGame(saved: SavedLongGame | null): void {
  writeItem(RUN_KEY, JSON.stringify(saved));
}

/** A fresh run's envelope, measured against the records as they stand. */
export function freshLongGame(run: LongGameRun, records: LongGameRecords = longGameRecords()): SavedLongGame {
  return {
    version: LONG_GAME_SAVE_VERSION,
    run,
    bestWord: null,
    bestAtStart: { table: records.furthestTable, score: records.bestWord?.score ?? 0 },
  };
}

/** The better of two words: the higher score, the earlier on a tie. */
export function betterWord(held: LongGameWord | null, played: LongGameWord | null): LongGameWord | null {
  if (played === null || played.score <= 0) return held;
  return held === null || played.score > held.score ? played : held;
}

/** The records with a run's progress so far folded in: its table, its best word, its offers. */
export function noteRun(records: LongGameRecords, saved: SavedLongGame): LongGameRecords {
  const fresh = saved.run.offered.filter((id) => !records.discovered.includes(id));
  return {
    ...records,
    furthestTable: Math.max(records.furthestTable, saved.run.table),
    bestWord: betterWord(records.bestWord, saved.bestWord),
    discovered: fresh.length === 0 ? records.discovered : [...records.discovered, ...fresh],
  };
}

/** How a run ended, as its results screen reads it. */
export interface LongGameResults {
  readonly seed: number;
  /** The table the run reached. */
  readonly table: number;
  /** Busted, out of hands, or `ended`: the player closed a won run. */
  readonly reason: LongGameEndReason | "ended";
  readonly won: boolean;
  readonly bestWord: LongGameWord | null;
  readonly loadout: readonly LongGamePickId[];
  /** The run went further, or played a better word, than any before it. */
  readonly newBestTable: boolean;
  readonly newBestWord: boolean;
}

/** The results of a run that has ended, by the engine (`run.end`) or by the player. */
export function runResults({ run, bestWord, bestAtStart }: SavedLongGame): LongGameResults {
  const table = run.end?.table ?? run.table;
  return {
    seed: run.seed,
    table,
    reason: run.end?.reason ?? "ended",
    won: run.won,
    bestWord,
    loadout: run.loadout,
    newBestTable: table > bestAtStart.table,
    newBestWord: bestWord !== null && bestWord.score > bestAtStart.score,
  };
}

let current: LongGameRecords | null = null;
const listeners = new Set<() => void>();

export function longGameRecords(): LongGameRecords {
  current ??= readVersioned<LongGameRecords>(RECORDS_KEY, "furthestTable") ?? EMPTY_LONG_GAME_RECORDS;
  return current;
}

export function saveLongGameRecords(next: LongGameRecords): void {
  current = next;
  writeItem(RECORDS_KEY, JSON.stringify(next));
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useLongGameRecords(): LongGameRecords {
  return useSyncExternalStore(subscribe, longGameRecords, longGameRecords);
}

/** Forgets the in-memory copy so the next read comes from the device (tests). */
export function resetLongGameRecordsCache(): void {
  current = null;
}
