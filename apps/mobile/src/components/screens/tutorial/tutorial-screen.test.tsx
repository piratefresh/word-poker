import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { router } from "expo-router";

import type { Dictionary } from "@wordpoker/game-rules";

import { LESSON_TOUR } from "@/components/onboarding/tours";
import { duration } from "@/constants/theme";
import { TUTORIAL_DONE, writeItem } from "@/lib/storage/claim-store";
import { testDictionary } from "@/test-support/dictionary-fixtures";

import { TutorialScreen } from "./tutorial-screen";

// Keep the real loading art and skip the GL surface in Jest.
jest.unmock("@/components/screens/game/backdrop/table-scene");
jest.mock("@/components/screens/game/backdrop/use-scene-available", () => ({ useSceneAvailable: () => false }));

// The same stand-ins the offline table's suite uses: a safe area with no native views, a router
// Jest can parse, and the one reduced-motion hook the reanimated mock lacks.
jest.mock("@/lib/storage/claim-store", () => ({
  ...jest.requireActual<object>("@/lib/storage/claim-store"),
  writeItem: jest.fn(),
}));
jest.mock("@/components/screens/results/simple-win-preload", () => ({ preloadSimpleWin: jest.fn() }));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual<{ default: unknown }>("react-native-safe-area-context/jest/mock").default,
);
jest.mock("expo-router", () => ({
  router: { back: jest.fn(), canGoBack: jest.fn(() => false), replace: jest.fn() },
  useFocusEffect: () => undefined,
}));
jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual<Record<string, unknown>>("react-native-reanimated/mock"),
  useReducedMotion: () => false,
}));

let mockAwake = true;
jest.mock("@/motion", () => ({
  ...jest.requireActual<object>("@/motion"),
  useLoopsEnabled: () => mockAwake,
}));

let mockDictionary: Dictionary | null = testDictionary(["CLOTH", "OCTET"]);
jest.mock("@/features/table/use-dictionary", () => ({
  useDictionary: () => mockDictionary,
}));

const FELT_BOX = { nativeEvent: { layout: { width: 360, height: 320 } } };

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockAwake = true;
  mockDictionary = testDictionary(["CLOTH", "OCTET", "POKER", "IN", "JAZZ"]);
});

afterEach(() => {
  jest.useRealTimers();
});

async function tap(id: string) {
  await fireEvent.press(screen.getByTestId(id));
}

async function wait(ms: number) {
  await act(async () => { jest.advanceTimersByTime(ms); });
}

async function pick(word: string) {
  await fireEvent.changeText(screen.getByTestId("tutorial-word"), word);
  await tap("tutorial-deal");
}

async function playUntil(title: string) {
  for (let beat = 0; beat < 8 && !screen.queryByText(title); beat++) await wait(duration.cpuBeat);
  expect(screen.getByText(title)).toBeTruthy();
}

describe("<TutorialScreen />", () => {
  it("waits for the dictionary before setting the table", async () => {
    mockDictionary = null;
    const view = await render(<TutorialScreen />);
    expect(view.getByText("Setting the table…")).toBeOnTheScreen();
  });

  it("validates the word, offers a surprise, and lets the player change their mind", async () => {
    await render(<TutorialScreen />);
    await pick("a2");
    expect(screen.getByText("Use 3 to 7 letters.")).toBeTruthy();
    await pick("zzz");
    expect(screen.getByText("Not in our dictionary, try another")).toBeTruthy();
    await tap("tutorial-surprise");
    const surprise = screen.getByTestId("tutorial-word").props.value;
    expect(mockDictionary?.isWord(surprise)).toBe(true);
    await tap("tutorial-deal");
    expect(screen.getByText(`Spell ${surprise}`)).toBeTruthy();
    await tap("tutorial-back");
    await tap("tutorial-back");
    expect(router.replace).toHaveBeenCalledWith("/");
    expect(writeItem).not.toHaveBeenCalled();
  });

  it("waits to demonstrate the next tile, resets on an edit, and pauses off screen", async () => {
    const view = await render(<TutorialScreen />);
    await pick("poker");
    await wait(2999);
    expect(view.queryByTestId("tutorial-tile-highlight")).toBeNull();
    await wait(1);
    expect(view.getByTestId("tutorial-tile-highlight")).toBeTruthy();
    expect(view.queryByTestId("coach-hand")).toBeNull();
    await wait(3000);
    expect(view.getByTestId("coach-hand")).toBeTruthy();
    await wait(4000);
    expect(within(view.getByTestId("coach-card")).getByText(/Tap the [A-Z] in slot 1/)).toBeTruthy();
    await fireEvent.press(view.getAllByTestId(/^word-builder-tile-warm-up-/)[0]);
    expect(view.queryByTestId("coach-hand")).toBeNull();
    await wait(6000);
    expect(view.getByTestId("coach-hand")).toBeTruthy();
    mockAwake = false;
    await view.rerender(<TutorialScreen />);
    await wait(12000);
    expect(view.queryByTestId("coach-hand")).toBeNull();
    mockAwake = true;
    await view.rerender(<TutorialScreen />);
    expect(view.queryByTestId("tutorial-tile-highlight")).toBeNull();
    await wait(3000);
    expect(view.getByTestId("tutorial-tile-highlight")).toBeTruthy();
  });

  it("coaches tapping, ordering and undoing on the practice rack before starting the hand", async () => {
    await render(<TutorialScreen />);
    const felt = screen.getByTestId("regular-table-still", { includeHiddenElements: true });
    const card = () => within(screen.getByTestId("coach-card"));
    expect(card().getByText("Pick a word you love")).toBeTruthy();
    expect(card().getByTestId("coach-count")).toHaveTextContent("1/3");
    expect(screen.queryByTestId("coach-next")).toBeNull();
    await pick("poker");
    expect(felt).toBeOnTheScreen();
    expect(card().getByText("Spell POKER")).toBeTruthy();
    expect(card().getByTestId("coach-count")).toHaveTextContent("2/3");
    expect(card().getByTestId("coach-voice")).toBeTruthy();
    expect(screen.queryByTestId("coach-next")).toBeNull();
    const first = "word-builder-tile-warm-up-0";
    await tap(first);
    expect(screen.getByTestId("word-builder-word")).toHaveTextContent("P");
    await tap(first);
    expect(screen.queryByTestId("word-builder-word")?.props.children ?? "").toBe("");
    for (let index = 0; index < 5; index++) await tap(`word-builder-tile-warm-up-${index}`);
    expect(card().getByTestId("coach-count")).toHaveTextContent("3/3");
    expect(card().getByText(/Drag/)).toBeTruthy();
    await tap(first);
    expect(card().getByTestId("coach-count")).toHaveTextContent("2/3");
    await tap(first);
    for (let move = 0; move < 5 && screen.queryByTestId("tutorial-move"); move++) await tap("tutorial-move");
    expect(card().getByText("That’s POKER!")).toBeTruthy();
    await tap("warm-up-done");
    expect(felt).toBeOnTheScreen();
    expect(card().getByTestId("coach-count")).toHaveTextContent(`1/${LESSON_TOUR.length}`);
    await tap("coach-next");
    expect(screen.getByText(/We’ll use both to spell POKER/)).toBeTruthy();
    await tap("coach-close");
    expect(router.replace).toHaveBeenCalledWith("/");
    expect(writeItem).not.toHaveBeenCalled();
  });

  it("keeps the dealer muted when moving from spelling practice to the first hand", async () => {
    await render(<TutorialScreen />);
    await pick("poker");
    await tap("coach-voice");
    await tap("tutorial-skip-warm-up");
    expect(screen.getByText("Your seat")).toBeTruthy();
    expect(screen.getByLabelText("Turn on the coach's voice")).toBeTruthy();
    await tap("coach-voice");
  });

  it("offers the example hand when the favorite cannot come out of the bag", async () => {
    await render(<TutorialScreen />);
    await pick("jazz");
    await tap("tutorial-skip-warm-up");
    expect(screen.getByText(/Let’s play CLOTH instead/)).toBeTruthy();
    expect(writeItem).not.toHaveBeenCalled();
  });

  it("settles a personalized hand, marks completion at payout and replays from an empty rack", async () => {
    await render(<TutorialScreen />);
    await pick("poker");
    await tap("tutorial-skip-warm-up");
    await tap("coach-next");
    await tap("coach-next");
    await playUntil("Call the blind");
    await tap("action-check-call");
    await playUntil("The flop");
    await tap("coach-next");
    await tap("action-raise");
    await tap("wager-preset-maximum");
    await tap("action-wager");
    await playUntil("The turn");
    await tap("action-check-call");
    await playUntil("The river");
    await tap("action-check-call");
    await playUntil("Spell POKER");
    for (const letter of "POKER") await tap(`word-builder-tile-${letter}-1`);
    await tap("tutorial-move");
    expect(screen.getByText("Lock in your word")).toBeTruthy();
    await tap("action-check-call");
    expect(screen.getByText(/POKER scores 13 points/)).toBeTruthy();
    expect(writeItem).not.toHaveBeenCalled();
    await tap("coach-next");
    await playUntil("You won!");
    expect(screen.getByText(/180 practice chips/)).toBeTruthy();
    expect(screen.getByText("13 points")).toBeTruthy();
    expect(screen.getByText(/Jay played IN for 3/)).toBeTruthy();
    expect(writeItem).toHaveBeenCalledWith(TUTORIAL_DONE, "1");
    await tap("tutorial-replay");
    expect(screen.getByTestId("tutorial-word").props.value).toBe("");
    expect(screen.queryByTestId("tutorial-result")).toBeNull();
    await tap("tutorial-skip-warm-up");
    await tap("coach-next");
    expect(screen.getByText(/H and L/)).toBeTruthy();
    expect(writeItem).toHaveBeenCalledTimes(1);
  });

  it("deals the lesson on the shared felt, with the coach on its first step", async () => {
    const view = await render(<TutorialScreen />);
    expect(view.getByText("Pick a word you love")).toBeTruthy();
    expect(view.queryByTestId("action-check-call")).toBeNull();
    await fireEvent.press(view.getByTestId("tutorial-skip-warm-up"));
    await fireEvent(view.getByTestId("poker-table", { includeHiddenElements: true }), "layout", FELT_BOX);

    expect(view.getByTestId("action-check-call")).toBeTruthy();
    expect(view.getByTestId("word-builder-strip")).toBeTruthy();
    expect(view.getByText("Your seat")).toBeTruthy();
    expect(view.getByTestId("coach-count")).toHaveTextContent(`1/${LESSON_TOUR.length}`);
  });

  it("offers Skip on the lesson's first card, which leaves for home without finishing", async () => {
    const view = await render(<TutorialScreen startAtHand />);

    await fireEvent.press(view.getByText("Skip"));

    expect(router.replace).toHaveBeenCalledWith("/");
    expect(writeItem).not.toHaveBeenCalled();
  });

  it("swaps the lesson's card for the felt's How to play, and back", async () => {
    const view = await render(<TutorialScreen startAtHand />);

    await fireEvent.press(view.getByLabelText("How to play"));
    expect(view.getByText("HELPER")).toBeTruthy();
    expect(view.getByText("Community letters")).toBeTruthy();

    await fireEvent.press(view.getByTestId("coach-close"));
    await act(async () => {
      jest.advanceTimersByTime(0);
    });
    expect(view.getByText("Your seat")).toBeTruthy();
  });
});
