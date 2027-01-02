/**
 * The quests screen's states: signed out, guest, unverified, loading, and the streak and the quest
 * TVs once the provider has something to show. `useQuests()` is the seam; its own suite judges
 * the fetching.
 */

import { QUEST_CATALOG } from "@wordpoker/game-rules";
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";

import { authClient } from "@/auth/client/auth-client";

import { QuestCabinet } from "./components/quest-cabinet";
import { QuestWall } from "./components/quest-wall";
import { questsLayout } from "./quests-layout";
import { QuestsScreen } from "./quests-screen";
import { dealQuests } from "./quest-tvs";
import { questsWall } from "./quests-wall";

jest.mock("expo-router", () => ({
  router: { back: jest.fn(), canGoBack: jest.fn(() => true), push: jest.fn(), replace: jest.fn() },
}));
jest.mock("@/motion", () => ({ useLoopsEnabled: () => true }));
let mockStill = false;
jest.mock("@/components/hud/use-reduce-motion", () => ({ useReduceMotion: () => mockStill }));
jest.mock("@/auth/client/auth-client", () => ({
  authClient: { useSession: jest.fn(), sendVerificationEmail: jest.fn() },
}));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

const mockRefresh = jest.fn();
let mockQuestsValue: { coins: number | null; state: unknown; readFailed?: boolean; lastCompletions?: readonly string[] } = { coins: null, state: null };
jest.mock("@/lib/quests/quests-provider", () => ({
  useQuests: () => ({ lastCompletions: [], ...mockQuestsValue, refresh: mockRefresh }),
}));

const { router } = jest.requireMock("expo-router");
const useSession = jest.mocked(authClient.useSession) as unknown as jest.Mock;

const VERIFIED = { data: { user: { id: "user_1", email: "ada@example.com", emailVerified: true } } };
const quests = (current: number, rows: { id: string; progress: number; done: boolean }[] = []) => ({
  coins: 5250,
  state: { streak: { current, creditedToday: null }, quests: rows },
});
/** The quests' ids, in reading order. */
const dealt = () => screen.getAllByTestId(/^quest-row-/).map((card) => card.props.testID.replace("quest-row-", ""));
const claimed = () => screen.getAllByTestId(/^quest-streak-pip-/).filter((day) => /claimed/.test(day.props.accessibilityLabel)).length;

beforeEach(() => {
  jest.clearAllMocks();
  mockStill = false;
  router.canGoBack.mockReturnValue(true);
  useSession.mockReturnValue(VERIFIED);
  mockQuestsValue = { coins: null, state: null };
});

function expectNoClaims() {
  expect(screen.getByText("Daily streak")).toBeTruthy();
  expect(claimed()).toBe(0);
  expect(screen.queryByText(/Tomorrow|Play today/)).toBeNull();
  expect(screen.queryByTestId("quest-table")).toBeNull();
}

test.each([
  ["a signed-out player", null],
  ["a guest", { user: { id: "guest_1", email: "guest@temp.invalid", isAnonymous: true, emailVerified: false } }],
])("asks %s to sign in, through the app's own screen", async (_name, data) => {
  useSession.mockReturnValue({ data });

  await render(<QuestsScreen />);
  expect(within(screen.getByTestId("quests-signed-out")).getByText("Sign in to earn coins")).toBeTruthy();
  expect(mockRefresh).not.toHaveBeenCalled();
  expect(screen.queryByTestId("quest-wallet")).toBeNull();
  expectNoClaims();

  await fireEvent.press(screen.getByTestId("quests-signed-out-action"));
  expect(router.push).toHaveBeenCalledWith("/sign-in");
});

test("asks an unverified player to verify, and sends the email again", async () => {
  useSession.mockReturnValue({ data: { user: { id: "user_1", email: "ada@example.com", emailVerified: false } } });
  jest.mocked(authClient.sendVerificationEmail).mockResolvedValue({ data: { status: true }, error: null } as never);

  await render(<QuestsScreen />);
  expect(within(screen.getByTestId("quests-unverified")).getByText("Verify your email to earn coins")).toBeTruthy();
  expect(mockRefresh).not.toHaveBeenCalled();
  expect(screen.queryByTestId("quest-wallet")).toBeNull();
  expectNoClaims();

  await fireEvent.press(screen.getByTestId("quests-unverified-action"));
  expect(authClient.sendVerificationEmail).toHaveBeenCalledWith(expect.objectContaining({ email: "ada@example.com" }));
  expect(screen.getByText("Check your inbox for the link.")).toBeTruthy();
});

test("pulls a fresh read on mount", async () => {
  await render(<QuestsScreen />);
  expect(mockRefresh).toHaveBeenCalledTimes(1);
  expect(mockRefresh).toHaveBeenCalledWith("mount");
});

test("a failed first read is retryable without waiting for the slow timer", async () => {
  mockQuestsValue = { coins: 5250, state: null, readFailed: true };
  await render(<QuestsScreen />);
  expect(screen.getByText("Couldn’t load your quests")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("quests-loading-action"));
  expect(mockRefresh).toHaveBeenLastCalledWith();
});

test("a failed refresh leaves the existing quests readable with a retry", async () => {
  mockQuestsValue = { ...quests(4), readFailed: true };
  await render(<QuestsScreen />);
  expect(screen.getByText("4-day streak")).toBeTruthy();
  expect(dealt()).toHaveLength(QUEST_CATALOG.length);
  await fireEvent.press(screen.getByRole("button", { name: "Refresh failed. Try again" }));
  expect(mockRefresh).toHaveBeenLastCalledWith();
});

test("claims nothing while loading, and offers another go when the read is slow", async () => {
  jest.useFakeTimers();
  try {
    await render(<QuestsScreen />);
    expect(screen.getByText("Checking your quests…")).toBeTruthy();
    expect(screen.getByLabelText("Coins loading")).toBeTruthy();
    expectNoClaims();

    await act(async () => jest.advanceTimersByTime(8000));
    await fireEvent.press(screen.getByTestId("quests-loading-action"));
    expect(mockRefresh).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Checking your quests…")).toBeTruthy();
  } finally {
    jest.useRealTimers();
  }
});

test("one wall of TVs: in-progress quests, then untouched, then paid, each in catalog order", async () => {
  mockQuestsValue = quests(3, [
    { id: "wins-10", progress: 6, done: false },
    { id: "win-word-4", progress: 1, done: true },
    { id: "hands-25", progress: 17, done: false },
    { id: "win-word-2", progress: 1, done: true },
  ]);

  await render(<QuestsScreen />);
  expect(screen.getByTestId("quest-wallet")).toHaveAccessibleName("5,250 coins");

  const order = dealt();
  const moved = ["hands-25", "wins-10", "win-word-2", "win-word-4"];
  const untouched = QUEST_CATALOG.map((quest) => quest.id).filter((id) => !moved.includes(id));
  expect(order).toEqual(["hands-25", "wins-10", ...untouched, "win-word-2", "win-word-4"]);

  const list = within(screen.getByTestId("quest-table"));
  expect(list.getAllByRole("listitem").map((row) => row.props.testID)).toEqual(order.map((id) => `quest-row-${id}`));
  const counting = list.getByRole("listitem", { name: "Night out. Play 25 hands. 17 of 25, pays 100 coins" });
  // The visible text is grouped under one spoken label, including the units.
  const visual = { includeHiddenElements: true };
  expect(within(counting).getByText("Night out", visual)).toBeTruthy();
  expect(within(counting).getByText("Play 25 hands.", visual)).toBeTruthy();
  expect(within(counting).getByText("17/25", visual)).toBeTruthy();
  expect(within(counting).getByText("+100", visual)).toBeTruthy();
  expect(within(screen.getByTestId("quest-row-win-word-3")).getByText("Once", visual)).toBeTruthy();

  const paid = within(screen.getByTestId("quest-row-win-word-2"));
  expect(paid.getByText("Short and sweet", visual)).toBeTruthy();
  expect(paid.getByText("Paid +100", visual)).toBeTruthy();
  expect(paid.queryByText("Win a showdown with a 2-letter word.", visual)).toBeNull();
});

test("a new player has every quest untouched; an all-paid one keeps every TV", async () => {
  mockQuestsValue = quests(0);
  const view = await render(<QuestsScreen />);
  expect(dealt()).toEqual(QUEST_CATALOG.map((quest) => quest.id));
  expect(screen.queryByText(/^Paid/, { includeHiddenElements: true })).toBeNull();

  mockQuestsValue = quests(7, QUEST_CATALOG.map(({ id, goal }) => ({ id, progress: goal, done: true })));
  await view.rerender(<QuestsScreen />);
  expect(screen.getAllByText(/^Paid/, { includeHiddenElements: true })).toHaveLength(QUEST_CATALOG.length);
});

test("a paid TV waits for its row to enter the cabinet, then switches off once for that award", async () => {
  const paid = { ...quests(2, [{ id: "pot-500", progress: 1, done: true }]), lastCompletions: ["pot-500"] };
  mockQuestsValue = paid;
  mockStill = true;
  const still = await render(<QuestsScreen />);
  expect(screen.queryByTestId("quest-switch-off-pot-500", { includeHiddenElements: true })).toBeNull();
  await still.unmount();

  mockStill = false;
  jest.useFakeTimers();
  try {
    const view = await render(<QuestsScreen />);
    // A screen reader hears the paid quest from the start.
    expect(screen.getByLabelText("Pot snatcher, done, 200 coins paid")).toBeTruthy();
    const table = screen.getByTestId("quest-table");
    await fireEvent(table, "layout", { nativeEvent: { layout: { height: 600 } } });
    await fireEvent(screen.getByTestId("quest-row-pot-500"), "layout", { nativeEvent: { layout: { y: 1000, height: 160 } } });
    await act(async () => jest.advanceTimersByTime(2000));
    expect(screen.getByTestId("quest-switch-off-pot-500", { includeHiddenElements: true })).toBeTruthy();
    await fireEvent.scroll(table, { nativeEvent: { contentOffset: { y: 600 } } });
    await act(async () => jest.advanceTimersByTime(2000));
    expect(screen.queryByTestId("quest-switch-off-pot-500", { includeHiddenElements: true })).toBeNull();

    await view.unmount();
    const again = await render(<QuestsScreen />);
    expect(screen.queryByTestId("quest-switch-off-pot-500", { includeHiddenElements: true })).toBeNull();
    await again.unmount();

    useSession.mockReturnValue({ data: { user: { ...VERIFIED.data.user, id: "user_2" } } });
    mockQuestsValue = { ...paid, lastCompletions: ["pot-500"] };
    await render(<QuestsScreen />);
    expect(screen.getByTestId("quest-switch-off-pot-500", { includeHiddenElements: true })).toBeTruthy();
  } finally {
    jest.useRealTimers();
  }
});

test("a TV already seen as paid never lights up again", async () => {
  const paid = quests(2, [{ id: "tile-draw", progress: 1, done: true }]);
  mockQuestsValue = paid;
  const view = await render(<QuestsScreen />);
  mockQuestsValue = { ...paid, lastCompletions: ["tile-draw"] };
  await view.rerender(<QuestsScreen />);
  expect(screen.queryByTestId("quest-switch-off-tile-draw", { includeHiddenElements: true })).toBeNull();
});

test("an empty catalog says so", async () => {
  const layout = questsLayout({ window: { width: 390, height: 844, fontScale: 1 }, insets: { top: 0, right: 0, bottom: 0, left: 0 }, walletWidth: 0 });
  await render(<QuestCabinet layout={layout.tvs} quests={[]} />);
  expect(screen.getByText("No quests available")).toBeTruthy();
});

test("a large window's wall shows every quest, in the same order as the cabinet", async () => {
  const wall = questsWall({ width: 1440, height: 900 });
  if (!wall) throw new Error("Expected the wall at 1440 × 900");
  const all = dealQuests(QUEST_CATALOG, [{ id: "win-streak-3", progress: 2, done: false }, { id: "win-word-2", progress: 1, done: true }]);
  await render(<QuestWall quests={all} wall={wall} />);
  expect(dealt()).toEqual(all.map((quest) => quest.id));
  expect(dealt()[0]).toBe("win-streak-3");
  expect(dealt().at(-1)).toBe("win-word-2");
});

test.each([
  [0, "Start a streak", "Play today +50", 0],
  [1, "1-day streak", "Tomorrow +75", 1],
  [7, "7-day streak", "Tomorrow +50", 7],
  [8, "8-day streak", "Tomorrow +75", 1],
  [1024, "1,024-day streak", "Tomorrow +100", 2],
])("a streak of %i reads “%s”, “%s” with %i days filled", async (current, title, next, days) => {
  mockQuestsValue = quests(current);
  await render(<QuestsScreen />);
  const streak = within(screen.getByTestId("quest-streak"));
  expect(streak.getByText(title)).toBeTruthy();
  expect(streak.getByText(next)).toBeTruthy();
  expect(claimed()).toBe(days);
});

test("Back falls back to Home when there is nothing behind the screen", async () => {
  await render(<QuestsScreen />);
  await fireEvent.press(screen.getByTestId("quests-back"));
  expect(router.back).toHaveBeenCalledTimes(1);

  router.canGoBack.mockReturnValue(false);
  await fireEvent.press(screen.getByTestId("quests-back"));
  expect(router.replace).toHaveBeenCalledWith("/");
});
