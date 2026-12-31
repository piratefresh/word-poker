import { fireEvent, render } from "@testing-library/react-native";
import { GAME_MESSAGES } from "@wordpoker/contracts";
import type { ComponentProps, ReactNode } from "react";

import type { BalanceView } from "@/components/hud";
import type { GameScreen } from "@/components/screens/game/game-screen";
import { snapshotFixture } from "@/components/screens/results/results-fixtures";
import type { ResultsScreen } from "@/components/screens/results/results-screen";
import type { OnlineGame } from "@/features/online/use-online-game";

import { OnlineFelt } from "./online-felt";

let mockGame: Partial<OnlineGame>;
let mockBalance: BalanceView;

// The felt, the rack and the results are their own suites'; this one is when the felt says a seat
// is out of chips, so the screen stands in as its rack or waiting row.
jest.mock("@/components/screens/game/game-screen", () => ({
  GameScreen: ({ rack, waiting, onHelp, tableScene }: ComponentProps<typeof GameScreen>) => {
    const { Pressable } = jest.requireActual<typeof import("react-native")>("react-native");
    if (tableScene?.renderResults) return tableScene.renderResults(tableScene.skin ?? "regular");
    return <>{waiting?.controls ?? rack}<Pressable onPress={onHelp} testID="hud-help-button" /></>;
  },
}));
jest.mock("@/components/word-builder", () => ({
  WordBuilder: ({ children }: { children: ReactNode }) => children,
  WordHand: () => null,
}));
jest.mock("@/components/powers", () => ({
  swapFlipOf: () => null,
  usePowerTargeting: () => ({ discarded: null, targeting: { stage: "idle" } }),
}));
jest.mock("@/components/screens/results/results-screen", () => ({
  ResultsScreen: ({ skin, onDeal, snapshot }: ComponentProps<typeof ResultsScreen>) => {
    const { Pressable, Text } = jest.requireActual<typeof import("react-native")>("react-native");
    return <Pressable onPress={onDeal} testID="results-deal"><Text>{skin} · {snapshot.hand}</Text></Pressable>;
  },
}));
jest.mock("@/components/screens/results/river-review", () => ({ reviewOf: () => undefined }));
jest.mock("@/components/screens/results/simple-win-result-overlay", () => ({ SimpleWinResultOverlay: () => null }));
jest.mock("@/components/screens/results/use-simple-win-celebration", () => ({
  useSimpleWinCelebration: () => ({ active: false, complete: jest.fn() }),
}));
jest.mock("@/components/screens/results/use-xp-result-overlay", () => ({
  useXpResultOverlay: () => ({ hero: null, holding: false }),
}));
jest.mock("@/components/screens/results/xp-result-overlay", () => ({ XpResultOverlay: () => null }));
jest.mock("./invite-sheet", () => ({ InviteSheet: () => null }));
jest.mock("./save-progress-sheet", () => ({ SaveProgressSheet: () => null }));
jest.mock("./seat-friend-sheet", () => ({ SeatFriendSheet: () => null }));
jest.mock("@/features/online/use-online-game", () => ({ useOnlineGame: () => mockGame }));
jest.mock("@/features/online/use-room-connection", () => ({ useRoomConnection: () => "connected" }));
jest.mock("@/lib/wallet/use-balance-view", () => ({ useBalanceView: () => mockBalance }));
jest.mock("@/lib/quests/quests-provider", () => ({ useQuests: () => ({ applyVipAward: jest.fn() }) }));
jest.mock("@/lib/analytics/posthog", () => ({ posthog: null }));
jest.mock("@/auth/client/auth-client", () => ({
  authClient: { useSession: () => ({ data: null, isPending: false }) },
}));
jest.mock("expo-router", () => ({ router: { push: jest.fn() }, useFocusEffect: jest.fn() }));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual<{ default: unknown }>("react-native-safe-area-context/jest/mock").default,
);

const BUY_IN = 500;
const SEATED = { ready: 1, seated: 2, heroReady: true };

function online(over: Partial<OnlineGame>): Partial<OnlineGame> {
  return {
    game: { handId: "hand-1", phase: "river", community: [], privateTiles: [] } as never,
    results: null, waiting: null, nextHandAt: null, sitOutNext: false, sittingOut: false,
    outOfChips: false, buyIn: BUY_IN, powers: null, setSitOut: jest.fn(), setReady: jest.fn(), ...over,
  };
}

const felt = () => render(<OnlineFelt dictionary={{} as never} onLeave={jest.fn()} room={{} as never} />);

test("online Results uses the active table and acknowledges the hand through the room", async () => {
  mockBalance = { state: "ready", amount: 100 };
  mockGame = online({ results: snapshotFixture({ seed: null }) });
  const send = jest.fn();
  const view = await render(<OnlineFelt dictionary={{} as never} onLeave={jest.fn()} room={{ send } as never} />);
  expect(view.getByText("regular · 18")).toBeOnTheScreen();
  expect(send).not.toHaveBeenCalled();
  await fireEvent.press(view.getByTestId("results-deal"));
  expect(send).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledWith(GAME_MESSAGES.resultsSeen);
});

test.each([
  ["in a hand", {}],
  ["in the waiting room", { waiting: SEATED }],
])("How to play opens the controls tour %s, and closes again (STO-1419)", async (_where, over) => {
  mockBalance = { state: "ready", amount: 100 };
  mockGame = online(over);
  const view = await felt();
  const hidden = { includeHiddenElements: true };
  expect(view.queryByText("Community letters", hidden)).toBeNull();

  await fireEvent.press(view.getByTestId("hud-help-button"));
  expect(view.getByText("Community letters", hidden)).toBeTruthy();
  await fireEvent.press(view.getByTestId("coach-close", hidden));
  expect(view.queryByText("Community letters", hidden)).toBeNull();
});

describe("OnlineFelt — out of chips (STO-1329)", () => {
  const store = process.env.EXPO_PUBLIC_COIN_STORE;
  // The countdown to the next deal ticks on its own; these tests never let it.
  beforeEach(() => {
    jest.useFakeTimers();
    process.env.EXPO_PUBLIC_COIN_STORE = "1";
    mockBalance = { state: "ready", amount: 100 };
  });
  afterAll(() => {
    jest.useRealTimers();
    if (store === undefined) delete process.env.EXPO_PUBLIC_COIN_STORE;
    else process.env.EXPO_PUBLIC_COIN_STORE = store;
  });

  test("says nothing while the seat is live in a hand, all-in or not", async () => {
    mockGame = online({});
    expect((await felt()).queryByTestId("out-of-chips")).toBeNull();
  });

  test.each([
    ["the results are put away", { waiting: SEATED, nextHandAt: 1 }],
    ["the table waits for players", { waiting: SEATED }],
    ["a hand runs without the seat", { sittingOut: true }],
  ])("offers coins to a short Wallet once %s", async (_when, over) => {
    mockGame = online({ outOfChips: true, ...over });
    expect((await felt()).getByTestId("action-get-coins")).toBeTruthy();
  });

  test.each<[string, BalanceView]>([
    ["covers the buy-in exactly", { state: "ready", amount: BUY_IN }],
    ["is still loading", { state: "loading" }],
    ["could not be read", { state: "unavailable" }],
  ])("offers no coins when the Wallet %s", async (_when, balance) => {
    mockBalance = balance;
    mockGame = online({ outOfChips: true, waiting: SEATED });
    const view = await felt();
    expect(view.queryByTestId("action-get-coins")).toBeNull();
    expect(view.queryByText(/OUT OF CHIPS/)).toBeNull();
  });
});
