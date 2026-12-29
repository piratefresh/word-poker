/* global jest */
/**
 * Jest setup for the mobile package.
 *
 * Reanimated's real entry point installs native worklets on import, which cannot
 * load in Node, so the shipped mock replaces it. Without this every suite that
 * touches an animated component dies inside `react-native-worklets` at import time.
 */
jest.mock("react-native-reanimated", () => require("./jest-reanimated"));

jest.mock("expo-audio", () => {
  const player = () => ({
    play: jest.fn(),
    pause: jest.fn(),
    seekTo: jest.fn(async () => {}),
    setPlaybackRate: jest.fn(),
    volume: 1,
    loop: false,
    shouldCorrectPitch: true,
  });
  return { useAudioPlayer: player, createAudioPlayer: jest.fn(player) };
});

// The tabletop backdrop is drink and coin-bowl art that animates natively, which a test renderer doesn't
// run; it is decoration only, so tests draw nothing in its place.
jest.mock("@/components/screens/game/backdrop/table-backdrop", () => ({ TableBackdrop: () => null }));
// No GPU in Jest. Keep the real hand-end modal in the screen suites.
jest.mock("@/components/screens/game/backdrop/table-scene", () => ({
  TableScene: ({ winOverlay }) => winOverlay ?? null,
}));

// The 3D street behind Home is WebGL decoration, which a test renderer has no context for.
jest.mock("@/components/screens/home/street-scene", () => ({ StreetScene: () => null }));

// The pot bowl is a Rive view, native-only and decoration: tests draw no bowl.
jest.mock("@/components/screens/game/primitives/pot-bowl", () => ({ PotBowl: () => null }));

// The win celebration's Rive view is native-only and decoration (the Continue button is the
// control): tests draw no celebration.
jest.mock("@/components/screens/results/simple-win-result-rive", () => ({
  SimpleWinResultRive: () => null,
}));

// The turn beam around an avatar is a Skia shader, and decoration only: tests see the avatar alone.
jest.mock("@/components/screens/game/primitives/seat-beam", () => ({
  SeatBeam: ({ children }) => children,
}));

// The felt mat under the portrait table is Skia decoration: tests see the table without it.
jest.mock("@/components/screens/game/backdrop/felt-mat", () => ({ FeltMat: () => null }));

// The wager button's off-turn glass dome is Skia decoration over a button tests drive directly.
jest.mock("@/components/screens/game/betting/waiting-shield", () => ({ WaitingShield: () => null }));
// Its housing is a Rive view, native-only: tests drive the button over no art.
jest.mock("@/components/screens/game/betting/wager-art", () => ({ WagerArt: () => null }));

// The wooden rail behind the rack is Skia decoration: tests see the tiles without it.
jest.mock("@/components/word-builder/rack-holder", () => ({ RackHolder: () => null }));

// Shadows under the tray, racks and tiles are Skia canvases, and decoration only.
jest.mock("@/components/ui/shadow-box", () => ({ ShadowBox: () => null }));

// RevenueCat's SDK is a native module; tests that buy coins mock `@/lib/wallet/revenuecat` itself, and this
// keeps anything else that loads the SDK from reaching for a binding Node does not have.
jest.mock("react-native-purchases", () => {
  const Purchases = {
    configure: jest.fn(),
    logIn: jest.fn(async () => ({ customerInfo: {}, created: false })),
    logOut: jest.fn(async () => ({})),
    getOfferings: jest.fn(async () => ({ current: null, all: {} })),
    purchasePackage: jest.fn(async () => ({ customerInfo: {}, productIdentifier: "" })),
  };
  return {
    __esModule: true,
    default: Purchases,
    PURCHASES_ERROR_CODE: { PURCHASE_CANCELLED_ERROR: "1" },
  };
});

// The ads SDKs are native modules too; the Account sheet loads them for its Privacy choices link.
// `rewarded-ad.test.ts` mocks both itself.
jest.mock("react-native-google-mobile-ads", () => ({
  __esModule: true,
  default: () => ({ initialize: jest.fn() }),
  AdsConsent: { requestInfoUpdate: jest.fn(async () => ({ privacyOptionsRequirementStatus: "NOT_REQUIRED" })) },
  AdsConsentPrivacyOptionsRequirementStatus: { REQUIRED: "REQUIRED" },
  AdEventType: {},
  RewardedAdEventType: {},
  TestIds: {},
}));
jest.mock("react-native-purchases-admob", () => ({ RevenueCatAdMob: {} }));

// The XP overlay's bar is a Rive view, native-only and decoration: tests read the numbers around it.
jest.mock("@/components/screens/results/xp-bar", () => ({ XpBar: () => null }));

// The keyboard controller is a native module; its shipped mock stands in for it under Node.
jest.mock("react-native-keyboard-controller", () =>
  require("react-native-keyboard-controller/jest"),
);
