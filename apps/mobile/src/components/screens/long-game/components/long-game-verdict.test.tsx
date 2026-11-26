import { fireEvent, render } from "@testing-library/react-native";

import { startRun, type LongGameRun } from "@wordpoker/game-rules";

import { LongGamePauseCard, LongGameVerdictCard } from "./long-game-verdict";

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

test("a showdown's card says what the rival played", async () => {
  const hand = { end: "showdown", won: false, score: 7, privateTilesUsed: 2, stonePoints: 0, glassPoints: 0, glassPlayed: false, heroStack: 960, rivalStack: 1040 } as const;
  const verdict = { hand, steps: [], banked: 0, total: 0, cleared: false, wonNow: false, shattered: false, rivalWord: { word: "FUMES", score: 16 } };
  const view = await render(
    <LongGameVerdictCard handsLeft={2} onEndRun={jest.fn()} onNextHand={jest.fn()} onToDraft={jest.fn()} run={{ ...PLAYING, handsUsed: 1 }} verdict={verdict} word="EAST" />,
  );
  expect(view.getByTestId("long-game-rival-word")).toHaveTextContent(/FUMES · 16 PTS/);
  expect(view.getByText("THE RIVAL PLAYED")).toBeTruthy();
});
