/**
 * The 1a store's states and flows (STO-1045). RevenueCat and the wallet client are the coin packs'
 * seams; `useQuests` and `useTileSets` are mocked, since their providers have their own suites.
 */

import { AD_REWARD_COINS, type QuestStateResponse, type TileSetId } from "@wordpoker/contracts";
import { act, fireEvent, render, waitFor, within, type RenderResult } from "@testing-library/react-native";
import { router } from "expo-router";
import { Dimensions, Platform, ScrollView, StyleSheet } from "react-native";

import { authClient } from "@/auth/client/auth-client";
import { rewardedAdsAvailable, showRewardedAd } from "@/lib/ads/rewarded-ad";
import { useQuests, type QuestsValue } from "@/lib/quests/quests-provider";
import { useTileSets, type TileSetsValue } from "@/lib/tile-sets/tile-sets-provider";
import type { CoinPackage } from "@/lib/wallet/coin-offering";
import { fetchCoinOffering, purchaseCoinPack, revenuecatAvailable } from "@/lib/wallet/revenuecat";
import { useRevenueCatReady } from "@/lib/wallet/use-revenuecat";
import { fetchAdRewardsLeft, fetchCoinCatalog, fetchWallet, WalletAuthError } from "@/lib/wallet/wallet-client";

import { StoreScreen } from "./store-screen";
import * as stage from "./store-stage";
import type { ClubView } from "./store-stage";

jest.mock("expo-router", () => ({ router: { navigate: jest.fn() }, useFocusEffect: jest.fn() }));
let mockReduced = false;
jest.mock("@/components/hud/use-reduce-motion", () => ({ useReduceMotion: () => mockReduced }));
jest.mock("@/motion", () => ({ useLoopsEnabled: () => true }));
jest.mock("@/lib/ads/rewarded-ad", () => ({
  rewardedAdsAvailable: jest.fn(),
  loadRewardedAd: async () => ({}),
  showRewardedAd: jest.fn(),
}));
jest.mock("@/auth/client/auth-client", () => ({
  authClient: { useSession: jest.fn(), sendVerificationEmail: jest.fn() },
}));
jest.mock("@/components/screens/home/home-header", () => ({ HomeHeader: () => null }));
jest.mock("@/lib/quests/quests-provider", () => ({ useQuests: jest.fn() }));
jest.mock("@/lib/tile-sets/tile-sets-provider", () => ({ useTileSets: jest.fn() }));
jest.mock("@/lib/wallet/revenuecat", () => ({
  revenuecatAvailable: jest.fn(),
  fetchCoinOffering: jest.fn(),
  purchaseCoinPack: jest.fn(),
}));
jest.mock("@/lib/wallet/use-revenuecat", () => ({ useRevenueCatReady: jest.fn() }));
jest.mock("@/lib/wallet/wallet-client", () => {
  class WalletAuthError extends Error {}
  return { WalletAuthError, fetchWallet: jest.fn(), fetchCoinCatalog: jest.fn(), fetchAdRewardsLeft: jest.fn() };
});
// A plain function, so `resetAllMocks` keeps the insets.
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

const useSession = authClient.useSession as unknown as jest.Mock;
const available = jest.mocked(revenuecatAvailable);
const offering = jest.mocked(fetchCoinOffering);
const purchase = jest.mocked(purchaseCoinPack);
const ready = jest.mocked(useRevenueCatReady);
const wallet = jest.mocked(fetchWallet);
const catalog = jest.mocked(fetchCoinCatalog);

const pkg = (productId: string, price: number): CoinPackage => ({
  productId,
  price,
  priceString: `$${price}`,
  handle: { productId },
});

let quests: QuestsValue;
let tileSets: TileSetsValue;

function questsWith(overrides: Partial<QuestsValue> = {}): QuestsValue {
  return {
    coins: 5000,
    state: null,
    lastCompletions: [],
    streakBanner: null,
    dismissStreakBanner: jest.fn(),
    levelUp: null,
    dismissLevelUp: jest.fn(),
    claimOutcomes: {},
    reportHand: jest.fn(() => null),
    refresh: jest.fn(),
    refreshCoins: jest.fn(async () => 5000),
    vip: null,
    tierUp: null,
    dismissTierUp: jest.fn(),
    applyVipAward: jest.fn(),
    ...overrides,
  };
}

function tileSetsWith(owned: TileSetId[] = ["ivory", "jade"], equipped: TileSetId = "ivory"): TileSetsValue {
  const state = { owned, equipped };
  return {
    state,
    equipped,
    buy: jest.fn(async () => ({ ok: true as const, state })),
    equip: jest.fn(async () => ({ ok: true as const, state })),
  };
}

const streakState = (current: number) => ({ streak: { current } }) as unknown as QuestStateResponse;

function signedIn(emailVerified = true) {
  useSession.mockReturnValue({ data: { user: { id: "user_1", email: "ada@example.com", emailVerified } } });
}

/** `@expo/ui` buttons take their press as `onButtonPress`; React Native ones as `onPress`. */
function press(view: RenderResult, testID: string) {
  const node = view.getByTestId(testID);
  return act(async () => {
    (node.props.onButtonPress ?? node.props.onPress ?? node.props.onClick)?.();
  });
}

beforeEach(() => {
  jest.resetAllMocks();
  mockReduced = false;
  jest.spyOn(console, "warn").mockImplementation(() => {});
  signedIn();
  quests = questsWith();
  tileSets = tileSetsWith();
  jest.mocked(useQuests).mockImplementation(() => quests);
  jest.mocked(useTileSets).mockImplementation(() => tileSets);
  available.mockReturnValue(true);
  ready.mockReturnValue(true);
  wallet.mockResolvedValue({ coins: 5000, welcomed: true });
  catalog.mockResolvedValue({
    packs: [
      { productId: "coins_small", coins: 2000 },
      { productId: "coins_large", coins: 30000 },
    ],
  });
  offering.mockResolvedValue({
    packages: [pkg("coins_small", 0.99), pkg("coins_large", 9.99), pkg("coins_mystery", 1.99)],
    display: {},
  });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test("the tabs scroll with a short shelf and pin again on resize without losing the selected panel", async () => {
  const original = Dimensions.get("window");
  const short = { ...original, width: 619, height: 261, fontScale: 1 };
  Dimensions.set({ window: short, screen: short });
  try {
    const view = await render(<StoreScreen />);
    const shelf = () => within(view.getByTestId("store-shelf"));
    await fireEvent.press(shelf().getByTestId("store-tab-tiles"));
    expect(shelf().getByTestId("store-tile-buy-neon-alley")).toBeOnTheScreen();

    const tall = { ...short, width: 844, height: 390 };
    await act(() => Dimensions.set({ window: tall, screen: tall }));
    expect(shelf().queryByTestId("store-tab-tiles")).toBeNull();
    expect(view.getByTestId("store-tab-tiles").props.accessibilityState.selected).toBe(true);
    expect(shelf().getByTestId("store-tile-buy-neon-alley")).toBeOnTheScreen();
  } finally {
    await act(() => Dimensions.set({ window: original, screen: original }));
  }
});

describe("mobile Store arrival", () => {
  const original = Dimensions.get("window");
  beforeEach(() => {
    jest.replaceProperty(stage, "storeStage", stage.createStoreStage());
    jest.spyOn(performance, "now").mockReturnValue(50);
  });
  afterEach(async () => {
    await act(() => Dimensions.set({ window: original, screen: original }));
  });

  test.each([[390, 844], [844, 390], [1024, 768]])("the shop appears only after the cabinet settles at %i × %i", async (width, height) => {
    const window = { ...original, width, height, fontScale: 1 };
    Dimensions.set({ window, screen: window });
    const frames: (ClubView | null)[] = [];
    const disconnect = stage.storeStage.connect((frame) => frames.push(frame));
    try {
      const view = await render(<StoreScreen />);
      const flight = frames.at(-1);
      expect(flight?.startedAt).toBe(50);
      expect(flight?.cabinet.wide).toBe(width === 1024);
      expect(view.getByTestId("store-arrival")).toBeOnTheScreen();
      for (const id of ["store-shop", "store-tab-coins", "store-tab-tiles", "store-daily-bonus", "store-shelf", "store-pack-coins_small"]) {
        expect(view.queryByTestId(id, { includeHiddenElements: true })).toBeNull();
      }
      expect(offering).toHaveBeenCalledTimes(1);
      await act(() => flight?.drawn());
      expect(view.queryByTestId("store-arrival")).toBeNull();
      expect(view.getByTestId("store-tab-coins").props.accessibilityState.selected).toBe(true);
      expect(view.getByTestId("store-daily-bonus")).toBeOnTheScreen();
      await fireEvent.press(view.getByTestId("store-tab-tiles"));
      await fireEvent.press(view.getByTestId("store-tile-buy-rosewood"));
      const sheet = view.getByTestId("store-sheet");
      await act(disconnect);
      expect(view.getByTestId("store-sheet")).toBe(sheet);
      expect(tileSets.buy).not.toHaveBeenCalled();
      await fireEvent.press(view.getByTestId("store-sheet-cancel"));
      await view.unmount();
      expect(frames).toEqual([flight]);
    } finally {
      await act(disconnect);
    }
  });

  test("a press held through touchdown cannot land on a newly revealed action", async () => {
    const window = { ...original, width: 390, height: 844, fontScale: 1 };
    Dimensions.set({ window, screen: window });
    const frames: (ClubView | null)[] = [];
    jest.mocked(rewardedAdsAvailable).mockReturnValue(true);
    jest.mocked(fetchAdRewardsLeft).mockResolvedValue(1);
    jest.mocked(showRewardedAd).mockResolvedValue("rewarded");
    const disconnect = stage.storeStage.connect((frame) => frames.push(frame));
    try {
      const view = await render(<StoreScreen />);
      const skip = view.getByTestId("store-arrival");
      await fireEvent(skip, "touchStart");
      await act(() => frames.at(-1)?.drawn());
      expect(view.queryByTestId("store-shop")).toBeNull();
      expect(view.queryByTestId("store-watch-ad-button", { includeHiddenElements: true })).toBeNull();
      await fireEvent(skip, "touchEnd");
      expect(view.getByTestId("store-tab-coins").props.accessibilityState.selected).toBe(true);
      expect(view.queryByTestId("store-sheet")).toBeNull();
      expect(purchase).not.toHaveBeenCalled();
      expect(tileSets.buy).not.toHaveBeenCalled();
      expect(showRewardedAd).not.toHaveBeenCalled();

      await fireEvent.press(view.getByTestId("store-watch-ad-button"));
      expect(showRewardedAd).toHaveBeenCalledTimes(1);
      expect(quests.refreshCoins).toHaveBeenCalledTimes(1);
      expect(view.getByTestId("store-toast")).toHaveTextContent(`+${AD_REWARD_COINS} COINS`);
      expect(view.getByTestId("store-watch-ad-caption")).toHaveTextContent("Come back tomorrow");
      expect(view.getByTestId("store-watch-ad-button")).toBeDisabled();
    } finally {
      await act(disconnect);
    }
  });

  test("a stalled native renderer releases the shelf and never replays the entrance", async () => {
    jest.useFakeTimers({ doNotFake: ["performance"] });
    const window = { ...original, width: 390, height: 844, fontScale: 1 };
    Dimensions.set({ window, screen: window });
    const frames: (ClubView | null)[] = [];
    const disconnect = stage.storeStage.connect((frame) => frames.push(frame));
    try {
      const view = await render(<StoreScreen />);
      const flight = frames.at(-1);
      expect(view.getByTestId("store-arrival")).toBeOnTheScreen();
      expect(view.queryByTestId("store-shelf")).toBeNull();
      await act(() => jest.advanceTimersByTime(2401));
      expect(view.queryByTestId("store-arrival")).toBeNull();
      expect(view.getByTestId("store-shelf")).toBeOnTheScreen();
      expect(frames.at(-1)?.startedAt).toBeUndefined();
      await act(() => flight?.drawn());
      expect(view.getByTestId("store-room", { includeHiddenElements: true })).not.toHaveStyle({ opacity: 0 });
      expect(purchase).not.toHaveBeenCalled();
    } finally {
      await act(disconnect);
    }
  });

  test("reducing motion while a mobile checkout is pending keeps the same preview and result", async () => {
    const window = { ...original, width: 390, height: 844, fontScale: 1 };
    Dimensions.set({ window, screen: window });
    const pending = Promise.withResolvers<Awaited<ReturnType<typeof tileSets.buy>>>();
    jest.mocked(tileSets.buy).mockReturnValue(pending.promise);
    const view = await render(<StoreScreen />);
    await fireEvent.press(view.getByTestId("store-tab-tiles"));
    await fireEvent.press(view.getByTestId("store-tile-buy-rosewood"));
    await fireEvent.press(view.getByTestId("store-sheet-confirm"));
    const sheet = view.getByTestId("store-sheet");
    const frames: (ClubView | null)[] = [];
    const disconnect = stage.storeStage.connect((frame) => frames.push(frame));
    await act(() => frames.at(-1)?.drawn());
    mockReduced = true;
    await view.rerender(<StoreScreen />);
    await act(disconnect);
    expect(view.getByTestId("store-sheet")).toBe(sheet);
    expect(view.getByTestId("store-sheet-confirm")).toBeDisabled();
    expect(tileSets.buy).toHaveBeenCalledTimes(1);
    await act(() => pending.resolve({ ok: false, reason: "not_owned", message: "Sign in again." }));
    expect(view.getByTestId("store-sheet-error")).toHaveTextContent("Sign in again.");
    await fireEvent.press(view.getByTestId("store-sheet-cancel"));
    expect(view.getByTestId("store-tab-tiles").props.accessibilityState.selected).toBe(true);
  });

  test("a tile preview fits a short rotation and cancels back to the same shelf", async () => {
    const portrait = { ...original, width: 390, height: 844, fontScale: 1 };
    Dimensions.set({ window: portrait, screen: portrait });
    const view = await render(<StoreScreen />);
    await fireEvent.press(view.getByTestId("store-tab-tiles"));
    await fireEvent.press(view.getByTestId("store-tile-buy-rosewood"));

    const sideways = { ...portrait, width: 619, height: 261 };
    await act(() => Dimensions.set({ window: sideways, screen: sideways }));
    expect(view.getByTestId("store-sheet")).toHaveStyle({ maxHeight: sideways.height });
    const sheet = within(view.getByTestId("store-sheet"));
    expect(sheet.getByText("P", { includeHiddenElements: true })).toBeOnTheScreen();

    const small = { ...portrait, width: 320, height: 331, fontScale: 2 };
    await act(() => Dimensions.set({ window: small, screen: small }));
    expect(sheet.queryByText("P", { includeHiddenElements: true })).toBeNull();
    expect(sheet.getByText("Rosewood tiles")).toBeOnTheScreen();
    expect(view.getByTestId("store-sheet-confirm").props.accessibilityLabel).toBe("Buy for 3,000 coins");
    await fireEvent.press(view.getByTestId("store-sheet-cancel"));
    expect(tileSets.buy).not.toHaveBeenCalled();
    expect(view.getByTestId("store-tab-tiles").props.accessibilityState.selected).toBe(true);
  });

  test("the first frame outlines the real shelf before either the photo or model is ready", async () => {
    const window = { ...original, width: 390, height: 844, fontScale: 1 };
    Dimensions.set({ window, screen: window });
    const view = await render(<StoreScreen />);
    const shop = StyleSheet.flatten(view.getByTestId("store-shop").props.style);
    const room = view.getByTestId("store-room", { includeHiddenElements: true });
    expect(room.props.pointerEvents).toBe("none");
    const base = within(room).getByTestId("store-frame", { includeHiddenElements: true });
    const bounds = StyleSheet.flatten(base.props.style);
    expect(bounds.left + bounds.borderWidth).toBeCloseTo(shop.left);
    expect(bounds.top + bounds.borderWidth).toBeCloseTo(shop.top);
    expect(bounds.width - bounds.borderWidth * 2).toBeCloseTo(shop.width);
    expect(bounds.height - bounds.borderWidth * 2).toBeCloseTo(shop.height);
    await fireEvent.press(view.getByTestId("store-tab-tiles"));
    await fireEvent.press(view.getByTestId("store-tile-buy-rosewood"));
    expect(view.getByTestId("store-sheet")).toBeOnTheScreen();
    expect(tileSets.buy).not.toHaveBeenCalled();
  });

  test("tapping the scene skips to the shop without activating an offer", async () => {
    const window = { ...original, width: 375, height: 812, fontScale: 1 };
    Dimensions.set({ window, screen: window });
    const disconnect = stage.storeStage.connect(jest.fn());
    try {
      const view = await render(<StoreScreen />);
      await fireEvent.press(view.getByRole("button", { name: "Skip Store entrance" }));
      expect(view.queryByTestId("store-arrival")).toBeNull();
      expect(view.getByTestId("store-tab-coins")).toBeOnTheScreen();
      expect(view.queryByTestId("store-sheet")).toBeNull();
      expect(purchase).not.toHaveBeenCalled();
    } finally {
      await act(disconnect);
    }
  });
});

describe("desktop dialogs", () => {
  const original = Dimensions.get("window");
  beforeEach(() => {
    jest.replaceProperty(Platform, "OS", "web");
    jest.replaceProperty(stage, "storeStage", stage.createStoreStage());
    jest.spyOn(performance, "now").mockReturnValue(50);
    const window = { ...original, width: 1440, height: 900, fontScale: 1 };
    Dimensions.set({ window, screen: window });
  });

  afterEach(async () => {
    await act(() => Dimensions.set({ window: original, screen: original }));
  });

  test("closing a tile confirmation returns to Tiles, then closing the Store returns Home", async () => {
    const view = await render(<StoreScreen />);
    expect(StyleSheet.flatten(view.getByTestId("store-screen").props.style)).toHaveProperty("animationName");
    const shop = view.getByTestId("store-dialog");
    const room = view.getByTestId("store-room", { includeHiddenElements: true });
    expect(room).toHaveStyle({ width: 1440 });
    expect(room.props.pointerEvents).toBe("none");
    expect(within(shop).queryByTestId("store-room", { includeHiddenElements: true })).toBeNull();
    expect(shop.props.role).toBe("dialog");
    expect(shop.props.accessibilityLabel).toBe("Store");
    await fireEvent.press(view.getByTestId("store-tab-tiles"));
    await fireEvent.press(view.getByTestId("store-tile-buy-midnight"));
    expect(view.getByTestId("store-sheet-dialog")).toBeOnTheScreen();
    await fireEvent(view.getByTestId("store-sheet-scrim"), "click");
    expect(view.queryByTestId("store-sheet")).toBeNull();
    expect(view.getByTestId("store-tab-tiles").props.accessibilityState.selected).toBe(true);
    expect(router.navigate).not.toHaveBeenCalled();
    expect(tileSets.buy).not.toHaveBeenCalled();
    await fireEvent.press(view.getByTestId("store-close"));
    expect(router.navigate).toHaveBeenCalledWith("/");
  });

  test("the tabs stay out of the dialog until landing and are immediate on the next visit", async () => {
    const frames: (ClubView | null)[] = [];
    const disconnect = stage.storeStage.connect((frame) => frames.push(frame));
    try {
      const view = await render(<StoreScreen />);
      expect(frames).toHaveLength(1);
      const flight = frames.at(-1);
      expect(flight?.startedAt).toEqual(expect.any(Number));
      expect(view.getByTestId("store-arrival")).toBeOnTheScreen();
      expect(view.queryByTestId("store-shelf")).toBeNull();
      expect(view.queryByTestId("store-tab-tiles")).toBeNull();
      expect(view.queryByTestId("store-close")).toBeNull();
      await act(() => flight?.drawn());
      expect(view.getByTestId("store-daily-bonus")).toBeOnTheScreen();
      await fireEvent.press(view.getByTestId("store-tab-tiles"));
      expect(view.getByTestId("store-tile-buy-midnight")).toBeOnTheScreen();
      expect(view.queryByTestId("store-arrival")).toBeNull();
      expect(frames).toHaveLength(1);
      expect(view.getByTestId("store-tab-tiles").props.accessibilityState.selected).toBe(true);
      expect(tileSets.buy).not.toHaveBeenCalled();
      expect(purchase).not.toHaveBeenCalled();
      await view.unmount();
      expect(frames.at(-1)).toBeNull();
      const reopened = await render(<StoreScreen />);
      expect(reopened.getByTestId("store-shelf")).toBeOnTheScreen();
      expect(frames.at(-1)?.startedAt).toBeUndefined();
    } finally {
      await act(disconnect);
    }
  });

  test("skipping reveals the packs and a second press opens confirmation without buying", async () => {
    const frames: (ClubView | null)[] = [];
    const disconnect = stage.storeStage.connect((frame) => frames.push(frame));
    try {
      const view = await render(<StoreScreen />);
      const flight = frames.at(-1);
      expect(view.getByTestId("store-arrival")).toBeOnTheScreen();
      expect(view.queryByTestId("store-pack-coins_small")).toBeNull();
      await press(view, "store-arrival");
      expect(view.queryByTestId("store-sheet-dialog")).toBeNull();
      await fireEvent.press(await view.findByTestId("store-pack-coins_small"));
      expect(view.queryByTestId("store-arrival")).toBeNull();
      const confirmation = view.getByTestId("store-sheet-dialog");
      await act(() => flight?.drawn());
      await act(() => frames.at(-1)?.drawn());
      expect(view.getByTestId("store-sheet-dialog")).toBe(confirmation);
      expect(purchase).not.toHaveBeenCalled();
    } finally {
      await act(disconnect);
    }
  });

  test("enabling reduced motion during entry restores the artwork and finishes the visit", async () => {
    const frames: (ClubView | null)[] = [];
    const disconnect = stage.storeStage.connect((frame) => frames.push(frame));
    try {
      const view = await render(<StoreScreen />);
      expect(view.getByTestId("store-arrival")).toBeOnTheScreen();
      mockReduced = true;
      await view.rerender(<StoreScreen />);
      expect(frames.at(-1)).toBeNull();
      expect(view.getByTestId("store-shelf")).toBeOnTheScreen();
      expect(view.getByTestId("store-room", { includeHiddenElements: true })).not.toHaveStyle({ opacity: 0 });
      mockReduced = false;
      await view.rerender(<StoreScreen />);
      expect(view.queryByTestId("store-arrival")).toBeNull();
      expect(frames.at(-1)?.startedAt).toBeUndefined();
    } finally {
      await act(disconnect);
    }
  });

  test("a late 3D frame and context loss only replace the room, even during checkout", async () => {
    const view = await render(<StoreScreen />);
    const room = () => view.getByTestId("store-room", { includeHiddenElements: true });
    await fireEvent.press(view.getByTestId("store-tab-tiles"));
    await fireEvent.press(view.getByTestId("store-tile-buy-midnight"));
    const checkout = view.getByTestId("store-sheet-dialog");
    const frames: (ClubView | null)[] = [];
    const disconnect = stage.storeStage.connect((frame) => frames.push(frame));
    try {
      expect(frames.at(-1)?.startedAt).toBeUndefined();
      await act(() => frames.at(-1)?.drawn());
      expect(room()).toHaveStyle({ opacity: 0 });
      expect(view.getByTestId("store-sheet-dialog")).toBe(checkout);
    } finally {
      await act(disconnect);
    }
    expect(room()).not.toHaveStyle({ opacity: 0 });
    expect(view.getByTestId("store-sheet-dialog")).toBe(checkout);
    expect(view.getByTestId("store-tab-tiles").props.accessibilityState.selected).toBe(true);
    expect(tileSets.buy).not.toHaveBeenCalled();
  });

  test("checkout stays open during a purchase and can be dismissed after an error", async () => {
    const purchase = Promise.withResolvers<Awaited<ReturnType<typeof tileSets.buy>>>();
    jest.mocked(tileSets.buy).mockReturnValue(purchase.promise);
    const view = await render(<StoreScreen />);
    await fireEvent.press(view.getByTestId("store-tab-tiles"));
    await fireEvent.press(view.getByTestId("store-tile-buy-midnight"));
    await fireEvent.press(view.getByTestId("store-sheet-confirm"));

    const pending = view.getByTestId("store-sheet-dialog");
    const frames: (ClubView | null)[] = [];
    const disconnect = stage.storeStage.connect((frame) => frames.push(frame));
    await act(() => frames.at(-1)?.drawn());
    await act(disconnect);
    expect(view.getByTestId("store-sheet-dialog")).toBe(pending);
    expect(tileSets.buy).toHaveBeenCalledTimes(1);
    expect(view.getByTestId("store-sheet-confirm")).toBeDisabled();
    expect(view.getByTestId("store-sheet-cancel")).toBeDisabled();
    expect(view.getByTestId("store-sheet-close")).toBeDisabled();
    await fireEvent(view.getByTestId("store-sheet-scrim"), "click");
    expect(view.getByTestId("store-sheet-dialog")).toBeOnTheScreen();

    await act(() => purchase.resolve({ ok: false, reason: "not_owned", message: "Sign in again." }));
    expect(view.getByTestId("store-sheet-error")).toHaveTextContent("Sign in again.");
    expect(view.getByTestId("store-sheet-confirm")).toBeEnabled();
    await fireEvent.press(view.getByTestId("store-sheet-close"));
    expect(view.queryByTestId("store-sheet")).toBeNull();
    expect(view.getByTestId("store-tab-tiles").props.accessibilityState.selected).toBe(true);
    expect(router.navigate).not.toHaveBeenCalled();
  });

  test("widening the open Store into a dialog does not replay the entry fade", async () => {
    const desktop = Dimensions.get("window");
    const phone = { ...desktop, width: 844, height: 390 };
    Dimensions.set({ window: phone, screen: phone });
    const view = await render(<StoreScreen />);
    await fireEvent.press(view.getByTestId("store-tab-tiles"));
    await act(() => Dimensions.set({ window: desktop, screen: desktop }));
    expect(view.getByTestId("store-dialog")).toBeOnTheScreen();
    expect(view.getByTestId("store-tab-tiles").props.accessibilityState.selected).toBe(true);
    expect(StyleSheet.flatten(view.getByTestId("store-screen").props.style)).not.toHaveProperty("animationName");
  });

  test("the shelf keeps its place when a resize moves it out of the dialog, but not across tabs", async () => {
    const measure = async (view: RenderResult) => {
      const shelf = view.getByTestId("store-shelf");
      await fireEvent(shelf, "layout", { nativeEvent: { layout: { height: 300, width: 400 } } });
      await fireEvent(shelf, "contentSizeChange", 400, 900);
    };
    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(() => {});
    const view = await render(<StoreScreen />);
    await measure(view);
    await fireEvent.scroll(view.getByTestId("store-shelf"), {
      nativeEvent: { contentOffset: { x: 0, y: 260 }, contentSize: { width: 400, height: 900 }, layoutMeasurement: { width: 400, height: 300 } },
    });
    const window = { ...original, width: 844, height: 390, fontScale: 1 };
    await act(() => Dimensions.set({ window, screen: window }));
    expect(view.queryByTestId("store-dialog")).toBeNull();
    await measure(view);
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 260, animated: false });
    await fireEvent.press(view.getByTestId("store-tab-tiles"));
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 0, animated: false });
  });

  test("a coin confirmation stays open when the desktop becomes a phone", async () => {
    const view = await render(<StoreScreen />);
    await fireEvent.press(await view.findByTestId("store-pack-coins_small"));
    expect(view.getByTestId("store-sheet-dialog")).toBeOnTheScreen();
    const window = { ...original, width: 844, height: 390 };
    await act(() => Dimensions.set({ window, screen: window }));
    expect(view.queryByTestId("store-dialog")).toBeNull();
    expect(view.queryByTestId("store-sheet-dialog")).toBeNull();
    expect(view.getByTestId("store-sheet-confirm").props.accessibilityLabel).toBe("Buy for $0.99");
    await fireEvent.press(view.getByTestId("store-sheet-cancel"));
    expect(view.queryByTestId("store-sheet")).toBeNull();
    expect(purchase).not.toHaveBeenCalled();
  });
});

describe("COINS", () => {
  test("shows the mobile-only caption where packs cannot sell", async () => {
    available.mockReturnValue(false);

    const view = await render(<StoreScreen />);

    await waitFor(() => expect(view.getByTestId("store-unavailable")).toBeTruthy());
    expect(offering).not.toHaveBeenCalled();
  });

  test("asks a signed-out player to sign in", async () => {
    wallet.mockRejectedValue(new WalletAuthError());

    const view = await render(<StoreScreen />);

    await waitFor(() => expect(view.getByTestId("store-signed-out")).toBeTruthy());
    expect(view.queryByTestId("store-pack-coins_small")).toBeNull();
  });

  test("asks an unverified player to verify, and resends the mail", async () => {
    signedIn(false);
    wallet.mockResolvedValue({ coins: 0, welcomed: false });
    jest.mocked(authClient.sendVerificationEmail).mockResolvedValue({ data: { status: true }, error: null } as never);

    const view = await render(<StoreScreen />);

    await waitFor(() => expect(view.getByTestId("store-verify")).toBeTruthy());
    await press(view, "store-verify-resend");
    expect(authClient.sendVerificationEmail).toHaveBeenCalledWith({ email: "ada@example.com", callbackURL: "http://localhost:8081/api/email-verified" });
    await fireEvent.press(view.getByTestId("store-tab-tiles"));
    await fireEvent.press(view.getByTestId("store-tab-coins"));
    expect(view.getByTestId("store-verify-resend").props.label).toBe("Sent — check your inbox");
  });

  test("lists packs with the catalog's amounts, bonus and tag, and hides one without a grant", async () => {
    const view = await render(<StoreScreen />);

    await waitFor(() => expect(view.getByTestId("store-pack-coins_small")).toBeTruthy());
    expect(view.queryByTestId("store-pack-coins_mystery")).toBeNull();
    expect(view.getByTestId("store-pack-coins_small").props.accessibilityLabel).toBe("2,000 coins, $0.99");
    expect(view.getByTestId("store-pack-coins_large").props.accessibilityLabel).toBe("30,000 coins, 49% bonus, Best Value, $9.99");
    expect(view.getByText("BEST VALUE")).toBeTruthy();
  });

  test("a long local price is constrained to its button and reaches checkout unchanged", async () => {
    const priceString = "129\u00a0900,00\u00a0soʻm";
    offering.mockResolvedValue({
      packages: [pkg("coins_small", 0.99), { ...pkg("coins_large", 9.99), priceString }],
      display: {},
    });
    const view = await render(<StoreScreen />);
    const price = await view.findByText(/^129\s900,00\ssoʻm$/);
    expect(price).toHaveStyle({ alignSelf: "stretch" });
    expect(price.props.numberOfLines).toBeUndefined();
    await fireEvent.press(view.getByTestId("store-pack-coins_large"));
    expect(view.getByTestId("store-sheet-confirm").props.accessibilityLabel).toBe(`Buy for ${priceString}`);
  });

  test("keeps packs disabled until RevenueCat is logged in", async () => {
    ready.mockReturnValue(false);

    const view = await render(<StoreScreen />);

    await waitFor(() => expect(view.getByTestId("store-pack-coins_small")).toBeTruthy());
    expect(view.getByTestId("store-pack-coins_small").props.accessibilityState.disabled).toBe(true);
  });

  test("buys a pack through the sheet, then toasts what landed and bumps the HUD", async () => {
    purchase.mockResolvedValue("purchased");
    const view = await render(<StoreScreen />);
    await waitFor(() => expect(view.getByTestId("store-pack-coins_large")).toBeTruthy());

    await fireEvent.press(view.getByTestId("store-pack-coins_large"));
    expect(view.getByTestId("store-sheet-line").props.children).toBe("Includes a 49% bonus.");
    expect(view.getByTestId("store-sheet-confirm").props.accessibilityLabel).toBe("Buy for $9.99");
    wallet.mockResolvedValue({ coins: 35000, welcomed: true });
    await fireEvent.press(view.getByTestId("store-sheet-confirm"));

    await waitFor(() => expect(view.getByTestId("store-toast").props.children).toBe("+30,000 COINS"));
    expect(purchase).toHaveBeenCalledWith(expect.objectContaining({ productId: "coins_large" }));
    expect(quests.refreshCoins).toHaveBeenCalled();
    expect(view.queryByTestId("store-sheet")).toBeNull();
  });

  test("a cancelled purchase leaves the sheet open, without a toast", async () => {
    purchase.mockResolvedValue("cancelled");
    const view = await render(<StoreScreen />);
    await waitFor(() => expect(view.getByTestId("store-pack-coins_small")).toBeTruthy());

    await fireEvent.press(view.getByTestId("store-pack-coins_small"));
    await fireEvent.press(view.getByTestId("store-sheet-confirm"));

    await waitFor(() => expect(purchase).toHaveBeenCalled());
    expect(view.queryByTestId("store-toast")).toBeNull();
    expect(view.getByTestId("store-sheet")).toBeTruthy();
    await fireEvent.press(view.getByTestId("store-sheet-cancel"));
    expect(view.queryByTestId("store-sheet")).toBeNull();
  });

  test("a failed purchase shows its error in the sheet", async () => {
    purchase.mockRejectedValue(new Error("The store is unavailable."));
    const view = await render(<StoreScreen />);
    await waitFor(() => expect(view.getByTestId("store-pack-coins_small")).toBeTruthy());

    await fireEvent.press(view.getByTestId("store-pack-coins_small"));
    await fireEvent.press(view.getByTestId("store-sheet-confirm"));

    await waitFor(() => expect(view.getByTestId("store-sheet-error").props.children).toBe("The store is unavailable."));
  });
});

describe("TILES", () => {
  async function tilesTab() {
    const view = await render(<StoreScreen />);
    await fireEvent.press(view.getByTestId("store-tab-tiles"));
    expect(view.getByTestId("store-tab-tiles").props.accessibilityState.selected).toBe(true);
    return view;
  }

  test("marks the equipped set IN USE, offers EQUIP for owned ones and a price for the rest", async () => {
    const view = await tilesTab();

    expect(view.getByTestId("store-tile-in-use-ivory")).toBeTruthy();
    expect(view.getByTestId("store-tile-equip-jade")).toBeTruthy();
    expect(view.getByTestId("store-tile-buy-midnight").props.accessibilityLabel).toBe("Buy Midnight tiles for 4,000 coins");
  });

  test("EQUIP equips at once and toasts it", async () => {
    const view = await tilesTab();

    await fireEvent.press(view.getByTestId("store-tile-equip-jade"));

    expect(tileSets.equip).toHaveBeenCalledWith("jade");
    expect(view.getByTestId("store-toast").props.children).toBe("JADE TILES EQUIPPED");
  });

  test("buys an affordable set through the sheet", async () => {
    const view = await tilesTab();

    await fireEvent.press(view.getByTestId("store-tile-buy-midnight"));
    expect(view.getByTestId("store-sheet-line").props.children).toBe("Costs 4,000 coins. You’ll have 1,000 left.");
    expect(view.getByTestId("store-sheet-confirm").props.accessibilityLabel).toBe("Buy for 4,000 coins");
    await fireEvent.press(view.getByTestId("store-sheet-confirm"));

    await waitFor(() => expect(view.getByTestId("store-toast").props.children).toBe("MIDNIGHT TILES EQUIPPED"));
    expect(tileSets.buy).toHaveBeenCalledWith("midnight");
    expect(quests.refreshCoins).toHaveBeenCalled();
    expect(view.queryByTestId("store-sheet")).toBeNull();
  });

  test("a set the player can't afford says how short they are, and GET COINS opens COINS", async () => {
    quests = questsWith({ coins: 2775 });
    const view = await tilesTab();

    await fireEvent.press(view.getByTestId("store-tile-buy-midnight"));
    expect(view.getByTestId("store-sheet-line").props.children).toBe("You need 1,225 more coins.");
    await fireEvent.press(view.getByTestId("store-sheet-confirm"));

    expect(tileSets.buy).not.toHaveBeenCalled();
    expect(view.queryByTestId("store-sheet")).toBeNull();
    expect(view.getByTestId("store-tab-coins").props.accessibilityState.selected).toBe(true);
  });

  test("a refused buy keeps the sheet open with the server's reason", async () => {
    jest.mocked(tileSets.buy).mockResolvedValue({ ok: false, reason: "not_owned", message: "Sign in to buy tile sets." });
    const view = await tilesTab();

    await fireEvent.press(view.getByTestId("store-tile-buy-rosewood"));
    await fireEvent.press(view.getByTestId("store-sheet-confirm"));

    await waitFor(() => expect(view.getByTestId("store-sheet-error").props.children).toBe("Sign in to buy tile sets."));
  });
});

describe("DAILY BONUS", () => {
  test("locks the card for an unverified player", async () => {
    signedIn(false);
    quests = questsWith({ state: streakState(2) });

    const view = await render(<StoreScreen />);

    expect(view.getByText("Verify your email to collect it.")).toBeTruthy();
  });

  test("shows today's reward as claimed with a countdown, then CLAIM on the next UTC day", async () => {
    jest.useFakeTimers({ now: Date.parse("2026-11-05T23:59:58.000Z") });
    quests = questsWith({ state: streakState(2) });

    const view = await render(<StoreScreen />);

    expect(view.getByTestId("store-daily-claimed").props.accessibilityLabel).toBe("Claimed. Next bonus in 1 minute");
    await act(async () => {
      jest.advanceTimersByTime(3000);
    });
    const claim = view.getByTestId("store-daily-claim");
    expect(claim.props.accessibilityLabel).toBe("Claim daily bonus, 100 coins");

    await fireEvent.press(claim);
    expect(quests.refresh).toHaveBeenCalled();

    quests = questsWith({ state: streakState(3), streakBanner: { day: 3, reward: 100 } });
    await view.rerender(<StoreScreen />);
    expect(view.getByTestId("store-toast").props.children).toBe("+100 DAILY BONUS");
    expect(quests.dismissStreakBanner).toHaveBeenCalled();
  });
});
