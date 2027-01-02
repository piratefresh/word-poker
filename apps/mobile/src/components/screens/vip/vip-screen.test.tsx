/** The VIP Club without its artwork: tabs, both lists side by side, and what survives a turn of the phone. */

import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { VipScreen } from "./vip-screen";

const mockBack = jest.fn();
jest.mock("expo-router", () => ({ router: { back: () => mockBack(), canGoBack: () => true, replace: jest.fn() } }));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock("expo-image", () => ({ Image: () => null }));

let mockWindow = { width: 390, height: 844, scale: 1, fontScale: 1 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({ __esModule: true, default: () => mockWindow }));

const mockRefresh = jest.fn();
let mockVip: { points: number; tier: number; playToday: number } | null;
jest.mock("@/lib/quests/quests-provider", () => ({ useQuests: () => ({ refresh: mockRefresh, vip: mockVip }) }));

let mockCurtain: { open: boolean; onClosed?: () => void };
jest.mock("./curtain", () => ({
  Curtain: (props: { open: boolean; onClosed?: () => void }) => {
    mockCurtain = props;
    return null;
  },
}));

const size = (width: number, height: number) => {
  mockWindow = { ...mockWindow, width, height };
};

beforeEach(() => {
  mockBack.mockReset();
  mockRefresh.mockReset();
  mockVip = { points: 18_450, tier: 2, playToday: 340 };
  size(390, 844);
});

test("opens on the player's own tier, and a tab swaps the list", async () => {
  await render(<VipScreen />);
  expect(mockRefresh).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("header", { name: "VIP Club" })).toBeTruthy();
  expect(screen.getByText("YOUR TIER")).toBeTruthy();
  expect(screen.getByTestId("vip-tab-tiers")).toBeSelected();
  expect(screen.queryByTestId("vip-panel-earn")).toBeNull();

  await fireEvent.press(screen.getByTestId("vip-tab-earn"));
  expect(screen.getByTestId("vip-tab-earn")).toBeSelected();
  expect(screen.queryByTestId("vip-panel-tiers")).toBeNull();
  // Wordsmith earns ×1.1: a 6-letter word is 10 points, paid as 11.
  expect(screen.getByTestId("vip-pays-play")).toHaveTextContent("260");
  expect(screen.getByTestId("vip-pays-word")).toHaveTextContent("+11");
});

test("a locked chip says what it takes to reach it", async () => {
  await render(<VipScreen />);
  await fireEvent.press(screen.getByTestId("vip-tier-6"));
  expect(screen.getByText("LOCKED")).toBeTruthy();
  expect(screen.getByText("581,550 points to go")).toBeTruthy();
  expect(screen.getByTestId("vip-tier-6")).toBeSelected();
});

test("the chosen chip and sample hand survive turning the phone", async () => {
  await render(<VipScreen />);
  await fireEvent.press(screen.getByTestId("vip-tier-6"));
  await fireEvent.press(screen.getByTestId("vip-tab-earn"));
  await fireEvent.press(screen.getByTestId("vip-letters-8"));
  await fireEvent.press(screen.getByTestId("vip-every-tile"));
  const pays = "+61"; // (40 + 15) × 1.1, rounded.
  expect(screen.getByTestId("vip-pays-word")).toHaveTextContent(pays);

  size(844, 390);
  await screen.rerender(<VipScreen />);
  expect(screen.queryByTestId("vip-tab-tiers")).toBeNull();
  expect(screen.getByText("LOCKED")).toBeTruthy();
  expect(screen.getByTestId("vip-pays-word")).toHaveTextContent(pays);
});

test("an all-in win adds nothing once the hand is at its bet limit", async () => {
  await render(<VipScreen />);
  await fireEvent.press(screen.getByTestId("vip-tab-earn"));
  await fireEvent.press(screen.getByTestId("vip-coins-500"));
  expect(screen.getByText("All-in win (limit reached)")).toBeTruthy();
});

test("Back shuts the curtain before it leaves", async () => {
  await render(<VipScreen />);
  await fireEvent.press(screen.getByTestId("vip-back"));
  expect(mockCurtain.open).toBe(false);
  expect(mockBack).not.toHaveBeenCalled();
  await act(async () => mockCurtain.onClosed?.());
  expect(mockBack).toHaveBeenCalledTimes(1);
});
