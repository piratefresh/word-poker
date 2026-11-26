import { act, renderHook } from "@testing-library/react-native";

import { LONG_GAME_RULES, handOutcome } from "@wordpoker/game-rules";

import { duration } from "@/constants/theme";
import { testDictionary } from "@/test-support/dictionary-fixtures";

import { useLongGame, type LongGame } from "./use-long-game";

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

beforeEach(() => {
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
});
