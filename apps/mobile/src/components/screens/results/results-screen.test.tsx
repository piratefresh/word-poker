import { act, fireEvent, render, within } from "@testing-library/react-native";
import { useFocusEffect } from "expo-router";
import { BackHandler, Dimensions } from "react-native";
import { useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";

import { resultsEntrance } from "@/constants/theme";

import { ResultsActions } from "./results-actions";
import { ResultsScreen } from "./results-screen";
import { snapshotFixture } from "./results-fixtures";

// Exercise Android's in-window pond, including the handoff from its hardware Back listener.
jest.mock("./pond-results-layer", () => jest.requireActual("./pond-results-layer.android"));
jest.mock("expo-router", () => ({ useFocusEffect: jest.fn() }));

// The suite's reanimated mock has no `useReducedMotion` — the library ships it as a TODO —
// and both the tiles and the entrance read it, so the one hook is layered on here. `withTiming`
// is spied on: the entrance's clock is the thing under test, not the animations it starts.
jest.mock("react-native-reanimated", () => {
  const mock = jest.requireActual<Record<string, unknown>>("react-native-reanimated/mock");
  return {
    ...mock,
    useReducedMotion: jest.fn(() => false),
    withTiming: jest.fn(mock.withTiming as (...args: unknown[]) => unknown),
  };
});

// `useSafeAreaInsets` throws without a provider, and the shipped provider needs native views.
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual<{ default: unknown }>("react-native-safe-area-context/jest/mock").default,
);

// The rating card is its own surface with its own tests; the screen under test only has to
// place it, and its POST must never run from a test that is not about it.
jest.mock("./results-rating", () => ({
  sendResultsRating: jest.fn(async () => ({ id: "rating-1" })),
  RATING_TAGS: ["Gameplay", "Scoring", "Pacing", "Visuals", "Bug", "Suggestion"],
  RATING_NOTE_MAX: 500,
}));

// The provider is its own surface with its own tests; this one only has to draw whatever
// claim outcomes it holds, and the real module pulls in Better Auth's client, which Jest
// cannot parse.
let mockClaimOutcomes: Record<string, unknown> = {};
jest.mock("@/lib/quests/quests-provider", () => ({
  useQuests: () => ({ claimOutcomes: mockClaimOutcomes }),
}));

const reduced = jest.mocked(useReducedMotion);
const timing = jest.mocked(withTiming);

beforeEach(() => {
  mockClaimOutcomes = {};
});

beforeEach(() => {
  reduced.mockReturnValue(false);
  timing.mockClear();
});

/** The surface, over a fixture hand, with the two exits counted. */
async function renderResults(snapshot = snapshotFixture(), handToken?: string) {
  const onDeal = jest.fn();
  const onExit = jest.fn();

  const report = handToken === undefined ? null : { handToken, baselineXp: 0 };
  const view = await render(<ResultsScreen onDeal={onDeal} onExit={onExit} report={report} snapshot={snapshot} />);
  return { view, onDeal, onExit, snapshot };
}

describe("<ResultsScreen />", () => {
  test("keeps the frozen outcome through rotation and a fallback without restarting the hand", async () => {
    const original = Dimensions.get("window");
    const portrait = { ...original, width: 390, height: 844 };
    const landscape = { ...original, width: 844, height: 390 };
    const onShown = jest.fn();
    const loss = snapshotFixture();
    const win = snapshotFixture({
      hand: 19,
      seats: loss.seats.map((seat) => ({ ...seat, takesPot: seat.isYou })),
    });
    const common = { onDeal: jest.fn(), onExit: jest.fn(), onShown };
    Dimensions.set({ window: portrait, screen: portrait });
    try {
      const view = await render(<ResultsScreen {...common} skin="pirate-ship" snapshot={loss} />);
      const hidden = { includeHiddenElements: true };
      expect(view.getByTestId("results-art-pirate-ship-portrait-loss", hidden)).toBeOnTheScreen();
      expect(view.queryByTestId("results-felt", hidden)).toBeNull();
      await view.rerender(<ResultsScreen {...common} skin="pirate-ship" snapshot={win} />);
      await act(() => Dimensions.set({ window: landscape, screen: landscape }));
      expect(view.getByTestId("results-art-pirate-ship-landscape-loss", hidden)).toBeOnTheScreen();
      await view.rerender(<ResultsScreen {...common} snapshot={win} />);
      expect(view.getByTestId("results-felt", hidden)).toBeOnTheScreen();
      expect(view.getByText("HAND #18 · RESULTS")).toBeOnTheScreen();
      expect(onShown).toHaveBeenCalledTimes(1);
    } finally {
      await act(() => Dimensions.set({ window: original, screen: original }));
    }
  });

  test.each(["regular", "soup-of-the-day"] as const)("%s shows the settled scene behind the scores", async (skin) => {
    const view = await render(
      <ResultsScreen onDeal={jest.fn()} onExit={jest.fn()} skin={skin} snapshot={snapshotFixture()} />,
    );
    expect(view.queryByTestId("results-felt", { includeHiddenElements: true })).toBeNull();
    expect(view.getByTestId("results-surface")).toHaveStyle({ backgroundColor: "transparent" });
    expect(view.getByTestId("results-deal")).toBeOnTheScreen();
  });

  test.each(["hologram-table", "winter-pop-up-book", "under-the-sofa"] as const)(
    "chooses %s win art when the local player takes a pot",
    async (skin) => {
      const hand = snapshotFixture();
      const snapshot = { ...hand, seats: hand.seats.map((seat) => ({ ...seat, takesPot: seat.isYou })) };
      const view = await render(
        <ResultsScreen onDeal={jest.fn()} onExit={jest.fn()} skin={skin} snapshot={snapshot} />,
      );
      const art = new RegExp(`^results-art-${skin}-(portrait|landscape)-win$`);
      expect(view.getByTestId(art, { includeHiddenElements: true })).toBeOnTheScreen();
    },
  );

  test("Android Back leaves the pond and stops handling presses after Results loses focus", async () => {
    const onExit = jest.fn();
    const remove = jest.fn();
    const listener = jest.spyOn(BackHandler, "addEventListener").mockReturnValue({ remove });
    try {
      const view = await render(
        <ResultsScreen onDeal={jest.fn()} onExit={onExit} skin="lily-pad-lounge" snapshot={snapshotFixture()} />,
      );
      expect(view.getByTestId("results-modal").props.accessibilityViewIsModal).toBe(true);
      const cleanup = jest.mocked(useFocusEffect).mock.calls.at(-1)?.[0]();
      const back = listener.mock.calls.at(-1)?.[1];
      expect(back?.({ type: "hardwareBackPress", timeStamp: 0 })).toBe(true);
      expect(onExit).toHaveBeenCalledTimes(1);
      if (typeof cleanup === "function") cleanup();
      expect(remove).toHaveBeenCalledTimes(1);
    } finally {
      listener.mockRestore();
    }
  });

  test("Lily Pad keeps each seat and the deal controls through rotation with reduced motion", async () => {
    reduced.mockReturnValue(true);
    const original = Dimensions.get("window");
    const snapshot = snapshotFixture();
    const onShown = jest.fn();
    const onDeal = jest.fn();
    const onSitOut = jest.fn();
    try {
      const view = await render(
        <ResultsScreen
          nextHand={{ at: null, sitOutNext: false, onSitOut }}
          onDeal={onDeal}
          onExit={jest.fn()}
          onShown={onShown}
          skin="lily-pad-lounge"
          snapshot={snapshot}
        />,
      );
      for (const [width, height] of [[320, 568], [844, 390]]) {
        const window = { ...original, width, height };
        await act(() => Dimensions.set({ window, screen: window }));
        const board = within(view.getByTestId("results-table"));
        for (const seat of snapshot.seats) {
          expect(board.getByTestId(`result-card-${seat.playerId}`)).toBeVisible();
        }
        const scroll = within(view.getByTestId("results-scroll"));
        expect(view.getAllByTestId("results-summary")).toHaveLength(1);
        expect(Boolean(scroll.queryByTestId("results-summary"))).toBe(width < height);
        expect(scroll.queryByTestId("results-deal")).toBeNull();
        expect(view.getByTestId("results-deal")).toBeEnabled();
      }
      expect(onShown).toHaveBeenCalledTimes(1);
      await fireEvent.press(view.getByTestId("action-sit-out"));
      expect(onSitOut).toHaveBeenCalledWith(true);
      await fireEvent.press(view.getByTestId("results-deal"));
      expect(onDeal).toHaveBeenCalledTimes(1);
    } finally {
      await act(() => Dimensions.set({ window: original, screen: original }));
    }
  });

  test("losing the pond restores the opaque felt without restarting the hand or its countdown", async () => {
    const onShown = jest.fn();
    const props = { onShown, onDeal: jest.fn(), onExit: jest.fn() };
    const view = await render(
      <ResultsScreen {...props} skin="lily-pad-lounge" snapshot={snapshotFixture()} />,
    );
    expect(view.getByTestId("results-surface")).toHaveStyle({ backgroundColor: "transparent" });
    expect(view.queryByTestId("results-felt")).toBeNull();
    await view.rerender(<ResultsScreen {...props} snapshot={snapshotFixture({ hand: 19 })} />);
    expect(view.getByTestId("results-felt")).toBeOnTheScreen();
    expect(view.getByText("HAND #18 · RESULTS")).toBeOnTheScreen();
    expect(onShown).toHaveBeenCalledTimes(1);
  });

  test("freezes the hand it was opened on", async () => {
    const { view } = await renderResults();

    // The table deals behind the surface: the adapter hands over a different hand's numbers.
    const next = snapshotFixture({ hand: 19, pot: 240 });
    await view.rerender(
      <ResultsScreen onDeal={jest.fn()} onExit={jest.fn()} snapshot={next} />,
    );

    // Nothing on screen follows it: the caption and the pot are the frozen hand's.
    expect(view.getByText("HAND #18 · RESULTS")).toBeOnTheScreen();
    // The pot sits inside the headline's one accessibility node, so it is hidden from the tree
    // by design — the query has to say so.
    expect(view.getAllByText("$80", { includeHiddenElements: true }).length).toBeGreaterThan(0);
    expect(view.queryByText("HAND #19 · RESULTS")).toBeNull();
    expect(view.queryByText("$240", { includeHiddenElements: true })).toBeNull();
  });

  test("missing Results art restores the stitched felt without opening a second Results screen", async () => {
    const onShown = jest.fn();
    const view = await render(
      <ResultsScreen onDeal={jest.fn()} onExit={jest.fn()} onShown={onShown} skin="winter-pop-up-book" snapshot={snapshotFixture()} />,
    );
    const hidden = { includeHiddenElements: true };
    await fireEvent(view.getByTestId(/^results-art-winter-pop-up-book-/, hidden), "error", {
      nativeEvent: { error: "Missing image" },
    });
    expect(view.getByTestId("results-felt", hidden)).toBeOnTheScreen();
    expect(view.getByTestId("results-deal")).toBeOnTheScreen();
    expect(onShown).toHaveBeenCalledTimes(1);
  });

  test("seats every player at the table, however few were dealt in", async () => {
    const [ellis, mira, guest] = snapshotFixture().seats;
    const headsUp = [ellis, { ...guest, seatIndex: 0 }];
    const threeHanded = [ellis, mira, guest];

    for (const seats of [headsUp, threeHanded, snapshotFixture().seats]) {
      const { view } = await renderResults(snapshotFixture({ seats }));
      for (const seat of seats) {
        expect(view.getByTestId(`result-card-${seat.playerId}`)).toBeOnTheScreen();
      }
    }
  });

  test("runs the entrance off one clock, started once", async () => {
    /** The sequence's own clock, told apart from the tiles' own flips and lifts. */
    const clockStarts = () =>
      timing.mock.calls.filter(
        ([, config]) =>
          (config as { duration?: number } | undefined)?.duration === resultsEntrance.total,
      ).length;

    const { view } = await renderResults();

    expect(clockStarts()).toBe(1);

    // A re-render is not a re-entry: the beats that have already run do not start again.
    await view.rerender(
      <ResultsScreen onDeal={jest.fn()} onExit={jest.fn()} snapshot={snapshotFixture()} />,
    );

    expect(clockStarts()).toBe(1);
  });

  test("leaves for the next hand from the results' own primary", async () => {
    const { view, onDeal } = await renderResults();

    await fireEvent.press(view.getByTestId("results-deal"));

    expect(onDeal).toHaveBeenCalledTimes(1);
  });

  test("leaves the table from Main menu, and from Android's back", async () => {
    const { view, onExit } = await renderResults();

    const menu = view.getByRole("button", { name: "Main menu" });
    expect(menu).toBe(view.getByTestId("results-main-menu"));
    await fireEvent.press(menu);
    expect(onExit).toHaveBeenCalledTimes(1);

    // The Modal's own close request is what the platform's back gesture reaches: the same exit,
    // so a hand that has paid out is never re-entered by backing into it.
    await fireEvent(view.getByTestId("results-modal"), "requestClose");
    expect(onExit).toHaveBeenCalledTimes(2);
  });

  test("shows a chip per quest this hand completed, and none from an earlier hand", async () => {
    mockClaimOutcomes = {
      hand1: { status: "confirmed", xp: 37, level: 1, completed: ["win-word-3"] },
      hand2: { status: "confirmed", xp: 74, level: 1, completed: [] },
    };
    for (const token of [undefined, "hand2", "unanswered"]) {
      const { view } = await renderResults(snapshotFixture(), token);
      expect(view.queryByTestId("quest-completions")).toBeNull();
      await view.unmount();
    }

    const withCompletion = await renderResults(snapshotFixture(), "hand1");
    expect(withCompletion.view.getByTestId("quest-complete-win-word-3")).toHaveTextContent(
      "★ TRIPLE THREAT · +75",
    );
  });

  test("goes quiet under Reduce Motion: final values, live primary", async () => {
    reduced.mockReturnValue(true);
    const { view, onDeal } = await renderResults();

    // The sequence never runs: the clock is where it would have ended, so the pot is already
    // the exact amount and the primary is live on the first frame. No beat is started at all.
    const started = timing.mock.calls.map(([, config]) => config);
    expect(started).not.toContainEqual(
      expect.objectContaining({ duration: resultsEntrance.total }),
    );
    expect(view.getAllByText("$80", { includeHiddenElements: true }).length).toBeGreaterThan(0);

    await fireEvent.press(view.getByTestId("results-deal"));
    expect(onDeal).toHaveBeenCalledTimes(1);
  });
});

describe("<ResultsActions />", () => {
  test("keeps Sit Out separate from the deal button as the countdown starts", async () => {
    jest.useFakeTimers();
    try {
      reduced.mockReturnValue(true);
      const onDeal = jest.fn();
      const onSitOut = jest.fn();
      const view = await render(
        <ResultsScreen
          nextHand={{ at: Date.now() + 4_000, sitOutNext: false, onSitOut }}
          onDeal={onDeal}
          onExit={jest.fn()}
          snapshot={snapshotFixture()}
        />,
      );
      const deal = view.getByRole("button", { name: "Deal another hand" });
      expect(deal).toHaveTextContent("DEAL ANOTHER");
      await act(() => { jest.advanceTimersByTime(1_000); });
      expect(deal).toHaveTextContent("NEXT HAND IN 3");
      expect(deal).toHaveAccessibleName("NEXT HAND IN 3. Deal now");
      await fireEvent.press(view.getByTestId("action-sit-out"));
      expect(onSitOut).toHaveBeenCalledWith(true);
      expect(onDeal).not.toHaveBeenCalled();
      await fireEvent.press(deal);
      expect(onDeal).toHaveBeenCalledTimes(1);
      await view.unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  test("updates the replay count while keeping the scoreboard frozen", async () => {
    const snapshot = snapshotFixture({ pot: 80 });
    const onDeal = jest.fn();
    const view = await render(<ResultsScreen snapshot={snapshot} onDeal={onDeal} onExit={jest.fn()} replay={{ requested: 0, total: 4 }} />);
    expect(view.getByTestId("results-deal")).toHaveTextContent("PLAY ANOTHER 0/4");
    await view.rerender(<ResultsScreen snapshot={snapshotFixture({ pot: 240 })} onDeal={onDeal} onExit={jest.fn()} replay={{ requested: 1, total: 4 }} />);
    expect(view.getByTestId("results-deal")).toHaveTextContent("PLAY ANOTHER 1/4");
    expect(view.getByTestId("results-deal").props.accessibilityLabel).toContain("1 of 4 players");
    expect(view.queryByText("$240", { includeHiddenElements: true })).toBeNull();
    await fireEvent.press(view.getByTestId("results-deal"));
    expect(onDeal).toHaveBeenCalledTimes(1);
  });

  /** The row on its own, so the gate can be held on either side of the sequence settling. */
  async function renderActions(ready: boolean) {
    const onDeal = jest.fn();
    function Actions() {
      return <ResultsActions clock={useSharedValue(1)} onDeal={onDeal} onExit={jest.fn()} ready={ready} />;
    }
    const view = await render(<Actions />);
    return { view, onDeal };
  }

  test("is inert until the sequence settles, then deals exactly once", async () => {
    const waiting = await renderActions(false);
    await fireEvent.press(waiting.view.getByTestId("results-deal"));
    await fireEvent.press(waiting.view.getByTestId("results-deal"));

    // A disabled control is a fact about the screen: the press never reaches the handler.
    expect(waiting.onDeal).not.toHaveBeenCalled();
    expect(waiting.view.getByTestId("results-deal").props.accessibilityState).toMatchObject({
      disabled: true,
    });

    // Once the clock settles the same press is the deal — and the surface it lives on is gone
    // by the time a second tap could land (the host unmounts it with the next hand).
    const live = await renderActions(true);
    await fireEvent.press(live.view.getByTestId("results-deal"));
    expect(live.onDeal).toHaveBeenCalledTimes(1);
    expect(live.view.getByTestId("results-deal").props.accessibilityState).toMatchObject({
      disabled: false,
    });
  });
});
