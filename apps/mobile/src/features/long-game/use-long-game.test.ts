import { act, renderHook } from "@testing-library/react-native";

import type { LongGamePickId } from "@wordpoker/contracts";
import { LONG_GAME_RULES, handOutcome, startRun } from "@wordpoker/game-rules";

import { duration } from "@/constants/theme";
import { testDictionary } from "@/test-support/dictionary-fixtures";

import { freshLongGame, loadLongGame, longGameRecords, resetLongGameRecordsCache } from "./long-game-save";
import { useLongGame, type LongGame } from "./use-long-game";

// The device's slot, as a map the test can empty.
const mockStore = new Map<string, string>();
jest.mock("@/lib/storage/claim-store", () => ({
  readItem: (key: string) => mockStore.get(key) ?? null,
  writeItem: (key: string, value: string) => mockStore.set(key, value),
}));

// The HUD's loop gate asks the router whether its screen is on top; nothing here runs one.
jest.mock("expo-router", () => ({ useFocusEffect: () => undefined }));

// The hand's read is the engine's; a test that needs a showdown win at a target swaps it for one.
jest.mock("@wordpoker/game-rules", () => {
  const actual = jest.requireActual<typeof import("@wordpoker/game-rules")>("@wordpoker/game-rules");
  return { ...actual, handOutcome: jest.fn(actual.handOutcome) };
});
const outcome = jest.mocked(handOutcome);
const realOutcome = jest.requireActual<typeof import("@wordpoker/game-rules")>("@wordpoker/game-rules").handOutcome;

const SEED = 4_242;

type Run = { current: LongGame };

/** A run past its opening draft (passed), on table 1's first hand. */
async function longGame(): Promise<Run> {
  const { result } = await renderHook(() => useLongGame({ dictionary: testDictionary(), seed: SEED }));
  await act(async () => (result as Run).current.passDraft());
  return result as Run;
}

/** Lets the rival take turns, a beat at a time, until the hand is the hero's to fold or is over. */
async function toTheHero(result: Run) {
  for (let step = 0; step < 40; step += 1) {
    const { game } = result.current.offline;
    if (game.phase === "payout" || game.betting.canFold) return;
    await act(async () => {
      jest.advanceTimersByTime(duration.cpuBeat);
    });
  }
}

/** Plays one hand out by folding the hero's first turn (or by whatever the rival did first). */
async function foldHand(result: Run) {
  await toTheHero(result);
  if (result.current.offline.game.phase !== "payout") {
    await act(async () => result.current.offline.fold());
  }
  expect(result.current.verdict).not.toBeNull();
}

/** Every hand from here reads as a showdown win worth `score`, on the stacks the hand left. */
function showdownWins(score: number) {
  outcome.mockImplementation((state) => {
    // Both private tiles in the word, so a boss table's rule is kept too.
    const won = { ...realOutcome(state), end: "showdown" as const, won: true, score, privateTilesUsed: 2 };
    return won;
  });
}

/** A run on table 1's first hand holding `loadout`, its opening draft closed. */
async function holding(loadout: readonly LongGamePickId[]): Promise<Run> {
  const resume = freshLongGame({ ...startRun(SEED), draft: null, loadout });
  const { result } = await renderHook(() => useLongGame({ dictionary: testDictionary(), resume }));
  return result as Run;
}

beforeEach(() => {
  mockStore.clear();
  resetLongGameRecordsCache();
  jest.useFakeTimers();
  outcome.mockImplementation(realOutcome);
});

describe("useLongGame", () => {
  test("holds the table under the opening draft, and deals table 1 once it closes", async () => {
    const { result } = await renderHook(() => useLongGame({ dictionary: testDictionary(), seed: SEED }));
    expect(result.current.run.draft).toHaveLength(LONG_GAME_RULES.draftOfferCount);
    // Held: whoever is on the turn, nobody moves while the draft is open.
    const dealt = result.current.offline.game;
    await act(async () => {
      jest.advanceTimersByTime(duration.cpuBeat * 5);
    });
    expect(result.current.offline.game.pot).toBe(dealt.pot);
    expect(result.current.offline.game.players.map((player) => player?.stack)).toEqual(dealt.players.map((player) => player?.stack));

    const pick = result.current.run.draft![0]!;
    await act(async () => result.current.takePick(pick));
    expect(result.current.run).toMatchObject({ draft: null, loadout: [pick], table: 1, status: "playing" });
  });

  test("seats the hero against the rival on table 1's numbers", async () => {
    const result = await longGame();
    expect(result.current.run).toMatchObject({ table: 1, target: LONG_GAME_RULES.targets[0], banked: 0, handsUsed: 0, status: "playing" });
    expect(result.current.handsLeft).toBe(LONG_GAME_RULES.handsPerTable);
    expect(result.current.verdict).toBeNull();
    expect(result.current.offline.game.players.filter((player) => player !== null)).toHaveLength(2);
    expect(result.current.offline.game.players.some((player) => player?.name === "The Rival")).toBe(true);
  });

  test("records a folded hand once, and deals the next from the run's stacks", async () => {
    const result = await longGame();
    await foldHand(result);

    expect(outcome).toHaveBeenCalledTimes(1);
    expect(result.current.verdict).toMatchObject({ banked: 0, cleared: false });
    expect(result.current.run).toMatchObject({ handsUsed: 1, banked: 0, status: "playing" });
    expect(result.current.handsLeft).toBe(LONG_GAME_RULES.handsPerTable - 1);
    const { heroStack } = result.current.run;
    expect(heroStack).toBeLessThanOrEqual(LONG_GAME_RULES.startingStack);

    await act(async () => result.current.nextHand());
    expect(result.current.verdict).toBeNull();
    expect(result.current.offline.game.phase).not.toBe("payout");
    const hero = result.current.offline.game.players.find((player) => player?.isHero);
    // The new hand sits the hero down on the run's stack, less the blind it posts (10 or 20).
    expect(hero?.stack).toBeLessThan(heroStack);
    expect(hero?.stack).toBeGreaterThanOrEqual(heroStack - 20);
    expect(outcome).toHaveBeenCalledTimes(1);
  });

  test("ends the run when the table's hands run out below the target, and starts a new one", async () => {
    const result = await longGame();
    for (let hand = 0; hand < LONG_GAME_RULES.handsPerTable; hand += 1) {
      if (hand > 0) await act(async () => result.current.nextHand());
      await foldHand(result);
    }
    expect(result.current.run.status).toBe("ended");
    expect(result.current.run.end).toEqual({ reason: "out-of-hands", table: 1 });
    expect(result.current.handsLeft).toBe(0);

    // No hand to deal on a run that is over.
    await act(async () => result.current.nextHand());
    expect(result.current.verdict).not.toBeNull();

    await act(async () => result.current.newRun());
    expect(result.current.run).toMatchObject({ table: 1, handsUsed: 0, banked: 0, status: "playing", end: null });
    expect(result.current.run.draft).not.toBeNull();
    expect(result.current.verdict).toBeNull();
    // The new run's draft sits over a fresh deal, not the last run's settled hand.
    expect(result.current.offline.game.phase).not.toBe("payout");
    await act(async () => result.current.passDraft());
    expect(result.current.offline.game.phase).not.toBe("payout");
  });

  test("a showdown win at the target clears the table, and table 3's clear wins the run", async () => {
    showdownWins(100);
    const result = await longGame();

    await foldHand(result);
    expect(result.current.verdict).toMatchObject({ banked: 100, cleared: true, wonNow: false });
    expect(result.current.run).toMatchObject({ table: 1, status: "drafting" });
    expect(result.current.run.draft).not.toBeNull();

    // The verdict gives way to the draft, which plays on to the next table when it closes.
    await act(async () => result.current.toDraft());
    expect(result.current.verdict).toBeNull();
    expect(result.current.run.table).toBe(1);
    await act(async () => result.current.passDraft());
    expect(result.current.run).toMatchObject({
      table: 2,
      target: LONG_GAME_RULES.targets[1],
      banked: 0,
      handsUsed: 0,
      heroStack: LONG_GAME_RULES.startingStack,
      rivalStack: LONG_GAME_RULES.startingStack,
      status: "playing",
    });
    expect(result.current.verdict).toBeNull();

    await foldHand(result);
    await act(async () => result.current.passDraft());
    await foldHand(result);
    expect(result.current.verdict).toMatchObject({ cleared: true, wonNow: true });
    expect(result.current.run).toMatchObject({ table: 3, won: true, status: "drafting" });

    // The run keeps going past the win.
    await act(async () => result.current.passDraft());
    expect(result.current.run).toMatchObject({ table: 4, won: true, status: "playing" });
  });

  test("saves the run after every hand and draft choice, and an ended run leaves no save", async () => {
    const result = await longGame();
    expect(loadLongGame()?.run).toEqual(result.current.run);
    for (let hand = 0; hand < LONG_GAME_RULES.handsPerTable; hand += 1) {
      if (hand > 0) await act(async () => result.current.nextHand());
      await foldHand(result);
      if (result.current.run.status !== "ended") expect(loadLongGame()?.run).toEqual(result.current.run);
    }
    expect(result.current.run.status).toBe("ended");
    expect(loadLongGame()).toBeNull();
    expect(result.current.results).toMatchObject({ seed: SEED, table: 1, reason: "out-of-hands", won: false, newBestTable: true });
    expect(longGameRecords()).toMatchObject({ furthestTable: 1, runWins: 0 });
    expect(longGameRecords().discovered).toEqual(result.current.run.offered);
  });

  test("a resumed run deals the hand in progress again, with the same tiles", async () => {
    const result = await longGame();
    await foldHand(result);
    await act(async () => result.current.nextHand());
    const dealt = result.current.offline.game.privateTiles;

    const saved = loadLongGame();
    expect(saved).not.toBeNull();
    const { result: resumed } = await renderHook(() => useLongGame({ dictionary: testDictionary(), resume: saved! }));
    expect(resumed.current.run).toEqual(result.current.run);
    expect(resumed.current.offline.game.privateTiles).toEqual(dealt);
  });

  test("a resumed run mid-draft offers the same picks", async () => {
    const { result } = await renderHook(() => useLongGame({ dictionary: testDictionary(), seed: SEED }));
    const offers = result.current.run.draft;
    const { result: resumed } = await renderHook(() => useLongGame({ dictionary: testDictionary(), resume: loadLongGame()! }));
    expect(resumed.current.run.draft).toEqual(offers);
  });

  test("the same seed deals the same hands and offers", async () => {
    const first = await longGame();
    const second = await longGame();
    expect(second.current.run.offered).toEqual(first.current.run.offered);
    expect(second.current.offline.game.privateTiles).toEqual(first.current.offline.game.privateTiles);
  });

  test("a run win counts once, and ending the won run shows its results", async () => {
    showdownWins(100);
    const result = await longGame();
    for (let table = 1; table <= 3; table += 1) {
      await foldHand(result);
      if (table < 3) await act(async () => result.current.passDraft());
    }
    expect(result.current.verdict).toMatchObject({ wonNow: true });
    expect(longGameRecords().runWins).toBe(1);

    await act(async () => result.current.endRun());
    expect(result.current.results).toMatchObject({ table: 3, reason: "ended", won: true, newBestTable: true });
    expect(loadLongGame()).toBeNull();
    expect(longGameRecords()).toMatchObject({ furthestTable: 3, runWins: 1 });
  });

  test("a pause holds the table: nobody moves until it closes", async () => {
    const result = await longGame();
    await act(async () => result.current.setPaused(true));
    const dealt = result.current.offline.game;
    await act(async () => {
      jest.advanceTimersByTime(duration.cpuBeat * 5);
    });
    expect(result.current.offline.game.pot).toBe(dealt.pot);
    await act(async () => result.current.setPaused(false));
    expect(result.current.paused).toBe(false);
  });

  test("keeps the engine's banking steps on the verdict, adding up to what banked", async () => {
    showdownWins(12);
    const result = await holding(["pocket_bonus", "cash_in"]);
    await foldHand(result);
    const verdict = result.current.verdict!;
    expect(verdict.steps[0]).toEqual({ kind: "word", points: 12 });
    expect(verdict.steps.some((step) => step.kind === "pick" && step.pick === "pocket_bonus")).toBe(true);
    expect(verdict.steps.reduce((sum, step) => sum + step.points, 0)).toBe(verdict.banked);
    expect(verdict.total).toBe(result.current.run.banked);
  });

  test("held powers open the hero's Power Draw on the deal, offering exactly them", async () => {
    const result = await holding(["vowel_magnet", "hooked"]);
    const powers = result.current.offline.powers;
    expect(powers).not.toBeNull();
    expect(powers?.draw?.offers).toEqual(["vowel_magnet"]);

    const plain = await holding(["hooked"]);
    expect(plain.current.offline.powers).toBeNull();
  });

  test("Glass prints its tile Triple Letter, and Stone turns one tile to stone, off the rack", async () => {
    const result = await holding(["glass", "stone"]);
    const picks = result.current.offline.runPicks;
    expect(picks?.glass).not.toBeNull();
    expect(picks?.stone).toEqual({ points: LONG_GAME_RULES.picks.stonePoints, tile: null });
    const rack = result.current.offline.game.privateTiles;
    expect(rack.find((tile) => tile.id === picks?.glass?.id)?.multiplier).toBe("triple-letter");

    const stoned = rack.find((tile) => tile.id !== picks?.glass?.id)!;
    await act(async () => result.current.offline.stoneTile(stoned.id));
    expect(result.current.offline.runPicks?.stone?.tile?.id).toBe(stoned.id);
    expect(result.current.offline.game.privateTiles.map((tile) => tile.id)).not.toContain(stoned.id);
    // Once a hand: a second stone is refused and dropped.
    await act(async () => result.current.offline.stoneTile(rack[0]!.id));
    expect(result.current.offline.runPicks?.stone?.tile?.id).toBe(stoned.id);
  });

  test("Blind River keeps the river face down for the hero until the payout", async () => {
    const result = await holding(["blind_river"]);
    expect(result.current.offline.runPicks?.blindRiver).toBe(true);
    // Play it out by calling: the river never shows on the hero's board before the payout.
    let sawRiver = false;
    for (let step = 0; step < 80 && result.current.offline.game.phase !== "payout"; step += 1) {
      const { game } = result.current.offline;
      if (game.phase === "river") {
        sawRiver = true;
        expect(game.community[4]).toBeNull();
      }
      await act(async () => {
        if (game.betting.canCheck || game.betting.callAmount != null) result.current.offline.primary();
        jest.advanceTimersByTime(duration.cpuBeat);
      });
    }
    expect(sawRiver).toBe(true);
  });
});
