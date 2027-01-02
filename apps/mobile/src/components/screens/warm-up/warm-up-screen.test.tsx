import { fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";

import { testDictionary } from "@/test-support/dictionary-fixtures";

import { WarmUpScreen } from "./warm-up-screen";

jest.mock("react-native-safe-area-context", () =>
  jest.requireActual<{ default: unknown }>("react-native-safe-area-context/jest/mock").default,
);
jest.mock("expo-router", () => ({ router: { replace: jest.fn() } }));
jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual<Record<string, unknown>>("react-native-reanimated/mock"),
  useReducedMotion: () => false,
}));
const mockDictionary = testDictionary(["CAT", "POKER"]);
jest.mock("@/features/table/use-dictionary", () => ({
  useDictionary: () => mockDictionary,
}));

// The real deal is shuffled out of order and spelling it takes a drag, which Jest cannot drive:
// these tests deal the word in order, so taps alone spell it.
let mockShuffled = false;
jest.mock("@/features/warm-up/warm-up", () => {
  const actual = jest.requireActual<typeof import("@/features/warm-up/warm-up")>("@/features/warm-up/warm-up");
  return {
    ...actual,
    dealWarmUp: (word: string, rng: () => number) => {
      if (mockShuffled) return actual.dealWarmUp(word, rng);
      const tiles = [...word].map((letter, index) => ({ id: `warm-up-${index}`, letter, points: 1 }));
      return { privateTiles: tiles.slice(0, 2), community: tiles.slice(2) };
    },
  };
});

beforeEach(() => {
  mockShuffled = false;
  jest.mocked(router.replace).mockClear();
});


async function pick(word: string) {
  await fireEvent.changeText(screen.getByLabelText("Your word"), word);
  await fireEvent.press(screen.getByText("SPELL IT"));
}

describe("<WarmUpScreen />", () => {
  it("skips straight to the tutorial", async () => {
    await render(<WarmUpScreen />);
    await fireEvent.press(screen.getByText("SKIP"));
    expect(router.replace).toHaveBeenCalledWith("/tutorial?stage=hand");
  });

  it("refuses a word the dictionary does not hold", async () => {
    await render(<WarmUpScreen />);
    await pick("pokre");
    expect(screen.getByText("Not in our dictionary, try another")).toBeOnTheScreen();
  });

  it("spells the picked word from its tiles, then starts the tutorial", async () => {
    await render(<WarmUpScreen />);
    await pick("poker");
    expect(screen.getByText("Spell POKER.")).toBeOnTheScreen();
    expect(screen.getByText("Tap your tiles")).toBeOnTheScreen();
    expect(screen.getByTestId("coach-hand")).toBeOnTheScreen();
    expect(screen.queryByText("START THE TUTORIAL")).toBeNull();

    for (let index = 0; index < 5; index += 1) {
      await fireEvent.press(screen.getByTestId(`word-builder-tile-warm-up-${index}`));
    }

    expect(screen.getByText("That's POKER.")).toBeOnTheScreen();
    expect(screen.queryByTestId("coach-hand")).toBeNull();
    await fireEvent.press(screen.getByText("START THE TUTORIAL"));
    expect(router.replace).toHaveBeenCalledWith("/tutorial?stage=hand");
  });

  it("asks for a drag once every tile is in but out of order", async () => {
    mockShuffled = true;
    await render(<WarmUpScreen />);
    await pick("poker");
    for (let index = 0; index < 5; index += 1) {
      await fireEvent.press(screen.getByTestId(`word-builder-tile-warm-up-${index}`));
    }
    expect(screen.getByText("Put them in order")).toBeOnTheScreen();
    expect(screen.queryByText("START THE TUTORIAL")).toBeNull();
  });
});
