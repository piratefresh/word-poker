import { renderHook } from "@testing-library/react-native";
import { createAudioPlayer } from "expo-audio";

import { useCountdownNudge, useCountdownVoice } from "./use-countdown-voice";

const mockPlay = jest.fn();
jest.mock("expo-audio", () => ({
  createAudioPlayer: jest.fn(() => ({ play: mockPlay, seekTo: () => Promise.resolve(), volume: 1 })),
}));
jest.mock("../../../../../assets/sounds/countdown/preflop.mp3", () => 1);
jest.mock("../../../../../assets/sounds/countdown/flop.mp3", () => 2);
jest.mock("../../../../../assets/sounds/countdown/turn.mp3", () => 3);
jest.mock("../../../../../assets/sounds/countdown/river.mp3", () => 4);
jest.mock("../../../../../assets/sounds/countdown/nudge-1.mp3", () => 11);
jest.mock("../../../../../assets/sounds/countdown/nudge-2.mp3", () => 12);
jest.mock("../../../../../assets/sounds/countdown/nudge-3.mp3", () => 13);
jest.mock("../../../../../assets/sounds/countdown/nudge-4.mp3", () => 14);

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

test("stays quiet when the action comes back on the same street", async () => {
  const hook = await render({ id: "h1-flop-0", remainingMs: 14_000, active: true });
  await hook.rerender({ id: "h1-flop-0", remainingMs: 14_000, active: false });
  await hook.rerender({ id: "h1-flop-0", remainingMs: 30_000, active: true });
  await hook.rerender({ id: "h1-flop-0", remainingMs: 14_000, active: true });
  expect(mockPlay).toHaveBeenCalledTimes(1);
});

test("speaks again on the next street", async () => {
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

describe("hurry-up nudge", () => {
  type NudgeProps = { remainingMs: number; urgency?: "calm" | "warn" | "critical"; active?: boolean; paused?: boolean };
  const renderNudge = (initial: NudgeProps) =>
    renderHook(
      ({ remainingMs, urgency = "critical", active = true, paused = false }: NudgeProps) =>
        useCountdownNudge({ remainingMs, urgency, paused, expired: remainingMs <= 0 }, active),
      { initialProps: initial },
    );
  const sources = () => jest.mocked(createAudioPlayer).mock.calls.map(([source]) => source as number);

  test("speaks once as the clock goes red, not again while it stays red", async () => {
    const hook = await renderNudge({ remainingMs: 10_000, urgency: "warn" });
    await hook.rerender({ remainingMs: 8_900 });
    await hook.rerender({ remainingMs: 5_000 });
    await hook.rerender({ remainingMs: 1_000 });
    expect(mockPlay).toHaveBeenCalledTimes(1);
  });

  test("speaks on every turn that goes red, a different line each time", async () => {
    const hook = await renderNudge({ remainingMs: 5_000 });
    await hook.rerender({ remainingMs: 5_000, active: false });
    await hook.rerender({ remainingMs: 5_000 });
    await hook.rerender({ remainingMs: 5_000, active: false });
    await hook.rerender({ remainingMs: 5_000 });
    expect(mockPlay).toHaveBeenCalledTimes(3);
    const [a, b, c] = sources().slice(-3);
    expect(a).not.toBe(b);
    expect(b).not.toBe(c);
  });

  test("stays silent while calm, warned, paused, off-turn or out of time", async () => {
    await renderNudge({ remainingMs: 20_000, urgency: "calm" });
    await renderNudge({ remainingMs: 12_000, urgency: "warn" });
    await renderNudge({ remainingMs: 5_000, paused: true });
    await renderNudge({ remainingMs: 5_000, active: false });
    await renderNudge({ remainingMs: 0 });
    expect(mockPlay).not.toHaveBeenCalled();
  });
});
