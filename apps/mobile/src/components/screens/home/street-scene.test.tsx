import { act, render } from "@testing-library/react-native";

import { homeStreet } from "./street-art";
import { StreetScene } from "./street-scene";

// The setup file stubs the scene out of every other suite; this one tests it.
jest.mock("@/components/screens/game/backdrop/use-scene-available",()=>({ useSceneAvailable:()=>true }));
jest.unmock("./street-scene");
// Jest cannot run a dynamic `import()`, so `lazy` hands over the mocked canvas directly.
jest.mock("react", () => ({
  ...jest.requireActual("react"),
  lazy: () => (props: object) => jest.requireMock("./street-canvas").default(props),
}));

let mockSegments = ["(tabs)"];
jest.mock("expo-router", () => ({ useSegments: () => mockSegments }));
let mockReduced = false;
jest.mock("@/components/hud/use-reduce-motion", () => ({ useReduceMotion: () => mockReduced }));
let mockAwake = true;
jest.mock("@/motion", () => ({ useLoopsEnabled: () => mockAwake }));

let mockCanvas: { awake: boolean; storeOpen: boolean; onReady: () => void; onFail: () => void } | null = null;
let mockBroken = false;
jest.mock("./street-canvas", () => ({
  __esModule: true,
  default: (props: NonNullable<typeof mockCanvas>) => {
    if (mockBroken) throw new Error("no GL here");
    mockCanvas = props;
    return null;
  },
}));

const scene = (width = 390, height = 844, covered = false, storeOpen = false) => (
  <StreetScene
    covered={covered}
    storeOpen={storeOpen}
    street={homeStreet({ width, height }, height - 80, { bottom: 0, right: width, pills: 0 })}
    width={width}
    height={height}
  />
);
const hidden = { includeHiddenElements: true };

test("a direct Friends visit leaves the Home street on its still until Home is visible", async () => {
  mockSegments = ["(tabs)", "friends"];
  const view = await render(scene());
  expect(mockCanvas).toBeNull();
  expect(view.getByTestId("home-street", hidden)).toBeOnTheScreen();
  mockSegments = ["(tabs)"];
  await view.rerender(scene());
  expect(mockCanvas).not.toBeNull();
});

beforeEach(() => {
  mockSegments = ["(tabs)"];
  mockReduced = false;
  mockAwake = true;
  mockBroken = false;
  mockCanvas = null;
});

test("the live street shows once drawn, and again only once it has drawn a new size", async () => {
  const view = await render(scene());
  expect(view.getByTestId("home-street-loading", hidden)).toHaveStyle({ opacity: 0 });
  const first = mockCanvas!;
  await act(async () => first.onReady());
  expect(view.getByTestId("home-street-live", hidden)).toHaveStyle({ opacity: 1 });

  await view.rerender(scene(844, 390));
  expect(view.getByTestId("home-street-loading", hidden)).toBeOnTheScreen();
  await act(async () => first.onReady());
  expect(view.getByTestId("home-street-loading", hidden)).toBeOnTheScreen();
  await act(async () => mockCanvas!.onReady());
  expect(view.getByTestId("home-street-live", hidden)).toBeOnTheScreen();
});

test("a lost context leaves the still, and a trip to a table brings the street back", async () => {
  const view = await render(scene());
  await act(async () => mockCanvas!.onReady());
  await act(async () => mockCanvas!.onFail());
  expect(view.queryByTestId("home-street-live", hidden)).toBeNull();
  expect(view.getByTestId("home-street", hidden)).toBeOnTheScreen();

  mockSegments = ["offline"];
  await view.rerender(scene());
  expect(view.queryByTestId("home-street-loading", hidden)).toBeNull();
  mockSegments = ["(tabs)"];
  await view.rerender(scene());
  expect(view.getByTestId("home-street-loading", hidden)).toBeOnTheScreen();
});

test("the street can be walked into only while it shows", async () => {
  const onLive = jest.fn();
  const live = (width = 390, height = 844) => ({ ...scene(width, height), props: { ...scene(width, height).props, onLive } });
  const view = await render(live());
  expect(onLive).not.toHaveBeenCalled();
  await act(async () => mockCanvas!.onReady());
  expect(onLive).toHaveBeenLastCalledWith(true);
  await view.rerender(live(844, 390));
  expect(onLive).toHaveBeenLastCalledWith(false);
  await act(async () => mockCanvas!.onReady());
  expect(onLive).toHaveBeenLastCalledWith(true);
  await act(async () => mockCanvas!.onFail());
  expect(onLive).toHaveBeenLastCalledWith(false);
});

test("the Store keeps the shared canvas through rotation and hands it back on exit", async () => {
  const view = await render(scene());
  await act(async () => mockCanvas!.onReady());
  expect(mockCanvas!.storeOpen).toBe(false);
  await view.rerender(scene(390, 844, false, true));
  expect(mockCanvas!.awake).toBe(false);
  expect(mockCanvas!.storeOpen).toBe(true);
  await view.rerender(scene(844, 390, false, true));
  await act(async () => mockCanvas!.onReady());
  expect(mockCanvas!.storeOpen).toBe(true);
  await view.rerender(scene(844, 390));
  expect(mockCanvas!.storeOpen).toBe(false);
  expect(mockCanvas!.awake).toBe(true);
});

test("a street that throws leaves the still", async () => {
  mockBroken = true;
  jest.spyOn(console, "error").mockImplementation(() => {});
  jest.spyOn(console, "warn").mockImplementation(() => {});
  const view = await render(scene());
  expect(view.getByTestId("home-street", hidden)).toBeOnTheScreen();
  expect(view.queryByTestId("home-street-loading", hidden)).toBeNull();
});

test("reduced motion never starts 3D, and turning it on stops it", async () => {
  mockReduced = true;
  const view = await render(scene());
  expect(mockCanvas).toBeNull();
  mockReduced = false;
  await view.rerender(scene());
  expect(mockCanvas).not.toBeNull();
  mockReduced = true;
  await view.rerender(scene());
  expect(view.queryByTestId("home-street-loading", hidden)).toBeNull();
});

test("the street moves only while Home is in front and nothing on it covers the street", async () => {
  const view = await render(scene());
  expect(mockCanvas!.awake).toBe(true);
  await view.rerender(scene(390, 844, true));
  expect(mockCanvas!.awake).toBe(false);
  await view.rerender(scene());
  expect(mockCanvas!.awake).toBe(true);
  mockAwake = false;
  await view.rerender(scene());
  expect(mockCanvas!.awake).toBe(false);
});
