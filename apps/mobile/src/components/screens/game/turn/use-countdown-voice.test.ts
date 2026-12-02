import { renderHook } from "@testing-library/react-native";
import { createAudioPlayer } from "expo-audio";

import { useCountdownVoice } from "./use-countdown-voice";

const mockPlay = jest.fn();
jest.mock("expo-audio", () => ({
  createAudioPlayer: jest.fn(() => ({ play: mockPlay, seekTo: () => Promise.resolve(), volume: 1 })),
}));
jest.mock("../../../../../assets/sounds/countdown/preflop.mp3", () => 1);
jest.mock("../../../../../assets/sounds/countdown/flop.mp3", () => 2);
jest.mock("../../../../../assets/sounds/countdown/turn.mp3", () => 3);
jest.mock("../../../../../assets/sounds/countdown/river.mp3", () => 4);

const clock = (remainingMs: number, extra: { totalMs?: number; paused?: boolean } = {}) => ({
  remainingMs,
  totalMs: extra.totalMs ?? 30_000,
  paused: extra.paused ?? false,
  expired: remainingMs <= 0,
});

type Props = { id: string; remainingMs: number; active: boolean; totalMs?: number; paused?: boolean };

function render(initial: Props, phase: "flop" | "river" = "flop") {
  return renderHook(
    ({ id, remainingMs, active, totalMs, paused }: Props) =>
      useCountdownVoice(id, phase, clock(remainingMs, { totalMs, paused }), active),
    { initialProps: initial },
  );
}

beforeEach(() => {
  mockPlay.mockClear();
  jest.mocked(createAudioPlayer).mockClear();
});

test("speaks once as the hero's clock crosses the cue", async () => {
  const hook = await render({ id: "t1", remainingMs: 17_000, active: true });
  expect(mockPlay).not.toHaveBeenCalled();
  await hook.rerender({ id: "t1", remainingMs: 15_000, active: true });
  await hook.rerender({ id: "t1", remainingMs: 13_000, active: true });
  expect(mockPlay).toHaveBeenCalledTimes(1);
});

test("the river plays its own line", async () => {
  await render({ id: "t1", remainingMs: 14_000, active: true }, "river");
  expect(createAudioPlayer).toHaveBeenCalledWith(4);
});

test("speaks again on the hero's next turn", async () => {
  const hook = await render({ id: "t1", remainingMs: 14_000, active: true });
  await hook.rerender({ id: "t2", remainingMs: 30_000, active: true });
  await hook.rerender({ id: "t2", remainingMs: 14_000, active: true });
  expect(mockPlay).toHaveBeenCalledTimes(2);
});

test("stays silent off-turn, paused, or when the turn opens at or under the cue", async () => {
  await render({ id: "a", remainingMs: 14_000, active: false });
  await render({ id: "b", remainingMs: 14_000, active: true, paused: true });
  await render({ id: "c", remainingMs: 14_000, active: true, totalMs: 15_000 });
  expect(mockPlay).not.toHaveBeenCalled();
});
