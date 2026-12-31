import { act, render } from "@testing-library/react-native";

import type { DoorProps } from "./door-canvas";
import { friendsLayout } from "./friends-layout";
import { FriendsScene } from "./friends-scene";

let mockAvailable = true;
let mockAwake = true;
let mockCanvas: DoorProps | null = null;
jest.mock("@/components/screens/game/backdrop/use-scene-available", () => ({ useSceneAvailable: () => mockAvailable }));
jest.mock("@/motion", () => ({ useLoopsEnabled: () => mockAwake }));
jest.mock("react", () => ({
  ...jest.requireActual("react"),
  lazy: () => (props: DoorProps) => jest.requireMock("./door-canvas").default(props),
}));
jest.mock("./door-canvas", () => ({
  __esModule: true,
  default: (props: DoorProps) => {
    mockCanvas = props;
    return null;
  },
}));

const hidden = { includeHiddenElements: true };
function screen(width: number, height: number, enteredAt: number | null = 123) {
  const frame = friendsLayout({ width, height }, { top: 0, left: 0, right: 0 }, 44).door;
  return <FriendsScene frame={frame} enteredAt={enteredAt} onMissing={jest.fn()} />;
}

beforeEach(() => {
  mockAvailable = true;
  mockAwake = true;
  mockCanvas = null;
});

test("a slow or stale frame never replaces the still after rotation", async () => {
  const view = await render(screen(390, 844));
  const first = mockCanvas!;
  expect(view.getByTestId("friends-still", hidden)).toBeOnTheScreen();
  expect(view.getByTestId("friends-loading", hidden)).toHaveStyle({ opacity: 0 });
  await view.rerender(screen(844, 390));
  await act(async () => first.onReady());
  expect(view.getByTestId("friends-loading", hidden)).toBeOnTheScreen();
  await act(async () => mockCanvas!.onReady());
  expect(view.getByTestId("friends-live", hidden)).toHaveStyle({ opacity: 1 });
  await act(async () => mockCanvas!.onFail());
  expect(view.queryByTestId("friends-live", hidden)).toBeNull();
  expect(view.getByTestId("friends-still", hidden)).toBeOnTheScreen();
});

test("hidden, reduced-motion and unavailable views stay on the still, and backgrounding pauses the clock", async () => {
  const view = await render(screen(390, 844, null));
  expect(mockCanvas).toBeNull();
  mockAvailable = false;
  await view.rerender(screen(390, 844));
  expect(mockCanvas).toBeNull();
  expect(view.getByTestId("friends-still", hidden)).toBeOnTheScreen();
  mockAvailable = true;
  mockAwake = false;
  await view.rerender(screen(390, 844));
  expect(mockCanvas!.awake).toBe(false);
  mockAwake = true;
  await view.rerender(screen(390, 844));
  expect(mockCanvas!.awake).toBe(true);
  await view.rerender(screen(390, 844, null));
  expect(view.queryByTestId("friends-loading", hidden)).toBeNull();
});
