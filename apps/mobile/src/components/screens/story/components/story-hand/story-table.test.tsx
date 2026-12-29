import { fireEvent, render } from "@testing-library/react-native";

import { DICTIONARIES, createDictionary } from "@wordpoker/game-rules";

import { CHAPTER_MAPS } from "@/features/story/chapter-maps";

import { StoryTable } from "./story-table";

// The felt is its own suite's; here it is the HUD's "?" and nothing else.
jest.mock("@/components/screens/game/game-screen", () => ({
  GameScreen: ({ onHelp }: { onHelp?: () => void }) => {
    const { Pressable } = jest.requireActual<typeof import("react-native")>("react-native");
    return <Pressable onPress={onHelp} testID="hud-help-button" />;
  },
}));
jest.mock("@/lib/quests/quests-provider", () => ({ useQuests: () => ({ refresh: jest.fn(), refreshCoins: jest.fn() }) }));
jest.mock("@/auth/client/auth-client", () => ({
  authClient: { useSession: () => ({ data: null, isPending: false }) },
}));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual<{ default: unknown }>("react-native-safe-area-context/jest/mock").default,
);

const dictionary = createDictionary({
  id: "en_US-large", label: DICTIONARIES["en_US-large"].label, source: { file: "fixture", sha256: "a".repeat(64), lines: 1 },
  count: 1, words: ["BANKS"],
});

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test("How to play opens the controls tour over a story hand, and closes again (STO-1419)", async () => {
  const map = CHAPTER_MAPS[0]!;
  const view = await render(<StoryTable dictionary={dictionary} map={map} node={map.nodes[0]!} onLeave={jest.fn()} />);
  const hidden = { includeHiddenElements: true };

  await fireEvent.press(view.getByTestId("hud-help-button"));
  expect(view.getByText("Community letters", hidden)).toBeTruthy();
  await fireEvent.press(view.getByTestId("coach-close", hidden));
  expect(view.queryByText("Community letters", hidden)).toBeNull();
});
