import { act, renderHook } from "@testing-library/react-native";

import { bowlOffset, useSceneMotion } from "./scene-motion";

let mockAwake = true;
let mockReduced = false;
jest.mock("@/motion", () => ({ useLoopsEnabled: () => mockAwake }));
jest.mock("@/components/hud/use-reduce-motion", () => ({ useReduceMotion: () => mockReduced }));

test("a shake dies away and hands the bowl back to its place", () => {
  expect(bowlOffset("big", 0.03)).not.toBeNull();
  expect(Math.abs(bowlOffset("big", 0.55)!.x)).toBeLessThan(0.001);
  expect(bowlOffset("big", 0.56)).toBeNull();
});

test.each([
  ["asks for about 30 frames a second while it is watched", true, false, 28, 32],
  ["asks for one still frame with reduced motion", true, true, 1, 1],
  ["asks for none behind another screen or with the app away", false, false, 0, 0],
])("%s", async (_name, awake, reduced, least, most) => {
  jest.useFakeTimers();
  mockAwake = awake;
  mockReduced = reduced;
  const redraw = jest.fn();
  const hook = await renderHook(() => useSceneMotion(redraw));
  await act(async () => jest.advanceTimersByTime(1000));
  expect(redraw.mock.calls.length).toBeGreaterThanOrEqual(least);
  expect(redraw.mock.calls.length).toBeLessThanOrEqual(most);
  await hook.unmount();
  redraw.mockClear();
  jest.advanceTimersByTime(1000);
  expect(redraw).not.toHaveBeenCalled();
  jest.useRealTimers();
});
