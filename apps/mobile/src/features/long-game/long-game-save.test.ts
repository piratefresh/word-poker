import { startRun } from "@wordpoker/game-rules";

import {
  EMPTY_LONG_GAME_RECORDS,
  LONG_GAME_SAVE_VERSION,
  freshLongGame,
  loadLongGame,
  longGameRecords,
  noteRun,
  resetLongGameRecordsCache,
  runResults,
  saveLongGame,
  saveLongGameRecords,
} from "./long-game-save";

const mockStore = new Map<string, string>();
jest.mock("@/lib/storage/claim-store", () => ({
  readItem: (key: string) => mockStore.get(key) ?? null,
  writeItem: (key: string, value: string) => mockStore.set(key, value),
}));

beforeEach(() => {
  mockStore.clear();
  resetLongGameRecordsCache();
});

describe("the saved run", () => {
  test("loads back exactly as it was saved", () => {
    const saved = { ...freshLongGame(startRun(7)), bestWord: { word: "QUIZ", score: 42 } };
    saveLongGame(saved);
    expect(loadLongGame()).toEqual(saved);
  });

  test("is gone once cleared", () => {
    saveLongGame(freshLongGame(startRun(7)));
    saveLongGame(null);
    expect(loadLongGame()).toBeNull();
  });

  test("an old-version save is discarded, not read", () => {
    mockStore.set("long-game-run", JSON.stringify({ ...freshLongGame(startRun(7)), version: LONG_GAME_SAVE_VERSION - 1 }));
    expect(loadLongGame()).toBeNull();
    expect(mockStore.get("long-game-run")).toBe("null");
  });

  test("a save that does not parse is discarded", () => {
    mockStore.set("long-game-run", "{not json");
    expect(loadLongGame()).toBeNull();
  });
});

describe("the records", () => {
  test("start empty, and an old-version copy reads as empty", () => {
    expect(longGameRecords()).toEqual(EMPTY_LONG_GAME_RECORDS);
    mockStore.set("long-game-records", JSON.stringify({ ...EMPTY_LONG_GAME_RECORDS, furthestTable: 9, version: 0 }));
    resetLongGameRecordsCache();
    expect(longGameRecords()).toEqual(EMPTY_LONG_GAME_RECORDS);
  });

  test("keep the furthest table, the best word and every pick offered", () => {
    const run = { ...startRun(7), table: 4 };
    const first = noteRun(EMPTY_LONG_GAME_RECORDS, { ...freshLongGame(run, EMPTY_LONG_GAME_RECORDS), bestWord: { word: "JINX", score: 30 } });
    expect(first).toMatchObject({ furthestTable: 4, bestWord: { word: "JINX", score: 30 } });
    expect(first.discovered).toEqual(run.offered);

    // A shorter run with a weaker word changes nothing but what it newly offered.
    const later = startRun(8);
    const second = noteRun(first, { ...freshLongGame(later, first), bestWord: { word: "CAT", score: 5 } });
    expect(second).toMatchObject({ furthestTable: 4, bestWord: { word: "JINX", score: 30 } });
    expect(new Set(second.discovered)).toEqual(new Set([...run.offered, ...later.offered]));
  });

  test("survive a reload from the device", () => {
    saveLongGameRecords({ ...EMPTY_LONG_GAME_RECORDS, furthestTable: 5, runWins: 2 });
    resetLongGameRecordsCache();
    expect(longGameRecords()).toMatchObject({ furthestTable: 5, runWins: 2 });
  });
});

describe("runResults", () => {
  test("calls out a new best against the records the run started with", () => {
    const records = { ...EMPTY_LONG_GAME_RECORDS, furthestTable: 2, bestWord: { word: "JINX", score: 30 } };
    const run = { ...startRun(7), table: 3, status: "ended" as const, end: { reason: "busted" as const, table: 3 } };
    const saved = { ...freshLongGame(run, records), bestWord: { word: "CAT", score: 5 } };
    expect(runResults(saved)).toMatchObject({ table: 3, reason: "busted", newBestTable: true, newBestWord: false, seed: 7 });
  });
});
