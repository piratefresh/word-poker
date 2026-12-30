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

// The coordinator leaves the online table first, which loads Colyseus; these tests only need the call.
jest.mock("@/auth/client/social-sign-in", () => ({ SOCIAL_PROVIDERS: [], linkSocial: jest.fn() }));

jest.mock("@/auth/client/session-coordinator", () => ({
  changeSession: (change: () => Promise<unknown>) => change(),
  setAutoRestore: jest.fn(async () => {}),
}));

let mockReduced = false;
jest.mock("@/components/hud/use-reduce-motion", () => ({ useReduceMotion: () => mockReduced }));

let mockStreet: { entering: boolean; onLive: (live: boolean) => void };
jest.mock("./street-scene", () => ({
  StreetScene: (props: typeof mockStreet) => {
    mockStreet = props;
    return null;
  },
}));

let mockRequestedOffline: string | undefined;
jest.mock("expo-router", () => ({ router: { push: jest.fn(), setParams: jest.fn() }, useFocusEffect: jest.fn(),
  useLocalSearchParams: () => ({ offline: mockRequestedOffline }),
  usePathname: () => "/",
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

const saved = process.env.EXPO_PUBLIC_COIN_STORE;

beforeEach(() => {
  mockReduced = false;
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
  jest.useFakeTimers();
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
  jest.useRealTimers();
});

afterEach(() => {
  if (saved === undefined) delete process.env.EXPO_PUBLIC_COIN_STORE;
  else process.env.EXPO_PUBLIC_COIN_STORE = saved;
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
    expect(view.getByText(label)).toHaveStyle({ color: "#3a2410" });
  }
});

test("rises into the sky, then opens the lobby", async () => {
  jest.useFakeTimers();
  const view = await render(<HomeScreen />);

  await press(view, "home-slab-online");
  expect(router.push).not.toHaveBeenCalled();

  await act(async () => jest.runAllTimers());
  expect(router.push).toHaveBeenCalledWith("/online");
  jest.useRealTimers();
});

test("the Story slab opens the chapter map", async () => {
  jest.useFakeTimers();
  const view = await render(<HomeScreen />);

  await press(view, "home-slab-solo");
  await fireEvent.press(view.getByTestId("home-slab-story"));
  await act(async () => jest.runAllTimers());
  expect(router.push).toHaveBeenCalledWith("/story");
  jest.useRealTimers();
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
  await fireEvent.press(view.getByTestId("home-slab-offline"));
  expect(view.getByTestId("offline-wild")).toBeTruthy();
  expect(router.push).not.toHaveBeenCalled();
});

test("opens Offline's choices, and Wild Power starts a wild table", async () => {
  jest.useFakeTimers();
  const view = await render(<HomeScreen />);
  expect(view.queryByTestId("offline-wild")).toBeNull();

  await press(view, "home-slab-solo");
  await fireEvent.press(view.getByTestId("home-slab-offline"));
  expect(view.getByTestId("offline-normal").props.accessibilityState.checked).toBe(true);
  await fireEvent.press(view.getByTestId("offline-wild"));
  expect(view.getByTestId("offline-normal").props.accessibilityState.checked).toBe(false);
  expect(view.getByTestId("offline-wild").props.accessibilityState.checked).toBe(true);
  expect(router.push).not.toHaveBeenCalled();
  await fireEvent.press(view.getByTestId("offline-deal"));
  await act(async () => jest.runAllTimers());

  expect(router.push).toHaveBeenCalledWith({ pathname: "/offline", params: { powers: "wild", chips: 1_000 } });
  jest.useRealTimers();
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

  // The link returns to the app on a device (jest-expo runs the iOS platform); the web build
  // sends it to this origin's root instead.
  expect(authClient.sendVerificationEmail).toHaveBeenCalledWith({
    email: "ada@example.com",
    callbackURL: "wordpoker://",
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
    await fireEvent.press(view.getByTestId("home-slab-offline"));
    await fireEvent.press(view.getByTestId(testID));
    expect(view.queryByTestId("offline-tray")).toBeNull();
    expect(router.push).not.toHaveBeenCalled();
  });
}

test("restores the selected mode when the picker opens again", async () => {
  const view = await render(<HomeScreen />);
  await press(view, "home-slab-solo");
  await fireEvent.press(view.getByTestId("home-slab-offline"));
  await fireEvent.press(view.getByTestId("offline-wild"));
  await fireEvent.press(view.getByTestId("offline-close"));
  await fireEvent.press(view.getByTestId("home-slab-offline"));
  expect(view.getByTestId("offline-wild").props.accessibilityState.checked).toBe(true);
  expect(mockDisk.get("offline-mode")).toBe("wild");
});

test("Play Solo remembers the offline table without changing the game settings", async () => {
  mockDisk.set("offline-skin", "unknown");
  const view = await render(<HomeScreen />);
  await press(view, "home-slab-solo");
  await fireEvent.press(view.getByTestId("home-slab-offline"));
  expect(view.getByLabelText("Regular").props.accessibilityState.checked).toBe(true);
  for (const name of ["Pirate Ship", "Hologram", "Winter Pop-Up Book", "Soup of the Day", "Under the Sofa"]) {
    await fireEvent.press(view.getByLabelText(name));
    expect(view.getByLabelText(name).props.accessibilityState.checked).toBe(true);
    expect(view.getByLabelText("Regular").props.accessibilityState.checked).toBe(false);
  }
  await fireEvent.press(view.getByLabelText("Pirate Ship"));
  await fireEvent.press(view.getByTestId("offline-close"));
  await fireEvent.press(view.getByTestId("home-slab-offline"));
  expect(view.getByLabelText("Pirate Ship").props.accessibilityState.checked).toBe(true);
  expect(mockDisk.get("offline-skin")).toBe("pirate-ship");
  expect(view.getByTestId("offline-normal").props.accessibilityState.checked).toBe(true);
  expect(view.getByTestId("offline-chips-1000").props.accessibilityState.checked).toBe(true);
});

test("the 2D preference stays off until the player enables 3D tables", async () => {
  mockDisk.set("table-3d", "off");
  const view = await render(<HomeScreen />);
  await press(view, "home-slab-solo");
  await fireEvent.press(view.getByTestId("home-slab-offline"));
  expect(view.queryByLabelText("Pirate Ship")).toBeNull();
  expect(view.getByTestId("offline-deal")).toBeOnTheScreen();
  await fireEvent.press(view.getByTestId("offline-enable-3d"));
  expect(view.getByLabelText("Hologram")).toBeOnTheScreen();
  expect(mockDisk.get("table-3d")).toBe("on");
});

test("DEAL defaults to the normal offline route on 1,000 practice chips, and says it is free", async () => {
  jest.useFakeTimers();
  const view = await render(<HomeScreen />);
  await press(view, "home-slab-solo");
  await fireEvent.press(view.getByTestId("home-slab-offline"));
  expect(view.getByTestId("offline-chips-1000").props.accessibilityState.checked).toBe(true);
  expect(view.getByLabelText("1,000 practice chips")).toBeTruthy();
  expect(view.getByLabelText("Deal. Free practice game, your coins are not used.")).toBeTruthy();
  expect(view.getByTestId("offline-deal-note")).toHaveTextContent("Everyone gets 1,000 practice chips every hand. Your coins stay in your wallet.");
  await fireEvent.press(view.getByTestId("offline-deal"));
  await act(async () => jest.runAllTimers());
  expect(router.push).toHaveBeenCalledWith({ pathname: "/offline", params: { chips: 1_000 } });
  jest.useRealTimers();
});

test("STARTING CHIPS deals the picked stack and remembers it", async () => {
  jest.useFakeTimers();
  const view = await render(<HomeScreen />);
  await press(view, "home-slab-solo");
  await fireEvent.press(view.getByTestId("home-slab-offline"));
  await fireEvent.press(view.getByLabelText("2,500 practice chips"));
  expect(view.getByTestId("offline-chips-2500").props.accessibilityState.checked).toBe(true);
  expect(view.getByTestId("offline-chips-1000").props.accessibilityState.checked).toBe(false);
  expect(view.getByTestId("offline-deal-note")).toHaveTextContent("Everyone gets 2,500 practice chips every hand. Your coins stay in your wallet.");
  expect(mockDisk.get("offline-starting-chips")).toBe("2500");

  await fireEvent.press(view.getByTestId("offline-close"));
  await fireEvent.press(view.getByTestId("home-slab-offline"));
  expect(view.getByTestId("offline-chips-2500").props.accessibilityState.checked).toBe(true);
  await fireEvent.press(view.getByTestId("offline-deal"));
  await act(async () => jest.runAllTimers());
  expect(router.push).toHaveBeenCalledWith({ pathname: "/offline", params: { chips: 2_500 } });
  jest.useRealTimers();
});

test("KEEP CHIPS deals a table whose stacks carry, and remembers it", async () => {
  jest.useFakeTimers();
  const view = await render(<HomeScreen />);
  await press(view, "home-slab-solo");
  await fireEvent.press(view.getByTestId("home-slab-offline"));
  expect(view.getByTestId("offline-chips-reset").props.accessibilityState.checked).toBe(true);
  await fireEvent.press(view.getByLabelText("Keep chips between hands"));
  expect(view.getByTestId("offline-chips-carry").props.accessibilityState.checked).toBe(true);
  expect(view.getByTestId("offline-deal-note")).toHaveTextContent("Everyone gets 1,000 practice chips. Your coins stay in your wallet.");
  expect(mockDisk.get("offline-chips-between-hands")).toBe("carry");

  await fireEvent.press(view.getByTestId("offline-deal"));
  await act(async () => jest.runAllTimers());
  expect(router.push).toHaveBeenCalledWith({ pathname: "/offline", params: { chips: 1_000, carry: "1" } });
  jest.useRealTimers();
});

test("a stored pick the picker no longer offers falls back to 1,000", async () => {
  mockDisk.set("offline-starting-chips", "777");
  const view = await render(<HomeScreen />);
  await press(view, "home-slab-solo");
  await fireEvent.press(view.getByTestId("home-slab-offline"));
  expect(view.getByTestId("offline-chips-1000").props.accessibilityState.checked).toBe(true);
});

test("device back dismisses the tray and removes its listener", async () => {
  const remove = jest.fn();
  const listener = jest.spyOn(BackHandler, "addEventListener").mockReturnValue({ remove });
  const view = await render(<HomeScreen />);
  await press(view, "home-slab-solo");
  await fireEvent.press(view.getByTestId("home-slab-offline"));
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
  await fireEvent.press(view.getByTestId("home-slab-offline"));
  await act(async () => { if (typeof blur === "function") blur(); });
  expect(view.queryByTestId("offline-tray")).toBeNull();
});

test("leaving mid-zoom drops the slab's push", async () => {
  jest.useFakeTimers();
  const view = await render(<HomeScreen />);
  const blur = jest.mocked(useFocusEffect).mock.calls[0]?.[0]();
  await press(view, "home-slab-solo");
  await fireEvent.press(view.getByTestId("home-slab-story"));
  await act(async () => { if (typeof blur === "function") blur(); });
  await act(async () => jest.advanceTimersByTime(2000));
  expect(router.push).not.toHaveBeenCalled();
  jest.useRealTimers();
});

test("staying through the zoom still pushes the slab's screen", async () => {
  jest.useFakeTimers();
  const view = await render(<HomeScreen />);
  jest.mocked(useFocusEffect).mock.calls[0]?.[0]();
  await press(view, "home-slab-solo");
  await fireEvent.press(view.getByTestId("home-slab-story"));
  await act(async () => jest.advanceTimersByTime(2000));
  expect(router.push).toHaveBeenCalledWith("/story");
  jest.useRealTimers();
});

describe("the ways out", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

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
    await fireEvent.press(view.getByTestId("home-slab-tutorial"));
    expect(mockStreet.entering).toBe(false);
    await wait(5_000);
    expect(jest.mocked(router.push).mock.calls).toEqual([["/tutorial"]]);
  });

  test.each([30, 450, 899])("Back %i ms in stays on Home, and Tutorial can be opened again", async (ms) => {
    const listener = jest.spyOn(BackHandler, "addEventListener").mockReturnValue({ remove: jest.fn() });
    const { view } = await home();
    await press(view, "home-slab-tutorial");
    const listen = jest.mocked(useFocusEffect).mock.calls.slice(-4).map(([effect]) => effect);
    // Only the walk listens for Back here: the Solo menu is closed.
    listen.forEach((effect, i) => { if (i === 2) effect(); });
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
    await fireEvent.press(view.getByTestId("home-slab-story"));
    await fireEvent.press(view.getByLabelText("Back"));
    await wait(5_000);
    expect(router.push).not.toHaveBeenCalled();
    expect(view.getByText("SOLO")).toBeTruthy();
  });
});
