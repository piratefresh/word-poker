import { fireEvent, render } from "@testing-library/react-native";

import { startRun, type LongGameRun } from "@wordpoker/game-rules";

import { LongGamePauseCard } from "./long-game-verdict";

jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn() }));

const PLAYING: LongGameRun = { ...startRun(5), draft: null };

function pause(run: LongGameRun) {
  const handlers = { onResume: jest.fn(), onNewRun: jest.fn(), onEndRun: jest.fn(), onLeave: jest.fn() };
  return { handlers, screen: render(<LongGamePauseCard run={run} {...handlers} />) };
}

test("the pause menu ends a won run for its results", async () => {
  const { screen, handlers } = pause({ ...PLAYING, table: 5, won: true });
  fireEvent.press((await screen).getByTestId("long-game-end-run"));
  expect(handlers.onEndRun).toHaveBeenCalled();
});

test("the pause menu offers no end to a run not yet won", async () => {
  const view = await pause(PLAYING).screen;
  expect(view.queryByTestId("long-game-end-run")).toBeNull();
});
