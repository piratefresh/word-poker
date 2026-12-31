import { act, render } from "@testing-library/react-native";
import type { ComponentProps } from "react";
import { Text, View } from "react-native";

import type TableCanvas from "./table-canvas";
import { TableScene } from "./table-scene";

jest.mock("@/components/screens/game/backdrop/use-scene-available",()=>({ useSceneAvailable:()=>true }));
jest.unmock("./table-scene");
// The native canvas runs in a second React root. Drive its readiness and loss callbacks here.
jest.mock("react", () => ({
  ...jest.requireActual("react"),
  lazy: () => (props: object) => jest.requireMock("./table-canvas").default(props),
}));
let mockCanvas: ComponentProps<typeof TableCanvas> | null;
jest.mock("./table-canvas", () => ({
  default: (props: NonNullable<typeof mockCanvas>) => {
    mockCanvas = props;
    return null;
  },
}));
let mockEnabled = true;
let mockSound = true;
let mockJug = true;
let mockReduced = false;
jest.mock("@/features/table/table-preferences", () => ({
  get SHOW_REGULAR_JUG() { return mockJug; },
  useTablePreference: (key: string) => [key === "table-3d" ? mockEnabled : mockSound],
}));
jest.mock("@/components/hud/use-reduce-motion", () => ({ useReduceMotion: () => mockReduced }));
jest.mock("@/motion", () => ({ useLoopsEnabled: () => true }));

function scene(over: Partial<ComponentProps<typeof TableScene>> = {}) {
  return (
    <TableScene
      fallback={<View testID="original-table" />}
      game={{ handId: "one", phase: "river" }}
      height={844}
      sittingOut={false}
      width={390}
      won={false}
      {...over}
    />
  );
}
const payout = {
  game: { handId: "one", phase: "payout" },
  won: true,
  winOverlay: <View testID="results" />,
} as const;
const hidden = { includeHiddenElements: true };

beforeEach(() => {
  mockCanvas = null;
  mockEnabled = mockSound = mockJug = true;
  mockReduced = false;
});

test("covers loading, pauses for a restored snapshot and holds the local win only once", async () => {
  const view = await render(scene());
  expect(view.getByTestId("regular-table-still", hidden)).toBeOnTheScreen();
  await act(async () => mockCanvas!.onReady());
  expect(view.queryByTestId("regular-table-still", hidden)).toBeNull();
  await view.rerender(scene({ reconnecting: true }));
  expect(mockCanvas?.animate).toBe(false);
  await view.rerender(scene({
    game: { handId: "one", phase: "river", wordSubmission: { status: "confirmed" } },
    width: 844, height: 390,
  }));
  expect(mockCanvas).toMatchObject({ stage: "final", animate: true, width: 844 });
  await view.rerender(scene(payout));
  expect(view.queryByTestId("results")).toBeNull();
  expect(mockCanvas?.toast).toBe(true);
  await act(async () => mockCanvas!.onToastEnd());
  await view.rerender(scene({ ...payout, width: 390, height: 844 }));
  expect(mockCanvas?.toast).toBe(false);
  expect(view.getByTestId("results")).toBeOnTheScreen();
});

test("the hearth respects motion settings without jug audio or a delay at payout", async () => {
  mockJug = false;
  const view = await render(scene());
  await act(async () => mockCanvas!.onReady());
  expect(view.queryByTestId("original-table", hidden)).toBeNull();
  expect(mockCanvas).toMatchObject({ skin: "regular", animate: true, sound: false });
  await view.rerender(scene({ reconnecting: true }));
  expect(mockCanvas?.animate).toBe(false);
  mockReduced = true;
  await view.rerender(scene());
  expect(mockCanvas?.animate).toBe(false);
  mockReduced = false;
  await view.rerender(scene());
  expect(mockCanvas?.animate).toBe(true);
  await view.rerender(scene(payout));
  expect(mockCanvas).toMatchObject({ animate: false, toast: false });
  expect(view.getByTestId("results")).toBeOnTheScreen();
  mockReduced = true;
  await view.rerender(scene(payout));
  expect(mockCanvas?.toast).toBe(false);
  mockReduced = false;
  await view.rerender(scene({ skin: "pirate-ship" }));
  expect(mockCanvas?.animate).toBe(true);
});

test("a practice skin follows Raise and sitting out without loading jug audio", async () => {
  const view = await render(scene({ skin: "hologram-table" }));
  expect(view.getByTestId("original-table", hidden)).toBeOnTheScreen();
  await act(async () => mockCanvas!.onReady());
  expect(mockCanvas).toMatchObject({ skin: "hologram-table", sound: false, raiseOpen: false });
  await view.rerender(scene({ skin: "hologram-table", raiseOpen: true }));
  expect(mockCanvas?.raiseOpen).toBe(true);
  await view.rerender(scene({ skin: "hologram-table", sittingOut: true }));
  expect(mockCanvas).toMatchObject({ sittingOut: true, raiseOpen: false });
});

test("Pinball plays behind Continue and keeps a still on graphics loss", async () => {
  const skin = "pinball-orbit";
  const view = await render(scene({ skin }));
  expect(view.getByTestId("pinball-poster", hidden)).toBeOnTheScreen();
  await act(async () => mockCanvas!.onReady());
  expect(view.queryByTestId("pinball-poster", hidden)).toBeNull();
  await view.rerender(scene({ ...payout, skin }));
  expect(mockCanvas).toMatchObject({ animate: true, toast: true, skin });
  expect(view.getByTestId("results")).toBeOnTheScreen();
  mockReduced = true;
  await view.rerender(scene({ ...payout, skin }));
  expect(mockCanvas).toMatchObject({ animate: false, toast: true });
  await act(async () => mockCanvas!.onFail());
  expect(view.getByTestId("pinball-poster", hidden)).toBeOnTheScreen();
  expect(view.getByTestId("results")).toBeOnTheScreen();
});

test("reduced motion holds the pond still without delaying results for the lotus", async () => {
  mockReduced = true;
  const view = await render(scene({ skin: "lily-pad-lounge" }));
  await act(async () => mockCanvas!.onReady());
  expect(mockCanvas).toMatchObject({ reduced: true, animate: false, sound: false });
  await view.rerender(scene({ ...payout, skin: "lily-pad-lounge" }));
  expect(view.getByTestId("results")).toBeOnTheScreen();
});

test("Results can show the swimming pond only while its canvas is ready", async () => {
  const renderResults = (skin?: string) => <View testID={skin ?? "felt"} />;
  const hand = scene({ ...payout, skin: "lily-pad-lounge", won: false, renderResults });
  const view = await render(hand);
  expect(view.getByTestId("felt")).toBeOnTheScreen();
  await act(async () => mockCanvas!.onReady());
  expect(view.getByTestId("lily-pad-lounge")).toBeOnTheScreen();
  expect(mockCanvas).toMatchObject({ animate: true, results: true, toast: false });
  expect(view.queryByTestId("results")).toBeNull();
  await act(async () => mockCanvas!.onFail());
  expect(view.getByTestId("felt")).toBeOnTheScreen();
  expect(view.queryByTestId("lily-pad-lounge")).toBeNull();
});

test("Results keeps one settled scene, falls back on GPU loss and never waits for a toast", async () => {
  const renderResults = (skin?: string) => <Text testID="scoreboard">{skin ?? "flat"}</Text>;
  const view = await render(scene({ skin: "pirate-ship" }));
  await act(async () => mockCanvas!.onReady());
  const result = { ...payout, skin: "pirate-ship", renderResults } as const;
  await view.rerender(scene(result));
  expect(view.getByTestId("scoreboard")).toHaveTextContent("pirate-ship");
  expect(view.queryByTestId("results")).toBeNull();
  expect(mockCanvas).toMatchObject({ animate: false, results: true, toast: false, stage: "payout" });
  await view.rerender(scene({ ...result, width: 844, height: 390 }));
  expect(mockCanvas).toMatchObject({ animate: false, width: 844, skin: "pirate-ship" });
  await act(async () => mockCanvas!.onFail());
  expect(view.getByTestId("scoreboard")).toHaveTextContent("flat");
});

test("Regular Results waits for a ready backdrop, then the next deal resumes only the hearth", async () => {
  mockJug = false;
  const renderResults = (skin?: string) => <Text testID="scoreboard">{skin ?? "flat"}</Text>;
  const view = await render(scene({ game: payout.game, renderResults }));
  expect(view.getByTestId("scoreboard")).toHaveTextContent("flat");
  expect(view.queryByTestId("regular-table-still", hidden)).toBeNull();
  await act(async () => mockCanvas!.onReady());
  expect(view.getByTestId("scoreboard")).toHaveTextContent("regular");
  expect(mockCanvas).toMatchObject({ animate: false, results: true, sound: false, toast: false });
  await view.rerender(scene({ game: { handId: "two", phase: "preflop" } }));
  expect(view.queryByTestId("scoreboard")).toBeNull();
  expect(mockCanvas).toMatchObject({ results: false, animate: true, stage: "preflop", sound: false, toast: false });
});

test("GPU loss during a win restores the Regular still and lets the player continue", async () => {
  const view = await render(scene());
  await act(async () => mockCanvas!.onReady());
  await view.rerender(scene(payout));
  await act(async () => mockCanvas!.onFail());
  expect(view.getByTestId("regular-table-still", hidden)).toBeOnTheScreen();
  expect(view.getByTestId("results")).toBeOnTheScreen();
});

test("a stalled renderer can never block the results controls", async () => {
  jest.useFakeTimers();
  try {
    const view = await render(scene());
    await act(async () => mockCanvas!.onReady());
    await view.rerender(scene(payout));
    expect(view.queryByTestId("results")).toBeNull();
    await act(async () => { jest.advanceTimersByTime(4000); });
    expect(view.getByTestId("results")).toBeOnTheScreen();
  } finally {
    jest.useRealTimers();
  }
});

test("a restored payout and a loss both show results immediately", async () => {
  const view = await render(scene(payout));
  await act(async () => mockCanvas!.onReady());
  expect(view.getByTestId("results")).toBeOnTheScreen();
  await view.rerender(scene({ game: { handId: "two", phase: "turn" } }));
  await view.rerender(scene({ ...payout, game: { handId: "two", phase: "payout" }, won: false }));
  expect(mockCanvas?.toast).toBe(false);
  expect(view.getByTestId("results")).toBeOnTheScreen();
});

test("a new connection seeks even when the reconnect banner never rendered", async () => {
  const view = await render(scene({ reconnects: 0 }));
  await act(async () => mockCanvas!.onReady());
  const before = mockCanvas?.handId;
  await view.rerender(scene({ reconnects: 1, game: { handId: "one", phase: "river" } }));
  expect(mockCanvas?.handId).not.toBe(before);
  expect(mockCanvas?.animate).toBe(true);
  await view.rerender(scene({ ...payout, reconnects: 2 }));
  expect(mockCanvas?.toast).toBe(false);
  expect(view.getByTestId("results")).toBeOnTheScreen();
});

test("2D mode skips the canvas, while mute and motion preferences are independent", async () => {
  mockEnabled = false;
  const view = await render(scene());
  expect(mockCanvas).toBeNull();
  expect(view.getByTestId("original-table", hidden)).toBeOnTheScreen();
  mockEnabled = true;
  mockSound = false;
  await view.rerender(scene());
  await act(async () => mockCanvas!.onReady());
  expect(mockCanvas).toMatchObject({ animate: true, sound: false });
  mockReduced = true;
  await view.rerender(scene(payout));
  expect(mockCanvas).toMatchObject({ animate: false });
  expect(view.getByTestId("results")).toBeOnTheScreen();
});
