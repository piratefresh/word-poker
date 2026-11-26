import { fireEvent, render } from "@testing-library/react-native";

import { RUN_PICKS } from "@wordpoker/contracts";
import { LONG_GAME_RULES, startRun, tableTarget, type LongGameRun } from "@wordpoker/game-rules";

import { BOSS_RULES } from "@/features/long-game/long-game-picks";

import { LongGameDraft } from "./long-game-draft";

jest.mock("@/lib/storage/claim-store", () => ({ readItem: () => null, writeItem: () => undefined }));
jest.mock("expo-router", () => ({ useFocusEffect: () => undefined }));

const OPENING: LongGameRun = { ...startRun(5), draft: ["hooked", "cash_in", "stone"] };

function draft(run: LongGameRun) {
  const handlers = { onTake: jest.fn(), onPass: jest.fn(), onLeave: jest.fn() };
  return { handlers, screen: render(<LongGameDraft run={run} {...handlers} />) };
}

test("shows the three offers with their lines, the loadout, and the table they go into", async () => {
  const view = await draft(OPENING).screen;
  expect(view.getByText(RUN_PICKS.hooked.description)).toBeTruthy();
  expect(view.getByText(RUN_PICKS.cash_in.description)).toBeTruthy();
  expect(view.getByTestId("long-game-draft-loadout")).toHaveTextContent(/HOLDING · 0 OF 3/);
  expect(view.getByText(new RegExp(`Table 1 · reach ${tableTarget(1)} PTS`))).toBeTruthy();
  expect(view.queryByTestId("long-game-draft-boss")).toBeNull();
});

test("takes the chosen offer, or passes", async () => {
  const { screen, handlers } = draft(OPENING);
  const view = await screen;
  await fireEvent.press(view.getByTestId("long-game-draft-cash_in"));
  await fireEvent.press(view.getByTestId("long-game-take"));
  expect(handlers.onTake).toHaveBeenCalledWith("cash_in", undefined);
  await fireEvent.press(view.getByTestId("long-game-pass"));
  expect(handlers.onPass).toHaveBeenCalled();
});

test("at the cap, taking a pick asks which held one it replaces", async () => {
  const run: LongGameRun = { ...OPENING, loadout: ["insurance", "glass", "devils_bet"] };
  const { screen, handlers } = draft(run);
  const view = await screen;
  await fireEvent.press(view.getByTestId("long-game-draft-stone"));
  await fireEvent.press(view.getByTestId("long-game-take"));
  expect(handlers.onTake).not.toHaveBeenCalled();
  expect(view.getByText("Swap out which for Stone?")).toBeTruthy();
  await fireEvent.press(view.getByTestId("long-game-draft-glass"));
  await fireEvent.press(view.getByTestId("long-game-take"));
  expect(handlers.onTake).toHaveBeenCalledWith("stone", "glass");
});

test("before a boss table, names the boss and its rule", async () => {
  const cleared: LongGameRun = { ...OPENING, table: LONG_GAME_RULES.bossEvery - 1, status: "drafting" };
  const view = await draft(cleared).screen;
  expect(view.getByTestId("long-game-draft-boss")).toHaveTextContent(new RegExp(BOSS_RULES["both-private-tiles"].line));
  expect(view.getByText(new RegExp(`Table ${LONG_GAME_RULES.bossEvery} · reach`))).toBeTruthy();
});
