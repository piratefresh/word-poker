/**
 * The street menu (STO-597): each mode slab plays its way out before opening its screen.
 * Home's Coin Store entry is behind `EXPO_PUBLIC_COIN_STORE` (STO-346): off until table buy-ins
 * spend the Wallet. The verify-email prompt (STO-566) rides on the session alone.
 */

import { act, fireEvent, render, type RenderResult } from "@testing-library/react-native";

import { router, useFocusEffect } from "expo-router";
import { BackHandler } from "react-native";

import { authClient } from "@/auth/client/auth-client";

import { HomeScreen } from "./home-screen";
import type { SoloCanvasProps } from "./solo/solo-canvas";

// The coordinator leaves the online table first, which loads Colyseus; these tests only need the call.
jest.mock("@/auth/client/social-sign-in", () => ({ SOCIAL_PROVIDERS: [], linkSocial: jest.fn() }));

jest.mock("@/auth/client/session-coordinator", () => ({
  changeSession: (change: () => Promise<unknown>) => change(),
  setAutoRestore: jest.fn(async () => {}),
}));

const mockPrepareDictionary = jest.fn(async () => {});
jest.mock("@/features/table/use-dictionary", () => ({
  prepareDictionary: () => mockPrepareDictionary(),
}));

let mockReduced = false;
jest.mock("@/components/hud/use-reduce-motion", () => ({ useReduceMotion: () => mockReduced }));

let mockScene: SoloCanvasProps & { live: boolean };
let mockAwake = true;
jest.mock("./solo/solo-scene", () => ({
  SoloScene: (props: typeof mockScene) => {
    mockScene = props;
    return null;
  },
}));
jest.mock("@/motion", () => ({ ...jest.requireActual("@/motion"), useLoopsEnabled: () => mockAwake }));

let mockStreet: { entering: boolean; onLive: (live: boolean) => void };
jest.mock("./street-scene", () => ({
  StreetScene: (props: typeof mockStreet) => {
    mockStreet = props;
    return null;
  },
}));

const mockNavigation = {
  setOptions: jest.fn(),
  addListener: jest.fn((_event: string, _callback: (event?: { data: { closing: boolean } }) => void) => jest.fn()),
};
let mockRequestedOffline: string | undefined;
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), setParams: jest.fn() },
  useFocusEffect: jest.fn(),
  useLocalSearchParams: () => ({ offline: mockRequestedOffline }),
  usePathname: () => "/",
  useNavigation: () => mockNavigation,
}));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual<{ default: unknown }>("react-native-safe-area-context/jest/mock").default,
);
let mockSessionUser: { email: string; emailVerified: boolean } | null = null;
jest.mock("@/auth/client/auth-client", () => ({
  authClient: {
    useSession: () => ({ data: mockSessionUser ? { user: mockSessionUser } : null }),
    signOut: jest.fn(),
    sendVerificationEmail: jest.fn(),
  },
}));

let mockConnected: boolean | undefined;
jest.mock("expo-network", () => ({ useNetworkState: () => ({ isConnected: mockConnected }) }));

const mockDisk = new Map<string, string>();
jest.mock("@/lib/storage/claim-store", () => ({
  TUTORIAL_DONE: "tutorial-done",
  readItem: (key: string) => mockDisk.get(key) ?? null,
  writeItem: (key: string, value: string) => mockDisk.set(key, value),
}));

const mockDismissStreakBanner = jest.fn();
const mockDismissLevelUp = jest.fn();
let mockStreakBanner: { day: number; reward: number } | null = null;
let mockLevelUp: { level: number; reward: number } | null = null;
jest.mock("@/lib/quests/quests-provider", () => ({
  useQuests: () => ({
    streakBanner: mockStreakBanner,
    dismissStreakBanner: mockDismissStreakBanner,
    levelUp: mockLevelUp,
    dismissLevelUp: mockDismissLevelUp,
    state: null,
  }),
}));

/**
 * `@expo/ui` buttons render as native adapter views: the press handler travels as
 * `onButtonPress` rather than as a React Native prop. The mode boards take touches through child
 * views (`box-none`), which `fireEvent.press` refuses, so they are clicked here too.
 */
function press(view: RenderResult, testID: string) {
  const node = view.getByTestId(testID);
  return act(async () => {
    (node.props.onButtonPress ?? node.props.onPress ?? node.props.onClick)?.({});
  });
}

// scheduleOnRN delivers the completed beam on a microtask. Keep those real when
// testing the timers for the trips that follow it.
const fakeTimers = () => jest.useFakeTimers({ doNotFake: ["queueMicrotask"] });
const saved = process.env.EXPO_PUBLIC_COIN_STORE;

beforeEach(() => {
  mockReduced = false;
  mockAwake = true;
  mockRequestedOffline = undefined;
  mockSessionUser = { email: "ada@example.com", emailVerified: true };
  mockConnected = undefined;
  mockDisk.clear();
  jest.mocked(useFocusEffect).mockClear();
  mockStreakBanner = null;
  mockLevelUp = null;
  mockDismissStreakBanner.mockReset();
  mockDismissLevelUp.mockReset();
  jest.mocked(router.push).mockReset();
  jest.mocked(authClient.sendVerificationEmail).mockReset();
});

test("the ledger's offline entry waits for the book to close and consumes the request", async () => {
  fakeTimers();
  mockRequestedOffline = "1";
  const view = await render(<HomeScreen />);
  const focus = jest.mocked(useFocusEffect).mock.calls.at(-1)?.[0];
  const cleanup = focus?.();
  await act(async () => jest.advanceTimersByTime(1249));
  expect(view.queryByTestId("offline-tray")).toBeNull();
  await act(async () => jest.advanceTimersByTime(1));
  expect(view.getByTestId("offline-tray")).toBeOnTheScreen();
  expect(router.setParams).toHaveBeenCalledWith({ offline: undefined });
  if (typeof cleanup === "function") cleanup();
});

afterEach(() => {
  jest.useRealTimers();
  if (saved === undefined) delete process.env.EXPO_PUBLIC_COIN_STORE;
  else process.env.EXPO_PUBLIC_COIN_STORE = saved;
});

test("a tap during the beam cannot reach a hidden route", async () => {
  jest.useFakeTimers();
  const view = await render(<HomeScreen />);
  await press(view, "home-slab-solo");
  expect(view.queryByLabelText("Offline")).toBeNull();
  expect(view.queryByLabelText("Tutorial")).toBeNull();
  expect(view.queryByLabelText("Play Online")).toBeNull();
  expect(mockScene.awake).toBe(false);
  await act(async () => jest.runAllTicks());
  expect(view.getByLabelText("Offline")).toBeOnTheScreen();
  expect(mockScene.awake).toBe(true);
  expect(router.push).not.toHaveBeenCalled();
});

test("groups single-player modes under Play Solo", async () => {
  const view = await render(<HomeScreen />);
  expect(view.getByTestId("street-logo")).toBeTruthy();
  expect(view.queryByTestId("tile-logo")).toBeNull();

  for (const label of ["Play Online", "Play a Friend", "Play Solo", "Tutorial"]) {
    expect(view.getByLabelText(label)).toBeTruthy();
  }
  expect(view.queryByLabelText("Story")).toBeNull();
  expect(view.queryByLabelText("Offline")).toBeNull();
  await press(view, "home-slab-solo");
  expect(view.getByText("SOLO")).toBeTruthy();
  expect(view.queryByTestId("street-logo")).toBeNull();
  expect(view.getByLabelText("Story")).toBeTruthy();
  expect(view.getByLabelText("Offline")).toBeTruthy();
  expect(view.getByLabelText("Slot Speller")).toBeTruthy();
  await fireEvent.press(view.getByLabelText("Back"));
  expect(view.getByTestId("street-logo")).toBeTruthy();
  expect(view.queryByText("SOLO")).toBeNull();
  expect(view.getByLabelText("Play Solo")).toBeTruthy();
});

test("outlines Tutorial in gold until the guided hand has been played, then drops it", async () => {
  const first = await render(<HomeScreen />);
  const trim = (key: string) =>
    first.getByTestId(`home-slab-${key}-trim`, { includeHiddenElements: true }).props.stroke;
  expect(trim("tutorial")).not.toEqual(trim("solo"));
  // No reward is promised until the server pays one (STO-511).
  expect(first.queryByText(/100/, { includeHiddenElements: true })).toBeNull();
  expect(first.queryByLabelText(/100|coins/i)).toBeNull();
  await first.unmount();

  mockDisk.set("tutorial-done", "1");
  const view = await render(<HomeScreen />);
  expect(view.queryByLabelText("Tutorial")).toBeNull();
  await press(view, "home-slab-solo");
  expect(view.getByLabelText("Tutorial")).toBeTruthy();
  for (const label of ["OFFLINE", "SLOT SPELLER", "TUTORIAL"]) {
    expect(view.getByText(label, { includeHiddenElements: true })).toHaveStyle({ color: "#fff3cf" });
  }
});

test("rises into the sky, then opens the lobby", async () => {
  fakeTimers();
  const view = await render(<HomeScreen />);

  await press(view, "home-slab-online");
  expect(router.push).not.toHaveBeenCalled();

  await act(async () => jest.runAllTimers());
  expect(router.push).toHaveBeenCalledWith("/online");
});

test("the Story slab opens the chapter map", async () => {
  fakeTimers();
  const view = await render(<HomeScreen />);

  await press(view, "home-slab-solo");
  await press(view, "home-slab-story");
  await act(async () => jest.runAllTimers());
  expect(router.push).toHaveBeenCalledWith("/story");
});

test("greys out the server modes with no internet, but Offline still opens", async () => {
  mockConnected = false;
  const view = await render(<HomeScreen />);

  for (const key of ["online", "friend"]) {
    expect(view.getByTestId(`home-slab-${key}`).props.accessibilityState.disabled).toBe(true);
  }
  expect(view.getAllByText("Offline", { includeHiddenElements: true })).toHaveLength(2);
  expect(view.getByTestId("home-slab-tutorial").props.accessibilityState.disabled).toBe(false);

  await press(view, "home-slab-online");
  await press(view, "home-slab-friend");
  await press(view, "home-slab-solo");
  await press(view, "home-slab-offline");
  expect(view.getByTestId("offline-wild")).toBeTruthy();
  expect(router.push).not.toHaveBeenCalled();
});

test("opens Offline's choices, and Wild Power starts a wild table", async () => {
  fakeTimers();
  const view = await render(<HomeScreen />);
  expect(view.queryByTestId("offline-wild")).toBeNull();

  await press(view, "home-slab-solo");
  await press(view, "home-slab-offline");
  expect(view.getByTestId("offline-normal").props.accessibilityState.checked).toBe(true);
  await fireEvent.press(view.getByTestId("offline-wild"));
  expect(view.getByTestId("offline-normal").props.accessibilityState.checked).toBe(false);
  expect(view.getByTestId("offline-wild").props.accessibilityState.checked).toBe(true);
  expect(router.push).not.toHaveBeenCalled();
  await fireEvent.press(view.getByTestId("offline-deal"));
  await act(async () => jest.runAllTimers());

  expect(router.push).toHaveBeenCalledWith({
    pathname: "/offline",
    params: { opening: expect.any(Number), powers: "wild", chips: 1_000 },
  });
});

describe("Play Solo with the live club", () => {
  async function enter() {
    const view = await render(<HomeScreen />);
    await press(view, "home-slab-solo");
    await act(async () => mockScene.onReady());
    expect(mockScene.live).toBe(true);
    return view;
  }

  async function frames(n: number) {
    const { clock, onPhase } = mockScene;
    for (let i = 0; i < n; i++) clock.advance(1 / 60);
    await act(async () => onPhase(clock.phase));
  }

  test("the speaker reflects the live club without changing the saved preference", async () => {
    const view = await render(<HomeScreen />);
    await press(view, "home-slab-solo");
    const speaker = () => view.getByTestId("solo-sound");
    expect(speaker()).toBeDisabled();
    expect(speaker()).not.toBeChecked();
    await act(async () => mockScene.onReady());
    expect(speaker()).toBeEnabled();
    expect(speaker()).toBeChecked();
    await act(async () => mockScene.onFail());
    expect(speaker()).toBeDisabled();
    expect(speaker()).not.toBeChecked();
    expect(mockDisk.has("solo-sounds")).toBe(false);
  });

  test.each([true, false])("holds the landed tile until the dictionary or timeout (ready: %s)", async (ready) => {
    fakeTimers();
    let resolve!: () => void;
    const dictionary = new Promise<void>((done) => { resolve = done; });
    mockPrepareDictionary.mockReturnValueOnce(dictionary);
    const view = await enter();
    await press(view, "home-slab-offline");
    await frames(170);
    await press(view, "offline-deal");
    await frames(170);
    expect(mockScene.phase).toBe("landed");
    await act(async () => jest.advanceTimersByTime(1_999));
    expect(router.push).not.toHaveBeenCalled();
    if (ready) await act(async () => resolve());
    else await act(async () => jest.advanceTimersByTime(1));
    expect(router.push).toHaveBeenCalledTimes(1);
    await act(async () => resolve());
    await act(async () => jest.advanceTimersByTime(1));
    expect(router.push).toHaveBeenCalledTimes(1);
  });

  test.each([
    ["visor", 1.9],
    ["visor", 2.47],
    ["lamp", 2.39],
    ["flip", 1.12],
    ["flip", 1.64],
    ["lamp", 5.23],
  ] as const)("Offline interrupts %s at %s and Back returns to the same dealer", async (kind, time) => {
    const view = await enter();
    const { clock, tile } = mockScene;
    clock.kind = kind;
    clock.idle = time;
    await press(view, "home-slab-offline");
    expect(mockScene.phase).toBe("sitting");
    expect(view.queryByTestId("offline-deal")).toBeNull();
    await frames(18);
    expect(clock.seat).toBeGreaterThan(0);
    if (kind === "flip") expect(clock.catching).toBe(time >= 1.2);
    const { seat, idle } = clock;
    await fireEvent.press(view.getByLabelText("Back"));
    expect(clock).toMatchObject({ seat, idle, phase: "returning" });
    await frames(130);
    expect(view.getByLabelText("Offline")).toBeOnTheScreen();
    expect(mockScene.clock).toBe(clock);
    expect(mockScene.tile).toBe(tile);
    expect(router.push).not.toHaveBeenCalled();
  });

  test("reducing motion during a catch opens the saved setup and Close restores the menu", async () => {
    const view = await enter();
    mockScene.clock.kind = "flip";
    mockScene.clock.idle = 1.4;
    await press(view, "home-slab-offline");
    await frames(10);
    mockReduced = true;
    await view.rerender(<HomeScreen />);
    expect(mockScene.live).toBe(false);
    expect(mockScene.clock.phase).toBe("seated");
    await press(view, "offline-close");
    expect(view.getByTestId("home-slab-offline")).toBeOnTheScreen();
    expect(router.push).not.toHaveBeenCalled();
  });

  test("a double Deal and a lost renderer push one hand, only once the app is awake", async () => {
    const view = await enter();
    await press(view, "home-slab-offline");
    await frames(170);
    await press(view, "offline-wild");
    const button = view.getByTestId("offline-deal").props;
    const deal = button.onPress ?? button.onClick;
    await act(async () => {
      deal({});
      deal({});
    });
    expect(mockScene.phase).toBe("dealing");
    expect(router.push).not.toHaveBeenCalled();
    mockAwake = false;
    await act(async () => mockScene.onFail());
    expect(router.push).not.toHaveBeenCalled();
    mockAwake = true;
    await view.rerender(<HomeScreen />);
    await view.rerender(<HomeScreen />);
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith({
      pathname: "/offline",
      params: { chips: 1000, powers: "wild", opening: expect.any(Number) },
    });
  });

  test("Story suspends the dealer and Back cancels the pending trip", async () => {
    fakeTimers();
    const view = await enter();
    await press(view, "home-slab-story");
    expect(mockScene.awake).toBe(false);
    await fireEvent.press(view.getByLabelText("Back"));
    await act(async () => jest.runAllTimers());
    expect(router.push).not.toHaveBeenCalled();
    expect(mockScene.awake).toBe(true);
  });
});

test("opens the Coin Store from the coin pill only with the flag on", async () => {
  delete process.env.EXPO_PUBLIC_COIN_STORE;
  expect((await render(<HomeScreen />)).getByTestId("home-credits").props.accessibilityState?.disabled).toBe(true);

  process.env.EXPO_PUBLIC_COIN_STORE = "1";
  await fireEvent.press((await render(<HomeScreen />)).getByTestId("home-credits"));
  expect(router.push).toHaveBeenCalledWith("/store");
});

test("shows no streak banner when none is set", async () => {
  const { queryByTestId } = await render(<HomeScreen />);

  expect(queryByTestId("quest-streak-banner")).toBeNull();
});

test("shows the streak banner, and dismisses it on tap", async () => {
  mockStreakBanner = { day: 4, reward: 125 };

  const { getByTestId, getByText } = await render(<HomeScreen />);
  expect(getByText("DAY 4 STREAK · +125 COINS")).toBeTruthy();

  await fireEvent.press(getByTestId("quest-streak-banner"));
  expect(mockDismissStreakBanner).toHaveBeenCalledTimes(1);
});

test("shows the level-up banner, and dismisses it on tap", async () => {
  mockLevelUp = { level: 3, reward: 350 };

  const { getByTestId, getByText } = await render(<HomeScreen />);
  expect(getByText("LEVEL 3 REACHED · +350 COINS")).toBeTruthy();

  await fireEvent.press(getByTestId("level-up-banner"));
  expect(mockDismissLevelUp).toHaveBeenCalledTimes(1);
});

test("shows no level pill without quest state", async () => {
  const { queryByTestId } = await render(<HomeScreen />);

  expect(queryByTestId("home-level")).toBeNull();
});

test("prompts an unverified player to verify, and resends the mail", async () => {
  mockSessionUser = { email: "ada@example.com", emailVerified: false };
  jest.mocked(authClient.sendVerificationEmail).mockResolvedValue({ data: { status: true }, error: null } as never);

  const view = await render(<HomeScreen />);

  expect(view.getByText("Verify your email to claim 5,000 coins")).toBeOnTheScreen();

  await press(view, "home-verify-resend");

  // On a device (jest-expo runs the iOS platform) the link goes by way of the server, which opens
  // the app; the web build sends it straight to its own screen.
  expect(authClient.sendVerificationEmail).toHaveBeenCalledWith({
    email: "ada@example.com",
    callbackURL: "http://localhost:8081/api/email-verified",
  });
  expect(view.getByText("Sent — check your inbox")).toBeOnTheScreen();
  expect(view.getByTestId("home-verify-resend")).toBeDisabled();
});

test("says so when the mail could not be sent, and lets the player try again", async () => {
  mockSessionUser = { email: "ada@example.com", emailVerified: false };
  jest.mocked(authClient.sendVerificationEmail).mockResolvedValue({ data: null, error: { status: 500 } } as never);
  const view = await render(<HomeScreen />);
  await press(view, "home-verify-resend");
  expect(view.getByText("The email could not be sent. Try again.")).toBeOnTheScreen();
  expect(view.getByTestId("home-verify-resend")).toBeEnabled();
});

test("notices take turns, and dismissing one shows the next without opening a mode", async () => {
  mockStreakBanner = { day: 4, reward: 125 };
  mockLevelUp = { level: 3, reward: 350 };
  mockSessionUser = { email: "ada@example.com", emailVerified: false };
  mockDismissStreakBanner.mockImplementation(() => { mockStreakBanner = null; });
  mockDismissLevelUp.mockImplementation(() => { mockLevelUp = null; });
  const view = await render(<HomeScreen />);
  const shown = () => ["quest-streak-banner", "level-up-banner", "home-verify"].filter((id) => view.queryByTestId(id));

  expect(shown()).toEqual(["quest-streak-banner"]);
  await press(view, "quest-streak-banner");
  await view.rerender(<HomeScreen />);
  expect(shown()).toEqual(["level-up-banner"]);
  await press(view, "level-up-banner");
  await view.rerender(<HomeScreen />);
  expect(shown()).toEqual(["home-verify"]);
  expect(router.push).not.toHaveBeenCalled();
});

test("keeps the prompt off a verified player's Home, and a signed-out visitor's", async () => {
  expect((await render(<HomeScreen />)).queryByTestId("home-verify")).toBeNull();

  mockSessionUser = null;

  expect((await render(<HomeScreen />)).queryByTestId("home-verify")).toBeNull();
});

for (const testID of ["offline-close", "offline-backdrop"]) {
  test(testID + " dismisses the tray without navigating", async () => {
    const view = await render(<HomeScreen />);
    await press(view, "home-slab-solo");
    await press(view, "home-slab-offline");
    await fireEvent.press(view.getByTestId(testID));
    expect(view.queryByTestId("offline-tray")).toBeNull();
    expect(router.push).not.toHaveBeenCalled();
  });
}

test("restores the selected mode when the picker opens again", async () => {
  const view = await render(<HomeScreen />);
  await press(view, "home-slab-solo");
  await press(view, "home-slab-offline");
  await fireEvent.press(view.getByTestId("offline-wild"));
  await fireEvent.press(view.getByTestId("offline-close"));
  await press(view, "home-slab-offline");
  expect(view.getByTestId("offline-wild").props.accessibilityState.checked).toBe(true);
  expect(mockDisk.get("offline-mode")).toBe("wild");
});

test("leaving Solo keeps the table rotatable until the street regains focus", async () => {
  mockNavigation.setOptions.mockClear();
  mockNavigation.addListener.mockClear();
  const view = await render(<HomeScreen />);
  await press(view, "home-slab-solo");
  const transition = mockNavigation.addListener.mock.calls.find(([event]) => event === "transitionEnd");
  expect(transition).toBeDefined();
  await act(async () => transition![1]({ data: { closing: true } }));
  expect(mockNavigation.setOptions).toHaveBeenLastCalledWith({ orientation: "default" });
  const focus = mockNavigation.addListener.mock.calls.find(([event]) => event === "focus");
  expect(focus).toBeDefined();
  focus![1]();
  expect(mockNavigation.setOptions).toHaveBeenLastCalledWith({ orientation: "portrait" });
});

test("Play Solo remembers the offline table without changing the game settings", async () => {
  mockDisk.set("offline-skin", "unknown");
  const view = await render(<HomeScreen />);
  await press(view, "home-slab-solo");
  await press(view, "home-slab-offline");
  expect(view.getByLabelText("Regular").props.accessibilityState.checked).toBe(true);
  for (const name of ["Pirate Ship", "Hologram", "Winter Pop-Up Book", "Soup of the Day", "Under the Sofa", "Pinball Orbit", "Lily Pad Lounge"]) {
    await fireEvent.press(view.getByLabelText(name));
    expect(view.getByLabelText(name).props.accessibilityState.checked).toBe(true);
    expect(view.getByLabelText("Regular").props.accessibilityState.checked).toBe(false);
  }
  await fireEvent.press(view.getByLabelText("Pirate Ship"));
  await fireEvent.press(view.getByTestId("offline-close"));
  await press(view, "home-slab-offline");
  expect(view.getByLabelText("Pirate Ship").props.accessibilityState.checked).toBe(true);
  expect(mockDisk.get("offline-skin")).toBe("pirate-ship");
  expect(view.getByTestId("offline-normal").props.accessibilityState.checked).toBe(true);
  expect(view.getByTestId("offline-chips-1000").props.accessibilityState.checked).toBe(true);
});

test("the 2D preference stays off until the player enables 3D tables", async () => {
  mockDisk.set("table-3d", "off");
  const view = await render(<HomeScreen />);
  await press(view, "home-slab-solo");
  await press(view, "home-slab-offline");
  expect(view.queryByLabelText("Pirate Ship")).toBeNull();
  expect(view.getByTestId("offline-deal")).toBeOnTheScreen();
  await fireEvent.press(view.getByTestId("offline-enable-3d"));
  expect(view.getByLabelText("Hologram")).toBeOnTheScreen();
  expect(mockDisk.get("table-3d")).toBe("on");
});

test("DEAL defaults to the normal offline route on 1,000 practice chips, and says it is free", async () => {
  fakeTimers();
  const view = await render(<HomeScreen />);
  await press(view, "home-slab-solo");
  await press(view, "home-slab-offline");
  expect(view.getByTestId("offline-chips-1000").props.accessibilityState.checked).toBe(true);
  expect(view.getByLabelText("1,000 practice chips")).toBeTruthy();
  expect(view.getByLabelText("Deal. Free practice game, your coins are not used.")).toBeTruthy();
  expect(view.getByTestId("offline-deal-note")).toHaveTextContent("Everyone gets 1,000 practice chips every hand. Your coins stay in your wallet.");
  await fireEvent.press(view.getByTestId("offline-deal"));
  await act(async () => jest.runAllTimers());
  expect(router.push).toHaveBeenCalledWith({ pathname: "/offline", params: { opening: expect.any(Number), chips: 1_000 } });
});

test("STARTING CHIPS deals the picked stack and remembers it", async () => {
  fakeTimers();
  const view = await render(<HomeScreen />);
  await press(view, "home-slab-solo");
  await press(view, "home-slab-offline");
  await fireEvent.press(view.getByLabelText("2,500 practice chips"));
  expect(view.getByTestId("offline-chips-2500").props.accessibilityState.checked).toBe(true);
  expect(view.getByTestId("offline-chips-1000").props.accessibilityState.checked).toBe(false);
  expect(view.getByTestId("offline-deal-note")).toHaveTextContent("Everyone gets 2,500 practice chips every hand. Your coins stay in your wallet.");
  expect(mockDisk.get("offline-starting-chips")).toBe("2500");

  await fireEvent.press(view.getByTestId("offline-close"));
  await press(view, "home-slab-offline");
  expect(view.getByTestId("offline-chips-2500").props.accessibilityState.checked).toBe(true);
  await fireEvent.press(view.getByTestId("offline-deal"));
  await act(async () => jest.runAllTimers());
  expect(router.push).toHaveBeenCalledWith({ pathname: "/offline", params: { opening: expect.any(Number), chips: 2_500 } });
});

test("KEEP CHIPS deals a table whose stacks carry, and remembers it", async () => {
  fakeTimers();
  const view = await render(<HomeScreen />);
  await press(view, "home-slab-solo");
  await press(view, "home-slab-offline");
  expect(view.getByTestId("offline-chips-reset").props.accessibilityState.checked).toBe(true);
  await fireEvent.press(view.getByLabelText("Keep chips between hands"));
  expect(view.getByTestId("offline-chips-carry").props.accessibilityState.checked).toBe(true);
  expect(view.getByTestId("offline-deal-note")).toHaveTextContent("Everyone gets 1,000 practice chips. Your coins stay in your wallet.");
  expect(mockDisk.get("offline-chips-between-hands")).toBe("carry");

  await fireEvent.press(view.getByTestId("offline-deal"));
  await act(async () => jest.runAllTimers());
  expect(router.push).toHaveBeenCalledWith({ pathname: "/offline", params: { opening: expect.any(Number), chips: 1_000, carry: "1" } });
});

test("a stored pick the picker no longer offers falls back to 1,000", async () => {
  mockDisk.set("offline-starting-chips", "777");
  const view = await render(<HomeScreen />);
  await press(view, "home-slab-solo");
  await press(view, "home-slab-offline");
  expect(view.getByTestId("offline-chips-1000").props.accessibilityState.checked).toBe(true);
});

test("device back dismisses the tray and removes its listener", async () => {
  const remove = jest.fn();
  const listener = jest.spyOn(BackHandler, "addEventListener").mockReturnValue({ remove });
  const view = await render(<HomeScreen />);
  await press(view, "home-slab-solo");
  await press(view, "home-slab-offline");
  const focus = jest.mocked(useFocusEffect).mock.calls.at(-1)?.[0];
  const cleanup = focus?.();
  const onBack = listener.mock.calls[0]?.[1];
  await act(async () => expect(onBack?.({ type: "hardwareBackPress", timeStamp: 0 })).toBe(true));
  expect(view.queryByTestId("offline-tray")).toBeNull();
  if (typeof cleanup === "function") cleanup();
  expect(remove).toHaveBeenCalled();
  listener.mockRestore();
});

test("leaving the Home tab closes the tray", async () => {
  const view = await render(<HomeScreen />);
  const blur = jest.mocked(useFocusEffect).mock.calls[0]?.[0]();
  await press(view, "home-slab-solo");
  await press(view, "home-slab-offline");
  await act(async () => { if (typeof blur === "function") blur(); });
  expect(view.queryByTestId("offline-tray")).toBeNull();
});

test("leaving mid-zoom drops the slab's push", async () => {
  fakeTimers();
  const view = await render(<HomeScreen />);
  const blur = jest.mocked(useFocusEffect).mock.calls[0]?.[0]();
  await press(view, "home-slab-solo");
  await press(view, "home-slab-story");
  await act(async () => { if (typeof blur === "function") blur(); });
  await act(async () => jest.advanceTimersByTime(2000));
  expect(router.push).not.toHaveBeenCalled();
});

test("staying through the zoom still pushes the slab's screen", async () => {
  fakeTimers();
  const view = await render(<HomeScreen />);
  jest.mocked(useFocusEffect).mock.calls[0]?.[0]();
  await press(view, "home-slab-solo");
  await press(view, "home-slab-story");
  await act(async () => jest.advanceTimersByTime(2000));
  expect(router.push).toHaveBeenCalledWith("/story");
});

describe("the ways out", () => {
  beforeEach(() => fakeTimers());

  const wait = (ms: number) => act(async () => jest.advanceTimersByTime(ms));
  /** Home with its street up, and what the router does when Home comes to the front. */
  async function home(live = true) {
    const view = await render(<HomeScreen />);
    const focus = jest.mocked(useFocusEffect).mock.calls[0]![0];
    await act(async () => mockStreet.onLive(live));
    return { view, focus };
  }

  test("Tutorial goes through the door and opens once, however often it is tapped", async () => {
    const { view } = await home();
    await press(view, "home-slab-tutorial");
    expect(mockStreet.entering).toBe(true);
    await press(view, "home-slab-tutorial");
    await press(view, "home-slab-online");
    await press(view, "home-slab-solo");
    expect(view.queryByText("SOLO")).toBeNull();
    await wait(899);
    expect(router.push).not.toHaveBeenCalled();
    await wait(1);
    await press(view, "home-slab-tutorial");
    await wait(5_000);
    expect(jest.mocked(router.push).mock.calls).toEqual([["/tutorial"]]);
  });

  test("Tutorial opens at once without the live street, and a late one starts nothing", async () => {
    const { view } = await home(false);
    await press(view, "home-slab-tutorial");
    expect(router.push).toHaveBeenCalledTimes(1);
    await act(async () => mockStreet.onLive(true));
    await press(view, "home-slab-tutorial");
    await wait(5_000);
    expect(mockStreet.entering).toBe(false);
    expect(jest.mocked(router.push).mock.calls).toEqual([["/tutorial"]]);
  });

  test("losing the street halfway still opens Tutorial once", async () => {
    const { view } = await home();
    await press(view, "home-slab-tutorial");
    await wait(450);
    await act(async () => mockStreet.onLive(false));
    await wait(5_000);
    expect(jest.mocked(router.push).mock.calls).toEqual([["/tutorial"]]);
  });

  test.each([
    ["online", "/online"],
    ["friend", { pathname: "/online", params: { create: "1" } }],
    ["tutorial", "/tutorial"],
  ])("reduced motion opens %s at once, and only once", async (key, href) => {
    mockReduced = true;
    const { view } = await home();
    await press(view, `home-slab-${key}`);
    await press(view, `home-slab-${key}`);
    await wait(5_000);
    expect(jest.mocked(router.push).mock.calls).toEqual([[href]]);
  });

  test.each([
    ["online", "/online"],
    ["friend", { pathname: "/online", params: { create: "1" } }],
  ])("%s rises into the sky and never uses the door", async (key, href) => {
    const { view } = await home();
    await press(view, `home-slab-${key}`);
    expect(mockStreet.entering).toBe(false);
    await wait(1_099);
    expect(router.push).not.toHaveBeenCalled();
    await wait(1);
    expect(jest.mocked(router.push).mock.calls).toEqual([[href]]);
  });

  test("Tutorial's replay in the Solo menu keeps clear of the door", async () => {
    mockDisk.set("tutorial-done", "1");
    const { view } = await home();
    await press(view, "home-slab-solo");
    await press(view, "home-slab-tutorial");
    expect(mockStreet.entering).toBe(false);
    await wait(5_000);
    expect(jest.mocked(router.push).mock.calls).toEqual([["/tutorial"]]);
  });

  test.each([30, 450, 899])("Back %i ms in stays on Home, and Tutorial can be opened again", async (ms) => {
    const listener = jest.spyOn(BackHandler, "addEventListener").mockReturnValue({ remove: jest.fn() });
    const { view } = await home();
    await press(view, "home-slab-tutorial");
    const listen = jest.mocked(useFocusEffect).mock.calls.slice(-3).map(([effect]) => effect);
    // Only the walk listens for Back here: the Solo menu is closed.
    listen.forEach((effect, i) => { if (i === 1) effect(); });
    expect(listener).toHaveBeenCalledTimes(1);
    await wait(ms);
    await act(async () => expect(listener.mock.calls[0]![1]({ type: "hardwareBackPress", timeStamp: 0 })).toBe(true));
    expect(mockStreet.entering).toBe(false);
    await wait(5_000);
    expect(router.push).not.toHaveBeenCalled();

    await press(view, "home-slab-tutorial");
    await wait(900);
    expect(jest.mocked(router.push).mock.calls).toEqual([["/tutorial"]]);
    listener.mockRestore();
  });

  test.each([30, 450, 899])("another tab or a link %i ms in drops Tutorial", async (ms) => {
    const { view, focus } = await home();
    const blur = focus();
    await press(view, "home-slab-tutorial");
    await wait(ms);
    await act(async () => { if (typeof blur === "function") blur(); });
    expect(mockStreet.entering).toBe(false);
    await wait(5_000);
    expect(router.push).not.toHaveBeenCalled();
  });

  test("the door stays open under Tutorial, and Home is ready again on return", async () => {
    const { view, focus } = await home();
    const blur = focus();
    await press(view, "home-slab-tutorial");
    await wait(900);
    await act(async () => { if (typeof blur === "function") blur(); });
    expect(mockStreet.entering).toBe(true);
    await act(async () => { focus(); });
    expect(mockStreet.entering).toBe(false);
    await wait(5_000);
    expect(router.push).toHaveBeenCalledTimes(1);
    await press(view, "home-slab-tutorial");
    await wait(900);
    expect(router.push).toHaveBeenCalledTimes(2);
  });

  test("the Solo menu's Back drops the mode it was opening and keeps the menu", async () => {
    const { view } = await home();
    await press(view, "home-slab-solo");
    await press(view, "home-slab-story");
    await fireEvent.press(view.getByLabelText("Back"));
    await wait(5_000);
    expect(router.push).not.toHaveBeenCalled();
    expect(view.getByText("SOLO")).toBeTruthy();
  });
});
