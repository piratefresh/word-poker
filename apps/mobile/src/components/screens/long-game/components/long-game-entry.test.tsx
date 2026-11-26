import { fireEvent, render } from "@testing-library/react-native";

import { LONG_GAME_PICK_POOL, startRun } from "@wordpoker/game-rules";

import { EMPTY_LONG_GAME_RECORDS, LONG_GAME_SAVE_VERSION, type SavedLongGame } from "@/features/long-game/long-game-save";

import { LongGameEntry, parseSeed } from "./long-game-entry";

jest.mock("@/lib/storage/claim-store", () => ({ readItem: () => null, writeItem: () => undefined }));

const saved: SavedLongGame = { version: LONG_GAME_SAVE_VERSION, run: startRun(5), bestWord: null, bestAtStart: { table: 0, score: 0 } };

function entry(props: Partial<Parameters<typeof LongGameEntry>[0]> = {}) {
  const handlers = { onContinue: jest.fn(), onNewRun: jest.fn(), onLeave: jest.fn() };
  return { handlers, screen: render(<LongGameEntry records={EMPTY_LONG_GAME_RECORDS} saved={null} {...handlers} {...props} />) };
}

test("a typed seed is a whole number or nothing", () => {
  expect(parseSeed(" 4242 ")).toBe(4242);
  expect(parseSeed("-3")).toBe(-3);
  expect(parseSeed("4.2")).toBeNull();
  expect(parseSeed("abc")).toBeNull();
  expect(parseSeed("")).toBeNull();
});

test("shows the records and the picks found, the rest undiscovered", async () => {
  const records = { ...EMPTY_LONG_GAME_RECORDS, furthestTable: 4, runWins: 2, bestWord: { word: "QUIZ", score: 42 }, discovered: ["cash_in" as const] };
  const { screen } = entry({ records });
  const view = await screen;
  expect(view.getByText("Furthest table 4")).toBeTruthy();
  expect(view.getByText(/QUIZ · 42 PTS · 2 run wins/)).toBeTruthy();
  expect(view.getByTestId("long-game-pick-cash_in")).toHaveTextContent("Cash In");
  expect(view.getAllByText("???")).toHaveLength(LONG_GAME_PICK_POOL.length - 1);
});

test("with no run saved, a new run starts at once, from a typed seed too", async () => {
  const { screen, handlers } = entry();
  const view = await screen;
  expect(view.queryByTestId("long-game-continue-run")).toBeNull();
  await fireEvent.changeText(view.getByTestId("long-game-seed-input"), "77");
  await fireEvent.press(view.getByTestId("long-game-play-seed"));
  expect(handlers.onNewRun).toHaveBeenCalledWith(77);
});

test("over a saved run, continue picks it up and a new run asks first", async () => {
  const { screen, handlers } = entry({ saved });
  const view = await screen;
  await fireEvent.press(view.getByTestId("long-game-continue-run"));
  expect(handlers.onContinue).toHaveBeenCalled();

  await fireEvent.press(view.getByTestId("long-game-new-run"));
  expect(handlers.onNewRun).not.toHaveBeenCalled();
  await fireEvent.press(view.getByTestId("long-game-confirm-new-run"));
  expect(handlers.onNewRun).toHaveBeenCalledWith(undefined);
});
