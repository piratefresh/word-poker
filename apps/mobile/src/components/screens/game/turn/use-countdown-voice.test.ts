import { renderHook } from "@testing-library/react-native";
import { createAudioPlayer } from "expo-audio";

import { useCountdownVoice } from "./use-countdown-voice";

const mockPlay = jest.fn();
jest.mock("expo-audio", () => ({
  createAudioPlayer: jest.fn((source: number) => ({
    play: () => mockPlay(source),
    seekTo: () => Promise.resolve(),
    volume: 1,
  })),
}));
jest.mock("../../../../../assets/sounds/countdown/preflop.mp3", () => 1);
jest.mock("../../../../../assets/sounds/countdown/flop.mp3", () => 2);
jest.mock("../../../../../assets/sounds/countdown/turn.mp3", () => 3);
jest.mock("../../../../../assets/sounds/countdown/river.mp3", () => 4);
jest.mock("../../../../../assets/sounds/countdown/nudge-1.mp3", () => 11);
jest.mock("../../../../../assets/sounds/countdown/nudge-2.mp3", () => 12);
jest.mock("../../../../../assets/sounds/countdown/nudge-3.mp3", () => 13);
jest.mock("../../../../../assets/sounds/countdown/nudge-4.mp3", () => 14);

const NUDGES = [11, 12, 13, 14];

const clock = (remainingMs: number, extra: { totalMs?: number; paused?: boolean } = {}) => ({
  remainingMs,
  totalMs: extra.totalMs ?? 30_000,
  paused: extra.paused ?? false,
  expired: remainingMs <= 0,
});

type Props = { id: string; remainingMs: number; active: boolean; totalMs?: number; paused?: boolean };

function render(initial: Props, stage: "flop" | "river" | "word" = "flop") {
  return renderHook(
    ({ id, remainingMs, active, totalMs, paused }: Props) =>
      useCountdownVoice(id, stage, clock(remainingMs, { totalMs, paused }), active),
    { initialProps: initial },
  );
}

const played = () => mockPlay.mock.calls.map(([source]) => source as number);

beforeEach(() => {
  mockPlay.mockClear();
  jest.mocked(createAudioPlayer).mockClear();
});

test("the first turn on a street speaks its street line once, as the clock crosses the cue", async () => {
  const hook = await render({ id: "h1-flop-0", remainingMs: 17_000, active: true });
  expect(played()).toEqual([]);
  await hook.rerender({ id: "h1-flop-0", remainingMs: 15_000, active: true });
  await hook.rerender({ id: "h1-flop-0", remainingMs: 8_000, active: true });
  await hook.rerender({ id: "h1-flop-0", remainingMs: 1_000, active: true });
  expect(played()).toEqual([2]);
});

test("the word window plays the build-your-word line", async () => {
  const hook = await render({ id: "h1-river-drafting", remainingMs: 20_000, active: true }, "word");
  await hook.rerender({ id: "h1-river-drafting", remainingMs: 14_000, active: true });
  expect(played()).toEqual([4]);
});

test("river betting never asks for the word: it gets a nudge", async () => {
  const hook = await render({ id: "h1-river-0", remainingMs: 20_000, active: true }, "river");
  await hook.rerender({ id: "h1-river-0", remainingMs: 14_000, active: true });
  expect(NUDGES).toContain(played()[0]);
  expect(played()).toHaveLength(1);
});

test("the action coming back on the same street gets one nudge per turn instead, never the same twice running", async () => {
  const hook = await render({ id: "h1-flop-0", remainingMs: 20_000, active: true });
  await hook.rerender({ id: "h1-flop-0", remainingMs: 14_000, active: true }); // street line
  for (let turn = 0; turn < 2; turn++) {
    await hook.rerender({ id: "h1-flop-0", remainingMs: 14_000, active: false }); // someone else acts
    await hook.rerender({ id: "h1-flop-0", remainingMs: 30_000, active: true }); // back to the hero
    await hook.rerender({ id: "h1-flop-0", remainingMs: 14_000, active: true });
    await hook.rerender({ id: "h1-flop-0", remainingMs: 5_000, active: true });
  }
  const [street, first, second] = played();
  expect(played()).toHaveLength(3);
  expect(street).toBe(2);
  expect(NUDGES).toContain(first);
  expect(NUDGES).toContain(second);
  expect(first).not.toBe(second);
});

test("the next street speaks its street line again", async () => {
  const hook = await render({ id: "h1-flop-0", remainingMs: 20_000, active: true });
  await hook.rerender({ id: "h1-flop-0", remainingMs: 14_000, active: true });
  await hook.rerender({ id: "h1-turn-0", remainingMs: 30_000, active: true });
  await hook.rerender({ id: "h1-turn-0", remainingMs: 14_000, active: true });
  expect(played()).toEqual([2, 2]);
});

test("a pause under the cue doesn't make the same turn speak twice", async () => {
  const hook = await render({ id: "h1-flop-0", remainingMs: 20_000, active: true });
  await hook.rerender({ id: "h1-flop-0", remainingMs: 14_000, active: true });
  await hook.rerender({ id: "h1-flop-0", remainingMs: 12_000, active: true, paused: true });
  await hook.rerender({ id: "h1-flop-0", remainingMs: 12_000, active: true });
  expect(played()).toHaveLength(1);
});

test("stays silent off-turn, paused, or when the turn opens at or under the cue", async () => {
  const a = await render({ id: "a", remainingMs: 20_000, active: false });
  await a.rerender({ id: "a", remainingMs: 14_000, active: false });
  const b = await render({ id: "b", remainingMs: 20_000, active: true });
  await b.rerender({ id: "b", remainingMs: 14_000, active: true, paused: true });
  await render({ id: "c", remainingMs: 14_000, active: true });
  await render({ id: "d", remainingMs: 14_000, active: true, totalMs: 15_000 });
  expect(played()).toEqual([]);
});
