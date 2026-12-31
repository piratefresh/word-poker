import { act, renderHook } from "@testing-library/react-native";

import { POWER_DRAW_MS, WORD_CHECKS_PER_HAND, type PowerUpId, type Tile } from "@wordpoker/contracts";
import {
  LETTER_VALUES,
  OFFLINE_TURN_MS,
  WORD_WINDOW_MS,
  dealHand,
  drawOffers,
  chooseBotPower,
  decideBotPowerUse,
  startHand,
  chooseOfflineWord,
  availableTiles,
  swappedTileId,
  type Letter,
} from "@wordpoker/game-rules";

import { duration } from "@/constants/theme";
import type { GamePlayer } from "@/components/screens/game/game-types";

import { testDictionary } from "@/test-support/dictionary-fixtures";
import { storySession } from "@/features/story/challenges";
import { offlineOpening } from "./offline-opening";
import { NO_CLOCK_MS, useOfflineGame, type OfflineGame } from "./use-offline-game";

// The adapter reaches the HUD for the phase numbers, and the HUD's loop gate asks the router
// whether its screen is on top. expo-router reaches a navigation package Jest cannot parse, so
// the one hook is all this suite needs to answer: with nothing to run, the gate keeps its
// focused default and the loops are enabled, which is what a table in front of the seat is.
jest.mock("expo-router", () => ({ useFocusEffect: () => undefined }));

jest.mock("@wordpoker/game-rules", () => {
  const actual = jest.requireActual<typeof import("@wordpoker/game-rules")>("@wordpoker/game-rules");
  return { ...actual, startHand: jest.fn(actual.startHand), chooseBotPower: jest.fn(actual.chooseBotPower), decideBotPowerUse: jest.fn(actual.decideBotPowerUse) };
});

const SEED = 246;
/** A seed whose first bot raises: the hero starts preflop facing a raise over the big blind. */
const BETTING_SEED = 20_260_919;
const SEATS = 4;

/** The offline table's blinds (§5, ADR 0004), and what the deal posts before it deals. */
const SMALL_BLIND = 10;
const BIG_BLIND = 20;
const BLINDS_POSTED = SMALL_BLIND + BIG_BLIND;

/**
 * The CPU plays on a beat of its own, and this is the whole of it: a table test owns the clock
 * (every test here runs on fake timers), and `passedToTheHero` is what advances the table to its
 * next decision.
 */
const BEAT_MS = duration.cpuBeat;

/** The hero's live result, as `renderHook` hands it over. */
type Table = { current: OfflineGame };

/** The hero's own two tiles, as the deal will give them for this seed. */
function heroTiles(seed = SEED): readonly Tile[] {
  return dealHand({ seed, playerCount: SEATS }).privateTiles[0] ?? [];
}

/** The face a play names: a choice tile picks one of its faces, the others play themselves. */
function playOf(tile: Tile): { tileId: string; chosenFace?: string } {
  return "alternativeLetter" in tile
    ? { tileId: tile.id, chosenFace: tile.letter }
    : { tileId: tile.id };
}

/** The word a list of the hero's tiles spells when each plays the face it prints first (§10). */
function spells(tiles: readonly Tile[]): string {
  return tiles.map((tile) => tile.letter).join("");
}

/** The hero's own two tiles, as the deal will give them for this seed, spelled as one word. */
function heroWord(seed = SEED): string {
  return spells(heroTiles(seed));
}

/**
 * §7 in the test's own arithmetic: every letter at its §6 value, doubled or tripled by the
 * multiplier on the tile that prints it. Derived from the tiles rather than from the engine's
 * scoring, so it is a second opinion.
 */
function expectedScore(tiles: readonly Tile[]): number {
  const total = tiles.reduce((sum, tile) => {
    const factor = tile.multiplier === "triple-letter" ? 3 : tile.multiplier === "double-letter" ? 2 : 1;
    // One letter per tile, and this suite's drafts play the face a tile prints first (§10).
    return sum + tile.points * factor;
  }, 0);

  // §7.3's rack bonus: every one of the seven physical tiles, and none of the two here.
  return total + (tiles.length === 7 ? 10 : 0);
}

/**
 * The table under test, with the dictionary reading exactly the word the hero's tiles spell —
 * so the hero's own word is the one the test can reason about, and the fixture is the same
 * length as the hand.
 */
async function table(seed = SEED): Promise<Table> {
  const dictionary = testDictionary([heroWord(seed)]);
  const { result } = await renderHook(() => useOfflineGame({ seed, dictionary }));
  return result as Table;
}

/** The hero's row, as the felt reads it. */
function row(result: Table) {
  return result.current.game.betting;
}

/** Lets the CPU take its next turn — one seat's move per beat, as the table plays it. */
async function beat() {
  await act(async () => {
    jest.advanceTimersByTime(BEAT_MS);
  });
}

/**
 * Whether the table is back on the seat: the hero's row is armed for a turn of its own, §19's
 * window is open on the hero's slot, or the hand has paid out.
 */
function waitsOnTheHero(result: Table): boolean {
  const { betting, phase } = result.current.game;
  return (
    phase === "payout" ||
    betting.canFold ||
    betting.canCheck ||
    result.current.words?.confirmable === true
  );
}

/** Runs the CPU's turns, one beat at a time, until the table is the hero's to move again. */
async function passedToTheHero(result: Table) {
  for (let step = 0; step < 40 && !waitsOnTheHero(result); step += 1) {
    await beat();
  }
}

/**
 * Takes the hero's turn the way the row offers it — check when nothing is owed, else call — and
 * lets the CPU answer it. The table is back on the hero when this returns, or at §19's window.
 */
async function takeTurn(result: Table) {
  await passedToTheHero(result);
  await act(async () => {
    if (row(result).canCheck) result.current.check();
    else result.current.call();
  });
  await passedToTheHero(result);
}

/** Taps the row until §19's window opens — the bots answer on the beats between the taps. */
async function playToWindow(result: Table) {
  for (let step = 0; step < 40 && !result.current.words?.confirmable; step += 1) {
    await takeTurn(result);
  }
  expect(result.current.words?.confirmable).toBe(true);
}

/** The hero plays both of its tiles, in order, and confirms the word they spell. */
async function buildHeroWord(result: Table) {
  await act(async () => {
    result.current.setDraft(heroTiles().map(playOf));
  });

  await act(async () => {
    result.current.confirmWord();
  });
}

/**
 * §19's window closes with the clock run out — how a window ends while a seat that has nothing
 * to confirm is still drafting. The window's own timer is what settles it, so the test runs the
 * table's clock out a beat at a time: a clock that is stepped over does not paint what it passed.
 */
async function runWindowClockOut(result: Table) {
  const deadline = Math.ceil((WORD_WINDOW_MS + 100) / BEAT_MS);
  for (let step = 0; step < deadline && result.current.game.phase !== "payout"; step += 1) {
    await beat();
  }
  expect(result.current.game.phase).toBe("payout");
}

// The CPU answers on a timer, so every table here runs on the same clock the app does: fake
// timers, advanced a beat at a time. A test that needs the table to have moved asks for it.
beforeEach(() => {
  jest.useFakeTimers();
});

test("holds the exact settlement after a disk failure and permits the next deal only after retry commits", async () => {
  const capture = jest.fn().mockRejectedValueOnce(new Error("disk unavailable")).mockResolvedValue(undefined);
  const { result } = await renderHook(() => useOfflineGame({
    seed: SEED, dictionary: testDictionary(), turnDurationMs: 1,
    history: { ownerId: "account-a", capture },
  }));
  for (let step = 0; step < 12 && !result.current.historyError; step += 1) await beat();
  expect(capture).toHaveBeenCalledTimes(1);
  expect(result.current.historyError).toBe("disk unavailable");
  expect(result.current.game.phase).not.toBe("payout");
  const heldId = result.current.game.id;
  await act(async () => { result.current.newGame(); result.current.deal(); });
  expect(result.current.game.id).toBe(heldId);
  await act(async () => result.current.retryHistory());
  expect(capture).toHaveBeenCalledTimes(2);
  expect(capture.mock.calls[1][0]).toBe(capture.mock.calls[0][0]);
  expect(result.current.game.phase).toBe("payout");
  await act(async () => result.current.deal());
  expect(result.current.results).toBeNull();
});

afterEach(() => {
  jest.useRealTimers();
});

describe("useOfflineGame — the dealt table", () => {
  // Narrow and wide prints, multipliers and the two-score choice faces use the same handoff.
  test.each([1, 127, 13, 53, 20, 22, 23, 60, 62, 231])(
    "Solo holds the real first tile without starting hand %i early",
    async (seed) => {
      jest.mocked(startHand).mockClear();
      const opening = offlineOpening(seed);
      expect(startHand).not.toHaveBeenCalled();
      const dictionary = testDictionary([heroWord(seed)]);
      const { result, rerender } = await renderHook(() =>
        useOfflineGame({
          seed: opening.seed,
          dictionary,
          startingStack: 2_500,
          powerUps: seed % 2 ? "choose3" : undefined,
          carryStacks: true,
        }),
      );
      await rerender(undefined);
      expect(startHand).toHaveBeenCalledTimes(1);
      expect(result.current.game.privateTiles[0]).toEqual(opening.tile);
      expect(result.current.game.players[0]?.stack).toBe(2_500);
    },
  );

  test("deals a hand the felt can render as it stands, with the row armed off the engine", async () => {
    const result = await table();

    // The deal leaves the first turn to a bot, so the first frame is the table sitting on that
    // seat's turn: the hero's row is dark and the seat itself says it is thinking.
    expect(result.current.game).toMatchObject({
      phase: "preflop",
      phaseNumber: 2,
      seatCount: 4,
      // The blinds are posted before the deal (§5, §14): the small blind's 10 and the big
      // blind's 20 are already in the middle.
      pot: 30,
      pots: [{ amount: 30, eligible: expect.any(Array) }],
      sessionOver: false,
      secondsRemaining: 60,
    });
    expect(result.current.game.community).toEqual([null, null, null, null, null]);
    expect(result.current.game.privateTiles).toHaveLength(2);
    expect(result.current.game.players).toHaveLength(4);
    // The blind seats have posted and nobody else has acted, so the table is on mira — the first
    // dealt-in seat clockwise from the big blind (§15).
    expect(result.current.game.players.map((player) => player?.status)).toEqual([
      "waiting",
      "waiting",
      "waiting",
      "thinking",
    ]);
    // The button is seat 0's, and the blinds ride on it (§5): ellis holds the small blind, jay the
    // big blind.
    expect(result.current.game.players.map((player) => player?.roles)).toEqual([
      ["dealer"],
      ["small-blind"],
      ["big-blind"],
      undefined,
    ]);
    // And the posts read on the felt as the seats' own chips.
    expect(result.current.game.players.map((player) => player?.bet)).toEqual([
      undefined,
      10,
      20,
      undefined,
    ]);
    // The felt badges this seat "· YOU" and the HUD names it when it announces the turn,
    // so exactly one seat — the hero's — has to carry the flag.
    expect(
      result.current.game.players.filter((player) => player?.isHero).map((player) => player?.id),
    ).toEqual(["hero"]);

    // The builder runs the whole hand, so the draft is ready from the deal: empty, open to
    // build, but not confirmable until §19's window opens after the river.
    expect(result.current.words).toMatchObject({
      plays: [],
      word: "",
      open: true,
      confirmable: false,
    });

    await passedToTheHero(result);

    // mira called the big blind on its own beat, so the row the engine armed for the hero is the
    // engine's own bounds: the blind is owed, the opening bet is closed to it (the blind is
    // already out), and the slider runs from the raise floor to the hero's stack.
    expect(row(result)).toEqual({
      minRaise: 40,
      maxRaise: 1_000,
      raiseStep: 20,
      raiseAmount: 40,
      canFold: true,
      canCheck: false,
      callAmount: 20,
      canRaise: true,
      canBet: false,
      canAllIn: true,
      allInAmount: 1_000,
      currentBet: 20,
      primary: "call",
      wager: "raise",
    });
  });

  test("keeps the unrevealed board slots null and fills them down the streets", async () => {
    const result = await table();

    const revealed = () => result.current.game.community.filter((tile) => tile !== null).length;

    for (const [street, count] of [3, 4, 5].entries()) {
      for (let step = 0; step < 30 && revealed() < count; step += 1) await takeTurn(result);

      expect(revealed()).toBe(count);
      expect(result.current.game.community.slice(count)).toEqual(Array(5 - count).fill(null));
      expect(result.current.game.phaseNumber).toBe(3 + street);

      // The bots take their turns on their own beats, so the tap plus the beats it starts are
      // the street, and the table is back on the hero.
      expect(result.current.game.players[0]?.status).toBe("your-turn");
    }
  });

  test("opens a fresh turn per action, so the HUD's countdown re-anchors", async () => {
    const result = await table();
    await passedToTheHero(result);
    const heroTurn = result.current.game.id;

    await act(async () => { result.current.call(); });

    // Check the next actor before the CPU can raise back to the hero. The turn moved — the HUD re-anchors on that — and it moved on the hero's own action.
    expect(result.current.game.id).not.toBe(heroTurn);
  });

  test("opens §19's word window after the river, with the hero's draft ready", async () => {
    const result = await table();

    await playToWindow(result);

    // The window is the table's, not a seat's: nobody is to act, and the HUD counts its
    // sixty seconds rather than a turn's thirty.
    expect(result.current.game.phase).toBe("river");
    expect(result.current.game.secondsRemaining).toBe(60);
    expect(row(result).canFold).toBe(false);

    // The draft was open all hand; the window is what now makes it confirmable.
    expect(result.current.words).toMatchObject({
      plays: [],
      word: "",
      reason: null,
      confirmed: false,
      open: true,
      confirmable: true,
    });
  });

  test("reads the pot off the seats' commitments as the chips come in", async () => {
    const betting = await table(BETTING_SEED);
    await passedToTheHero(betting);

    // mira raised the blind to 60 on its beat, so the hero owes the difference the row states.
    expect(row(betting).canCheck).toBe(false);
    expect(row(betting).callAmount).toBe(60);
    expect(row(betting).canBet).toBe(false);
    expect(row(betting).canRaise).toBe(true);
    // The raise floor is the current bet plus the last raise's increment.
    expect(row(betting).minRaise).toBe(100);
    // The blinds and mira's raise are in the middle; the hero has not paid the call it owes.
    expect(betting.current.game.pot).toBe(90);
    expect(betting.current.game.players.map((player) => player?.bet ?? 0)).toEqual([0, 10, 20, 60]);

    await takeTurn(betting);

    // Every seat matched 60; the flop checks around in this one-word dictionary.
    expect(betting.current.game.pot).toBe(240);
  });

  test("plays the same hand twice for the same seed, and a different one for another", async () => {
    const first = await table();
    await takeTurn(first);

    const replay = await table();
    await takeTurn(replay);
    expect(replay.current.game.community).toEqual(first.current.game.community);

    const other = await table(SEED + 1);
    expect(other.current.game.privateTiles).not.toEqual(first.current.game.privateTiles);
  });
});

describe("useOfflineGame — the starting chips", () => {
  test("seats every player with the picked stack, and New game deals it again", async () => {
    const { result } = await renderHook(() =>
      useOfflineGame({ seed: SEED, dictionary: testDictionary([heroWord()]), startingStack: 2_500 }),
    );
    // Each seat's stack plus what it posted is the pick: the blinds come out of it.
    const sat = () => result.current.game.players.map((player) => (player?.stack ?? 0) + (player?.bet ?? 0));

    expect(sat()).toEqual([2_500, 2_500, 2_500, 2_500]);
    await act(async () => {
      result.current.newGame();
    });
    expect(sat()).toEqual([2_500, 2_500, 2_500, 2_500]);
  });

  test("is 1,000 when nobody picks", async () => {
    const result = await table();
    expect(result.current.game.players.map((player) => (player?.stack ?? 0) + (player?.bet ?? 0))).toEqual([1_000, 1_000, 1_000, 1_000]);
  });
});

describe("useOfflineGame — the hero's clocks", () => {
  test("folds on the deadline when the blind is owed", async () => {
    const result = await table();
    await passedToTheHero(result);
    expect(row(result).canCheck).toBe(false);

    await act(async () => {
      jest.advanceTimersByTime(60_100);
    });

    // The hero gave the hand up rather than paying the blind it owed (§15); a folded seat builds
    // no word, and the chips it had committed stay in the pot.
    expect(result.current.game.players[0]?.status).toBe("fold");
    expect(result.current.words).toBeNull();
    expect(result.current.game.players[0]?.stack).toBe(1_000);
  });

  test("folds on the deadline when nothing is owed", async () => {
    const result = await table();
    // A raise can send the action back to the hero before the first free check.
    for (let turn = 0; turn < 20 && !row(result).canCheck; turn += 1) await takeTurn(result);
    expect(row(result).canCheck).toBe(true);
    const atRest = result.current.game.pot;

    await act(async () => {
      jest.advanceTimersByTime(60_100);
    });
    // The fold is the table's action like any other, so the bots answer it on their beats.
    for (let step = 0; step < 40 && result.current.game.phase === "flop"; step += 1) {
      await beat();
    }

    // §15/ADR 0006: an expired turn folds even when the seat owed nothing and a check was there
    // for it, so the hero's clock ends its hand rather than passing the turn on for free — and
    // the chips it had already committed stay in the pot.
    expect(result.current.game.players[0]?.status).toBe("fold");
    expect(result.current.words).toBeNull();
    expect(result.current.game.pot).toBeGreaterThanOrEqual(atRest);
  });
});

/** The seats' pills, in seat order, as the felt reads them. */
function statuses(result: Table): (GamePlayer["status"] | undefined)[] {
  return result.current.game.players.map((player) => player?.status);
}

/** The seats the table is sitting on: exactly one, while a betting round is open. */
function thinkingSeats(result: Table): number[] {
  return result.current.game.players.flatMap((player, seat) =>
    player?.status === "thinking" ? [seat] : [],
  );
}

/** The deal's tiles for one seat, as the table hands them out. */
function seatTiles(seat: number, seed = SEED): readonly Tile[] {
  return dealHand({ seed, playerCount: SEATS }).privateTiles[seat] ?? [];
}

describe("useOfflineGame — the CPU's beat", () => {
  test("moves one seat per beat rather than the round at once", async () => {
    const result = await table(BETTING_SEED);
    await passedToTheHero(result);

    // The blinds are already out, and the seat that opened the round — mira — raised them on its
    // own beat: the raise is on its own nameplate, and no seat is left thinking while the hero
    // holds the table.
    expect(statuses(result)[3]).toBe("raise");
    expect(thinkingSeats(result)).toEqual([]);
    expect(result.current.game.pot).toBe(90);

    const owed = row(result).callAmount ?? 0;
    const potBefore = result.current.game.pot;
    await act(async () => {
      result.current.call();
    });

    // The hero's call is the hero's own transition: the pot took it, the hero's own pill says
    // what it was, and the seat behind the hero is the one the table sits on.
    expect(result.current.game.pot).toBe(potBefore + owed);
    expect(statuses(result)[0]).toBe("call");
    expect(thinkingSeats(result)).toEqual([1]);

    await beat();

    // One beat, one seat: ellis answered it, and the table sits on the next one.
    expect(thinkingSeats(result)).toEqual([2]);
    expect(statuses(result)[0]).toBe("call");
  });

  test("prints a seat's action for the street it was taken on, and only for that street", async () => {
    const result = await table();
    // Answer the blind and any re-raise until the flop is on the hero.
    for (let turn = 0; turn < 20 && result.current.game.phase === "preflop"; turn += 1) await takeTurn(result);
    expect(result.current.game.phase).toBe("flop");

    // A check moves no chips and leaves no flag on the seat: the nameplate is the only place it
    // can be read.
    expect(statuses(result).slice(1)).toEqual(["check", "check", "check"]);

    // The hero's check closes the street. A street nobody has acted on yet is what the pills
    // show, so the words from the last one do not survive into it — not the bots' and not the
    // hero's own.
    await act(async () => {
      result.current.check();
    });
    expect(result.current.game.phase).toBe("turn");
    expect(statuses(result)).not.toContain("check");
  });

  test("keeps the hand the hero gave up on the table, rather than running it out in the fold", async () => {
    const result = await table(BETTING_SEED);
    await passedToTheHero(result);

    await act(async () => {
      result.current.fold();
    });

    // The fold is the hero's own transition: the street has not rolled, the pot is where the hero
    // left it — the blinds and mira's raise — and the seat behind the hero is the one the table
    // sits on.
    expect(result.current.game.phase).toBe("preflop");
    expect(result.current.game.pot).toBe(90);
    expect(statuses(result)[0]).toBe("fold");
    expect(thinkingSeats(result)).toEqual([1]);

    // The rest of the hand is the table's, not the fold's: it plays on the same beat, one seat at
    // a time, with the payout a hand's worth of beats away rather than already paid.
    await beat();
    expect(thinkingSeats(result)).toEqual([2]);
    expect(result.current.game.phase).toBe("preflop");
  });

  test("confirms the bots' words on their own beats inside §19's window", async () => {
    // Every seat has a word in this dictionary — the hero's own tiles and each bot's — so the
    // window can close on the seats rather than on the clock, and the beats it took to close are
    // what this test counts.
    const dictionary = testDictionary([0, 1, 2, 3].map((seat) => spells(seatTiles(seat))));
    const { result } = await renderHook(() => useOfflineGame({ seed: SEED, dictionary }));
    const felt = result as Table;

    await playToWindow(felt);
    const liveBots = felt.current.game.players.slice(1).filter((seat) => seat && seat.status !== "fold").length;
    expect(liveBots).toBeGreaterThan(0);
    await buildHeroWord(felt);

    // The hero's confirm is the hero's own transition: the window is still open on the bots'
    // slots, and nothing has answered for them.
    expect(felt.current.game.phase).toBe("river");

    let beats = 0;
    for (let step = 0; step < 10 && felt.current.game.phase !== "payout"; step += 1) {
      await beat();
      beats += 1;
    }

    // One seat per beat: only the bots still in the hand confirm.
    expect(felt.current.game.phase).toBe("payout");
    expect(beats).toBe(liveBots);
  });
});

describe("useOfflineGame — §19's window", () => {
  test("builds the hero's word from its own tiles, and pays out on the confirmation", async () => {
    const result = await table();
    await playToWindow(result);

    const plays = heroTiles().map(playOf);
    await act(async () => {
      result.current.setDraft(plays.slice(0, 1));
    });

    // One edit is one submission, and the word is the letters those tiles print — including a
    // draft of one tile, which §12 will not call a word yet.
    expect(result.current.words?.plays).toHaveLength(1);
    expect(result.current.words?.word).toBe(spells(heroTiles().slice(0, 1)));
    expect(result.current.words?.open).toBe(true);

    await act(async () => {
      result.current.setDraft(plays);
    });
    expect(result.current.words?.word).toBe(heroWord());

    await act(async () => {
      result.current.confirmWord();
    });

    // The hero's word is the table's to judge now, and §19 locks it.
    expect(result.current.words?.confirmed).toBe(true);
    expect(result.current.game.phase).toBe("river");

    // A bot whose tiles spell nothing the table counts never confirms, so the window ends the
    // way §19 says it does: with the clock. Only then does the hand pay out on the real judging.
    await runWindowClockOut(result);

    expect(result.current.game.phase).toBe("payout");
    expect(result.current.game.bestScore).toBeGreaterThanOrEqual(expectedScore(heroTiles()));
    // The winner's own word is what the felt's reveal line shows.
    expect(result.current.game.bestWord).toBe(heroWord());
    expect(result.current.game.players.filter((player) => player?.status === "winner")).toHaveLength(1);

    // The pot is a real one now, and it landed in the winner's stack: every chip still on the
    // table.
    expect(result.current.game.pot).toBeGreaterThan(0);
    expect(
      result.current.game.players.reduce((total, player) => total + (player?.stack ?? 0), 0),
    ).toBe(4_000);

  });

  test("refuses a draft the tiles cannot build, and keeps the draft it had", async () => {
    const result = await table();

    const [first] = heroTiles().map(playOf);
    await act(async () => {
      result.current.setDraft([first ?? { tileId: "" }]);
    });
    // §11: a physical tile is played once. The engine refuses a draft that plays it twice, and
    // the draft is left exactly as it was, with the reason on screen.
    await act(async () => {
      result.current.setDraft([first ?? { tileId: "" }, first ?? { tileId: "" }]);
    });

    expect(result.current.words?.plays).toHaveLength(1);
    expect(result.current.words?.reason).toBe("tile-reused");
  });

  test("takes a tile back out of the draft, and clears the draft the hero wants to start over", async () => {
    const result = await table();

    const plays = heroTiles().map(playOf);
    await act(async () => {
      result.current.setDraft(plays);
    });
    await act(async () => {
      result.current.setDraft(plays.slice(1));
    });
    expect(result.current.words?.plays).toEqual([plays[1]]);

    await act(async () => {
      result.current.setDraft([]);
    });
    expect(result.current.words).toMatchObject({ plays: [], word: "" });
  });

  test("previews what §7 makes the draft worth, bonus included at the whole rack", async () => {
    const result = await table();
    await playToWindow(result);

    // Nothing played is nothing to score: the builder shows a word, not a number, until there
    // are letters behind it.
    expect(result.current.words?.score).toBeNull();

    const plays = heroTiles().map(playOf);
    await act(async () => {
      result.current.setDraft(plays.slice(0, 1));
    });
    // §12: one tile is a letter, not a word, so there is still nothing to score.
    expect(result.current.words?.word).toHaveLength(spells(heroTiles().slice(0, 1)).length);
    expect(result.current.words?.score).toBeNull();

    await act(async () => {
      result.current.setDraft(plays);
    });
    expect(result.current.words?.score).toMatchObject({
      letterScore: expectedScore(heroTiles()),
      fullRackBonus: 0,
      total: expectedScore(heroTiles()),
    });

    // The board's tiles are the seat's to play too, so all seven are reachable — and the
    // preview earns §7.3's bonus exactly when they are all in the word.
    const board = result.current.game.community.filter((tile) => tile !== null);
    await act(async () => {
      result.current.setDraft([...plays, ...board.map(playOf)]);
    });

    // `expectedScore` is the test's own §7, rack bonus included, so this is a second opinion
    // on the whole number rather than on the parts of it the engine reports.
    expect(result.current.words?.plays).toHaveLength(7);
    expect(result.current.words?.score).toMatchObject({
      fullRackBonus: 10,
      total: expectedScore([...heroTiles(), ...board]),
    });
  });

  test("reads the word off the order the draft holds, whatever order it was built in", async () => {
    const result = await table();
    await playToWindow(result);

    const plays = heroTiles().map(playOf);
    await act(async () => {
      result.current.setDraft(plays);
    });
    const before = result.current.words;
    expect(before?.word).toBe(heroWord());

    // The strip's order is the word's order, so a reorder arrives as the same tiles the other
    // way round: the letters read backwards and the score does not move.
    await act(async () => {
      result.current.setDraft([plays[1], plays[0]].filter((play) => play !== undefined));
    });

    expect(result.current.words?.word).toBe([...heroWord()].reverse().join(""));
    expect(result.current.words?.score?.total).toBe(before?.score?.total);
  });

  test("starts the next hand from the payout, on a fresh deal", async () => {
    const result = await table();
    await playToWindow(result);
    await buildHeroWord(result);
    await runWindowClockOut(result);
    const finished = result.current.game.id;

    await act(async () => {
      result.current.deal();
    });
    await passedToTheHero(result);

    expect(result.current.game.phase).toBe("preflop");
    expect(result.current.game.id).not.toBe(finished);
    expect(result.current.game.community).toEqual([null, null, null, null, null]);
    // The fresh deal leaves the first turn to a bot, exactly as the session's first one did: the
    // table is on that seat until its beat passes, and then the hero's row is armed again.
    expect(result.current.game.players[0]?.status).toBe("your-turn");
    // A fresh hand is a fresh, empty draft — open to build again, and cleared of the last one.
    expect(result.current.words).toMatchObject({ plays: [], word: "", open: true, confirmable: false });
  });

  test("keeps every letter of a word a multiplier tile prints at its §6 value", async () => {
    const tiles = heroTiles();
    const letters = tiles.map((tile) => LETTER_VALUES[tile.letter as Letter]);

    expect(expectedScore(tiles)).toBe(letters.reduce((sum, value) => sum + value, 0));
  });
});

describe("useOfflineGame — the chips in flight", () => {
  test("names the hand, not the turn, so a per-hand effect has something stable to key on", async () => {
    const result = await table();
    const opening = result.current.game;

    expect(opening.handId).toBe("offline-hand-1");

    await takeTurn(result);

    // The turn moved — the HUD re-anchors on that — and the hand did not.
    expect(result.current.game.id).not.toBe(opening.id);
    expect(result.current.game.handId).toBe(opening.handId);
  });

  test("posts the blinds at the deal: the chips are in the pot before any seat has acted", async () => {
    const result = await table(BETTING_SEED);

    // The deal commits both blinds (§5, §14), so the first frame is already 30 chips deep — and no
    // flight carries them. The deal is the state the felt starts from, not a transition it plays,
    // and a flight is read off the commitments either side of a transition.
    expect(result.current.game.flights).toEqual([]);
    expect(result.current.game.pot).toBe(30);

    await passedToTheHero(result);

    // mira's raise came through the beat, and it is on the felt as a flight rather than as a pot
    // that moved on its own.
    expect(result.current.game.pot).toBe(90);
    expect(result.current.game.flights.map((flight) => flight.seatIndex)).toContain(3);
  });

  test("sends a flight for what a seat paid, when it paid it", async () => {
    const result = await table(BETTING_SEED);
    await passedToTheHero(result);

    const owed = row(result).callAmount ?? 0;
    await takeTurn(result);

    const { flights, pot } = result.current.game;
    // The hero paid the call the row stated, on the street it was paid in: its own beat's flight,
    // and not a share of a batch the whole round moved in.
    expect(flights).toContainEqual({
      id: "offline-hand-1:preflop:0:in",
      seatIndex: 0,
      amount: owed,
      direction: "in",
    });
    // No seat has two nodes on the same path, and every chip the middle holds is one of these
    // flights or one of the two blinds the deal posted: nothing else reaches the pot without a
    // flight to carry it.
    expect(new Set(flights.map((flight) => flight.id)).size).toBe(flights.length);
    expect(flights.reduce((total, flight) => total + flight.amount, 0)).toBe(pot - BLINDS_POSTED);
  });

  test("keeps the flights it already has when the same state is rendered again", async () => {
    const dictionary = testDictionary([heroWord(BETTING_SEED)]);
    const { result, rerender } = await renderHook(() =>
      useOfflineGame({ seed: BETTING_SEED, dictionary }),
    );
    const felt = result as Table;

    await takeTurn(felt);
    const ids = felt.current.game.flights.map((flight) => flight.id);
    expect(ids.length).toBeGreaterThan(0);

    // The chips are put in the air by the transition that committed them, never by a render: a
    // seat re-rendering the table — the HUD's clock ticks once a second — carries the same chips.
    await rerender(undefined);
    await rerender(undefined);

    expect(felt.current.game.flights.map((flight) => flight.id)).toEqual(ids);
  });

  test("ends a flight exactly once, by the id the layer reported", async () => {
    const result = await table(BETTING_SEED);

    await takeTurn(result);

    const ids = result.current.game.flights.map((flight) => flight.id);
    expect(ids.length).toBeGreaterThan(1);
    const [landed, ...stillFlying] = ids;

    await act(async () => {
      result.current.endChipFlight(landed ?? "");
    });

    expect(result.current.game.flights.map((flight) => flight.id)).toEqual(stillFlying);

    // The layer reports its own flight, and nothing else would; a report that arrives twice is
    // not a second landing.
    await act(async () => {
      result.current.endChipFlight(landed ?? "");
    });

    expect(result.current.game.flights.map((flight) => flight.id)).toEqual(stillFlying);
  });

  test("leaves no flight from the last hand when the next one is dealt", async () => {
    const result = await table(BETTING_SEED);
    await takeTurn(result);
    await playToWindow(result);
    await buildHeroWord(result);
    await runWindowClockOut(result);

    // A test has no layer over the felt, so nothing reports these chips landing: the hand ends
    // with its flights still in the air, which is exactly what the deal has to clear.
    expect(result.current.game.flights.length).toBeGreaterThan(0);

    await act(async () => {
      result.current.deal();
    });

    expect(result.current.game.phase).toBe("preflop");
    expect(result.current.game.handId).toBe("offline-hand-2");
    expect(result.current.game.flights).toEqual([]);
  });
});

describe("useOfflineGame — the Wild table (§44)", () => {
  beforeEach(() => {
    jest.mocked(chooseBotPower).mockClear();
    jest.mocked(decideBotPowerUse).mockClear();
  });

  test("replays actual CPU picks in seat order, one per beat, with no eager policy work", async () => {
    async function run() {
      const origin = Date.now();
      const dictionary = testDictionary([heroWord()]);
      const hook = await renderHook(() => useOfflineGame({ seed: SEED, dictionary, powerUps: "choose3" }));
      const result = hook.result as Table;
      await beat();
      await beat();
      expect(chooseBotPower).not.toHaveBeenCalled();
      expect(decideBotPowerUse).not.toHaveBeenCalled();
      await act(async () => result.current.pickPower("random_wild"));
      expect(chooseBotPower).not.toHaveBeenCalled();
      for (const [index, id] of ["ellis", "jay", "mira"].entries()) {
        await beat();
        expect(chooseBotPower).toHaveBeenCalledTimes(index + 1);
        const [state, playerId] = jest.mocked(chooseBotPower).mock.calls[index] ?? [];
        expect(playerId).toBe(id);
        const power = jest.mocked(chooseBotPower).mock.results[index]?.value;
        expect(state?.powers?.draw.slots.find((slot) => slot.playerId === id)?.offers).toContain(power);
        expect(result.current.game.pot).toBe(BLINDS_POSTED);
        expect(result.current.powers?.draw === null).toBe(index === 2);
      }
      expect(decideBotPowerUse).not.toHaveBeenCalled();
      const trace = jest.mocked(chooseBotPower).mock.calls.map(([, id], index) =>
        [id, jest.mocked(chooseBotPower).mock.results[index]?.value],
      );
      await hook.unmount();
      jest.setSystemTime(origin);
      jest.mocked(chooseBotPower).mockClear();
      return trace;
    }
    const first = await run();
    expect(await run()).toEqual(first);
    // Seed 7's picks, pinned: Wild for Ellis and Mira, Vowel Magnet for Jay.
    expect(first).toEqual([["ellis", "blank_tile"], ["jay", "vowel_magnet"], ["mira", "vowel_magnet"]]);
  });

  test("commits Mira's actual power use separately from its bet and keeps its swap private", async () => {
    const result = await wildTable();
    await pick(result, "random_wild");
    for (let step = 0; step < 3; step += 1) await beat();
    const before = result.current.game;
    await beat();
    const event = { handId: 1, seat: 3, name: "Mira", mine: false, powerUpId: "vowel_magnet", street: "preflop" } as const;
    expect(result.current.powers?.used).toEqual([event]);
    expect(result.current.game.players[3]?.powerTag).toBe("VOWEL");
    expect(result.current.game.players[3]?.status).toBe("thinking");
    expect(result.current.game.pot).toBe(before.pot);
    expect(result.current.game.betting).toEqual(before.betting);
    expect(result.current.game.privateTiles).toEqual(before.privateTiles);
    expect(result.current.powers?.swap).toBeNull();
    expect(result.current.powers?.held?.used).toBe(false);
    const [state, id, now] = jest.mocked(decideBotPowerUse).mock.calls[0] ?? [];
    expect(id).toBe("mira");
    expect(state?.endsAtMs).toBe((now ?? 0) - BEAT_MS + OFFLINE_TURN_MS);
    const deadline = state?.endsAtMs;
    await beat();
    const next = jest.mocked(decideBotPowerUse).mock.calls[1]?.[0];
    expect(next?.endsAtMs).toBe(deadline);
    expect(next?.powers?.held.mira?.used).toBe(true);
    expect(result.current.game.pot).toBeGreaterThan(before.pot);
    expect(result.current.game.players[3]?.powerTag).toBe("VOWEL");
    expect(result.current.game.players[3]?.status).toBe("call");
    expect(JSON.stringify(result.current.game)).not.toContain("power-3");
    await act(async () => result.current.endPowerUsed(event));
    expect(result.current.powers?.used).toEqual([]);
  });

  test("an all-in wordless bot uses in the word window and confirms the new word on a later beat", async () => {
    const actual = jest.requireActual<typeof import("@wordpoker/game-rules")>("@wordpoker/game-rules");
    // Seed 211: Ellis holds R + T/S over a board with two Es; Vowel Magnet rolls the third E, making EEE from a wordless rack/board.
    jest.mocked(startHand).mockImplementationOnce((options) => actual.startHand({ ...options,
      players: ["hero", "ellis"], stacks: [{ playerId: "hero", stack: 10 }, { playerId: "ellis", stack: 20 }],
    }));
    const dictionary = testDictionary(["EEE"]);
    const hook = await renderHook(() => useOfflineGame({ seed: 211, dictionary, powerUps: "choose3" }));
    const result = hook.result as Table;
    await pick(result, "vowel_magnet");
    await beat();
    expect(result.current.words?.confirmable).toBe(true);
    const before = result.current.game;
    await beat();
    const [state, id] = jest.mocked(decideBotPowerUse).mock.calls[0] ?? [];
    const replaced = (jest.mocked(decideBotPowerUse).mock.results[0]?.value as { tileId?: string } | null)?.tileId;
    expect(id).toBe("ellis");
    expect(state?.seats[1]?.allIn).toBe(true);
    if (state === undefined) throw new Error("the real policy was called");
    expect(chooseOfflineWord({ available: availableTiles(state, 1), dictionary })).toBeNull();
    expect(result.current.powers?.used).toEqual([
      { handId: 1, seat: 1, name: "Ellis", mine: false, powerUpId: "vowel_magnet", street: "river" },
    ]);
    expect(result.current.game.pot).toBe(before.pot);
    expect(result.current.results).toBeNull();
    expect(JSON.stringify(result.current.game)).not.toContain("power-1");
    expect(result.current.wordCheck).toEqual({ checksRemaining: WORD_CHECKS_PER_HAND, result: null });
    await beat();
    const afterUse = jest.mocked(decideBotPowerUse).mock.calls[1]?.[0];
    expect(afterUse?.endsAtMs).toBe(state.endsAtMs);
    expect(afterUse?.seats[1]?.privateTiles.map((tile) => tile.id)).toContain("power-1");
    // Even a confirmed CPU word is private until payout.
    expect(result.current.results).toBeNull();
    expect(JSON.stringify({ game: result.current.game, words: result.current.words, powers: result.current.powers,
      wordCheck: result.current.wordCheck })).not.toContain("power-1");
    await act(async () => jest.advanceTimersByTime(WORD_WINDOW_MS));
    const ellis = result.current.results?.seats.find((seat) => seat.playerId === "ellis");
    expect(ellis?.word).toBe("EEE");
    expect(ellis?.tiles.some((tile) => tile.id === "power-1")).toBe(true);
    expect(ellis?.tiles.some((tile) => tile.id === replaced)).toBe(false);
  });

  test("a wordless window stops scheduling policy searches when no bot can make a move", async () => {
    const actual = jest.requireActual<typeof import("@wordpoker/game-rules")>("@wordpoker/game-rules");
    jest.mocked(startHand).mockImplementationOnce((options) => actual.startHand({ ...options,
      players: ["hero", "ellis"], stacks: [{ playerId: "hero", stack: 10 }, { playerId: "ellis", stack: 20 }],
    }));
    const dictionary = testDictionary(["ZZZZZZZ"]);
    const hook = await renderHook(() => useOfflineGame({ seed: 0, dictionary, powerUps: "choose3" }));
    const result = hook.result as Table;
    await pick(result, "vowel_magnet");
    for (let step = 0; step < 3; step += 1) await beat();
    const calls = jest.mocked(decideBotPowerUse).mock.calls.length;
    expect(calls).toBe(2); // One use, then one unsuccessful word beat from the swapped rack.
    for (let step = 0; step < 4; step += 1) await beat();
    expect(decideBotPowerUse).toHaveBeenCalledTimes(calls);
    expect(result.current.results).toBeNull();
    await act(async () => jest.advanceTimersByTime(WORD_WINDOW_MS));
    expect(result.current.game.phase).toBe("payout");
  });

  test("drops a use if policy evaluation crosses the deadline and never renews the clock", async () => {
    const actual = jest.requireActual<typeof import("@wordpoker/game-rules")>("@wordpoker/game-rules");
    const result = await wildTable();
    await pick(result, "random_wild");
    for (let step = 0; step < 3; step += 1) await beat();
    jest.mocked(decideBotPowerUse).mockImplementationOnce((state, id, now) => {
      const answer = actual.decideBotPowerUse(state, id, now);
      expect(answer).not.toBeNull();
      jest.spyOn(Date, "now").mockReturnValue(state.endsAtMs);
      return answer;
    });
    await beat();
    expect(result.current.powers?.used).toEqual([]);
    expect(result.current.game.pot).toBe(BLINDS_POSTED);
    jest.mocked(Date.now).mockRestore();
    await act(async () => jest.advanceTimersByTime(OFFLINE_TURN_MS - BEAT_MS + 25));
    expect(result.current.game.players[3]?.status).toBe("fold");
    expect(result.current.powers?.used).toEqual([]);
  });

  test("a delayed draw callback at the deadline makes no policy pick", async () => {
    const result = await wildTable();
    const deadline = result.current.powers?.draw?.endsAtMs;
    if (deadline === undefined) throw new Error("the draw has no clock");
    await pick(result, "vowel_magnet");
    const clock = jest.spyOn(Date, "now").mockReturnValue(deadline);
    await beat();
    clock.mockRestore();
    expect(chooseBotPower).not.toHaveBeenCalled();
    expect(result.current.powers?.draw?.picked).toBe("vowel_magnet");
    await act(async () => jest.advanceTimersByTime(NO_CLOCK_MS - BEAT_MS + 25));
    expect(result.current.powers?.draw).toBeNull();
    expect(chooseBotPower).not.toHaveBeenCalled();
  });

  test("a power spent with one beat of turn budget left does not reserve time for a bet", async () => {
    const actual = jest.requireActual<typeof import("@wordpoker/game-rules")>("@wordpoker/game-rules");
    jest.mocked(startHand).mockImplementationOnce((options) => actual.startHand({ ...options,
      turnDurationMs: BEAT_MS + 10,
    }));
    const result = await wildTable();
    await pick(result, "vowel_magnet");
    for (let step = 0; step < 4; step += 1) await beat();
    expect(result.current.powers?.used[0]?.name).toBe("Mira");
    expect(result.current.game.pot).toBe(BLINDS_POSTED);
    await act(async () => jest.advanceTimersByTime(35));
    expect(result.current.game.players[3]?.status).toBe("fold");
    expect(result.current.game.pot).toBe(BLINDS_POSTED);
    expect(jest.mocked(decideBotPowerUse).mock.calls.map(([, id]) => id)).toEqual(["mira"]);
  });

  /** A Wild table (`?powers=wild`): every dealt-in seat draws. */
  async function wildTable(seed = SEED): Promise<Table> {
    const dictionary = testDictionary([heroWord(seed)]);
    const { result } = await renderHook(() =>
      useOfflineGame({ seed, dictionary, powerUps: "choose3" }),
    );
    return result as Table;
  }

  async function pick(result: Table, powerUpId: PowerUpId) {
    await act(async () => {
      result.current.pickPower(powerUpId);
    });
  }

  async function use(result: Table, powerUpId: PowerUpId, tileId: string) {
    await act(async () => {
      result.current.usePower(powerUpId, tileId);
    });
  }

  function heroTile(index: number): Tile {
    const tile = heroTiles()[index];
    if (tile === undefined) throw new Error(`the hero has no tile ${index}`);
    return tile;
  }

  test("leaves a table that asks for no mode exactly as it was", async () => {
    const classic = await table();
    const { result } = await renderHook(() =>
      useOfflineGame({ seed: SEED, dictionary: testDictionary([heroWord()]), powerUps: "off" }),
    );

    expect(classic.current.powers).toBeNull();
    expect((result as Table).current.powers).toBeNull();
    expect((result as Table).current.game.privateTiles).toEqual(classic.current.game.privateTiles);
  });

  test("opens the hero's draw on the deal and holds the table until it closes", async () => {
    const result = await wildTable();

    expect(result.current.powers).toMatchObject({
      draw: { offers: drawOffers(SEED, 0), picked: null },
      held: null,
      swap: null,
      used: [],
    });
    // The same tiles as the Classic table: the draw rolls from its own stream.
    expect(result.current.game.privateTiles).toEqual(heroTiles());
    // Nobody is on the clock while the draw is open, so no bot moves on its beat.
    expect(result.current.game.players.map((player) => player?.status)).toEqual([
      "waiting",
      "waiting",
      "waiting",
      "waiting",
    ]);
    await beat();
    await beat();
    expect(result.current.game.pot).toBe(BLINDS_POSTED);
    // Nobody is waiting on the hero, so the HUD counts nothing down; the action row waits too.
    expect(result.current.game.untimed).toBe(true);
    expect(row(result)).toMatchObject({ canFold: false, canCheck: false, canBet: false, canAllIn: false });
  });

  test("keeps the hero's pick and puts pre-flop's first seat on the clock", async () => {
    const result = await wildTable();
    const kept = drawOffers(SEED, 0)[1];
    if (kept === undefined) throw new Error("the draw offers three powers");

    await pick(result, kept);

    expect(result.current.powers?.draw?.picked).toBe(kept);
    for (let step = 0; step < 2; step += 1) {
      await beat();
      expect(result.current.powers?.draw).not.toBeNull();
      expect(result.current.game.pot).toBe(BLINDS_POSTED);
      expect(row(result).canFold).toBe(false);
    }
    await beat();
    expect(result.current.powers?.draw).toBeNull();
    // mira is on the clock, so the power is held but cannot be used yet.
    expect(result.current.powers?.held).toEqual({ id: kept, used: false, usable: false });
    expect(result.current.game.players[3]?.status).toBe("thinking");
    // Pre-flop's clock starts when the draw closes: a new turn, on the betting budget.
    expect(result.current.game.secondsRemaining).toBe(OFFLINE_TURN_MS / 1_000);

    await passedToTheHero(result);
    expect(result.current.powers?.held).toEqual({ id: kept, used: false, usable: true });
  });

  test("waits for a hero who takes minutes over the draw, and keeps the power it picked", async () => {
    const result = await wildTable();

    await act(async () => {
      jest.advanceTimersByTime(POWER_DRAW_MS * 30);
    });
    expect(result.current.powers?.draw?.picked).toBeNull();
    expect(result.current.powers?.held).toBeNull();

    const kept = drawOffers(SEED, 0)[2]!;
    await pick(result, kept);
    for (let step = 0; step < 3; step += 1) await beat();
    expect(result.current.powers?.draw).toBeNull();
    expect(result.current.powers?.held?.id).toBe(kept);
    // The draw closing starts the table, and its clock: the bots move on their beat again.
    expect(result.current.game.untimed).toBeUndefined();
    await passedToTheHero(result);
    expect(row(result).canFold).toBe(true);
  });

  test("uses the power on the hero's turn: the tile swaps, the table sees it, the turn stays", async () => {
    const result = await wildTable();
    await pick(result, "random_wild");
    await passedToTheHero(result);

    await use(result, "random_wild", heroTile(0).id);

    const swap = result.current.powers?.swap;
    expect(swap).toMatchObject({ handId: 1, powerUpId: "random_wild", discardedTileId: heroTile(0).id });
    expect(swap?.tile.id).toBe(swappedTileId(0));
    expect(result.current.game.privateTiles).toEqual([swap?.tile, heroTile(1)]);
    expect(result.current.powers?.held).toEqual({ id: "random_wild", used: true, usable: false });
    // Public, and named for the felt's card.
    expect(result.current.powers?.used.filter((event) => event.mine)).toEqual([
      { handId: 1, seat: 0, powerUpId: "random_wild", street: "preflop", name: "Guest", mine: true },
    ]);
    expect(result.current.game.players[0]?.powerTag).toBe("WILD");
    // Using a power is not a betting action: the row is still the hero's.
    expect(row(result).canFold).toBe(true);

    // The hero's call sits beside the tag on the nameplate, rather than replacing it.
    await act(async () => {
      result.current.call();
    });
    expect(result.current.game.players[0]?.powerTag).toBe("WILD");
    expect(result.current.game.players[0]?.status).toBe("call");

    // The felt's card clears, and says so.
    const others = result.current.powers?.used.filter((event) => !event.mine);
    const event = result.current.powers?.used.find((event) => event.mine);
    if (event === undefined) throw new Error("the use made a public event");
    await act(async () => {
      result.current.endPowerUsed(event);
    });
    expect(result.current.powers?.used).toEqual(others);
  });

  test("stops offering the power on the deadline, before the clock settles the turn", async () => {
    const result = await wildTable();
    await pick(result, "random_wild");
    await passedToTheHero(result);
    expect(result.current.powers?.held?.usable).toBe(true);

    // The turn's own timer settles a beat after the deadline; the power goes dark on it.
    await act(async () => {
      jest.advanceTimersByTime(OFFLINE_TURN_MS);
    });

    expect(result.current.game.players[0]?.status).not.toBe("fold");
    expect(result.current.powers?.held).toEqual({ id: "random_wild", used: false, usable: false });
  });

  test("refuses a use off the hero's turn, and changes nothing", async () => {
    const result = await wildTable();
    await pick(result, "random_wild");

    await use(result, "random_wild", heroTile(0).id);

    expect(result.current.powers?.held).toMatchObject({ used: false });
    expect(result.current.powers?.used).toEqual([]);
    expect(result.current.game.privateTiles).toEqual(heroTiles());
  });

  test("takes the discarded tile out of the draft the hero is building between streets", async () => {
    const result = await wildTable();
    await pick(result, "vowel_magnet");
    await passedToTheHero(result);
    await act(async () => {
      result.current.setDraft(heroTiles().map(playOf));
    });

    await use(result, "vowel_magnet", heroTile(0).id);

    expect(result.current.words?.plays).toEqual([playOf(heroTile(1))]);
  });

  test("uses the power in §19's window, and judges the draft with the new tile in it", async () => {
    const result = await wildTable();
    await pick(result, "vowel_magnet");
    await playToWindow(result);

    await use(result, "vowel_magnet", heroTile(0).id);
    const tile = result.current.powers?.swap?.tile;
    if (tile === undefined) throw new Error("the swap landed");
    expect(tile.letter).toMatch(/^[AEIOU]$/);

    await act(async () => {
      result.current.setDraft([{ tileId: tile.id }, playOf(heroTile(1))]);
    });

    expect(result.current.words).toMatchObject({
      plays: [{ tileId: tile.id }, playOf(heroTile(1))],
      word: `${tile.letter}${heroTile(1).letter}`,
    });
    expect(result.current.powers?.used.filter((event) => event.mine)).toEqual([
      { handId: 1, seat: 0, powerUpId: "vowel_magnet", street: "river", name: "Guest", mine: true },
    ]);
  });

  test("keeps the Wild table for a new session", async () => {
    const result = await wildTable();

    await act(async () => {
      result.current.newGame();
    });

    expect(result.current.powers?.draw).not.toBeNull();
  });
});

describe("useOfflineGame — a session's own seats", () => {
  test("names each seat by who sits in it, not by its place at the table", async () => {
    const dictionary = testDictionary();
    const jay = await renderHook(() =>
      useOfflineGame({ seed: SEED, dictionary, session: storySession({ players: ["hero", "jay"] }, dictionary) }),
    );
    expect(jay.result.current.game.players.map((player) => player?.name)).toEqual(["Guest", "Jay"]);
    const boss = await renderHook(() =>
      useOfflineGame({ seed: SEED, dictionary, session: storySession({ players: ["hero", "professor"], bosses: { professor: "professor" } }, dictionary) }),
    );
    expect(boss.result.current.game.players[1]?.name).toBe("The Professor");
  });
});

describe("useOfflineGame — continuous play (STO-1110)", () => {
  /** Runs the table's clock until the hand pays out, the hero answering nothing. */
  async function idleToPayout(result: Table) {
    for (let step = 0; step < 600 && result.current.game.phase !== "payout"; step += 1) await beat();
    expect(result.current.game.phase).toBe("payout");
  }

  test("deals the next hand on its own: the clock starts when the results are up", async () => {
    const result = await table();
    await playToWindow(result);
    await buildHeroWord(result);
    await runWindowClockOut(result);
    const finished = result.current.game.handId;

    // Nothing deals while the results are not yet up (a celebration may still hold them).
    await act(async () => {
      jest.advanceTimersByTime(10_000);
    });
    expect(result.current.game.phase).toBe("payout");
    expect(result.current.nextHandAt).toBeNull();

    await act(async () => {
      result.current.armNextHand();
    });
    expect(result.current.nextHandAt).not.toBeNull();
    await act(async () => {
      jest.advanceTimersByTime(6_900);
    });
    expect(result.current.game.phase).toBe("payout");
    await act(async () => {
      jest.advanceTimersByTime(200);
    });
    expect(result.current.game.phase).toBe("preflop");
    expect(result.current.game.handId).not.toBe(finished);
    expect(result.current.nextHandAt).toBeNull();
  });

  test("sits the hero out of the next hand with its chips, and deals it back in", async () => {
    const result = await table();
    await playToWindow(result);
    await buildHeroWord(result);
    await runWindowClockOut(result);

    await act(async () => {
      result.current.setSitOut(true);
    });
    expect(result.current.sitOutNext).toBe(true);
    await act(async () => {
      result.current.deal();
    });
    expect(result.current.game.phase).toBe("preflop");
    expect(result.current.sittingOut).toBe(true);
    expect(result.current.game.privateTiles).toEqual([]);
    // The table restacks, and a seat sitting out posts no blind: its whole stack is still there.
    expect(result.current.game.players[0]?.stack).toBe(1_000);

    // The bots play the hand around the empty seat.
    await idleToPayout(result);
    await act(async () => {
      result.current.setSitOut(false);
    });
    await act(async () => {
      result.current.deal();
    });
    expect(result.current.sittingOut).toBe(false);
    expect(result.current.game.privateTiles).toHaveLength(2);
  });

  test("sits the hero out after two expired turns in a row", async () => {
    const result = await table();
    for (let hand = 0; hand < 2; hand += 1) {
      await passedToTheHero(result);
      await act(async () => {
        jest.advanceTimersByTime(60_100);
      });
      expect(result.current.game.players[0]?.status).toBe("fold");
      if (hand === 0) {
        expect(result.current.sitOutNext).toBe(false);
        await idleToPayout(result);
        await act(async () => {
          result.current.deal();
        });
      }
    }
    expect(result.current.sitOutNext).toBe(true);
  });
});
