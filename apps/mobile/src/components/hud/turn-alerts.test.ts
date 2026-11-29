import { createAudioPlayer } from "expo-audio";
import * as Haptics from "expo-haptics";

import { setFeedbackOn } from "@/lib/feedback/feedback-prefs";

import {
  BEEP_FROM_MS,
  beepGapMs,
  IDLE_TURN_ALERTS,
  inFinalSeconds,
  stepTurnAlerts,
  type TurnAlertState,
  type TurnCue,
} from "./turn-alerts";
import { TICK_MS } from "./turn-clock";
import { deliverTurnCue } from "./use-turn-alerts";

const mockKv = new Map<string, string>();
jest.mock("@/lib/storage/claim-store", () => ({
  readItem: (key: string) => mockKv.get(key) ?? null,
  writeItem: (key: string, value: string) => void mockKv.set(key, value),
}));
jest.mock("expo-haptics", () => ({
  notificationAsync: jest.fn(async () => {}),
  performAndroidHapticsAsync: jest.fn(async () => {}),
  impactAsync: jest.fn(async () => {}),
  NotificationFeedbackType: { Success: "success", Warning: "warning" },
  ImpactFeedbackStyle: { Light: "light", Soft: "soft" },
  AndroidHaptics: { Confirm: "confirm", Drag_Start: "drag-start", Context_Click: "context-click" },
}));

const view = (remainingMs: number, extra: { paused?: boolean } = {}) => ({
  remainingMs,
  expired: remainingMs <= 0,
  paused: extra.paused ?? false,
});

/** Run a whole turn at the clock's cadence and record which cue sounded at what remaining ms. */
function runTurn(totalMs: number, tickMs = TICK_MS): { at: number; cue: TurnCue }[] {
  let state: TurnAlertState = IDLE_TURN_ALERTS;
  const heard: { at: number; cue: TurnCue }[] = [];
  for (let remaining = totalMs; remaining >= 0; remaining -= tickMs) {
    const step = stepTurnAlerts(state, true, view(remaining));
    state = step.state;
    for (const cue of step.cues) heard.push({ at: remaining, cue });
  }
  return heard;
}

describe("the turn cue", () => {
  it("fires once as the turn arrives, never on later ticks", () => {
    const heard = runTurn(30_000);
    expect(heard.filter((h) => h.cue === "turn")).toEqual([{ at: 30_000, cue: "turn" }]);
  });

  it("stays quiet while another seat acts, and fires again on the next turn", () => {
    let state = stepTurnAlerts(IDLE_TURN_ALERTS, false, view(20_000));
    expect(state.cues).toEqual([]);
    state = stepTurnAlerts(state.state, true, view(20_000));
    expect(state.cues).toEqual(["turn"]);
    state = stepTurnAlerts(state.state, false, view(15_000));
    state = stepTurnAlerts(state.state, true, view(30_000));
    expect(state.cues).toEqual(["turn"]);
  });
});

describe("countdown beeps", () => {
  it("start at 10 seconds and never before", () => {
    const beeps = runTurn(30_000).filter((h) => h.cue === "beep");
    expect(beeps[0]?.at).toBe(BEEP_FROM_MS);
    expect(beeps.every((b) => b.at <= BEEP_FROM_MS && b.at > 0)).toBe(true);
  });

  it("come closer together as the clock runs out", () => {
    const beeps = runTurn(30_000).filter((h) => h.cue === "beep").map((b) => b.at);
    const gaps = beeps.slice(1).map((at, i) => (beeps[i] as number) - at);
    expect(gaps[0]).toBe(1000);
    expect(gaps.at(-1)).toBe(TICK_MS);
    for (let i = 1; i < gaps.length; i += 1) expect(gaps[i]).toBeLessThanOrEqual(gaps[i - 1] as number);
  });

  it("close from one second apart to a quarter second", () => {
    expect(beepGapMs(BEEP_FROM_MS)).toBe(1000);
    expect(beepGapMs(5000)).toBe(625);
    expect(beepGapMs(0)).toBe(250);
    expect(beepGapMs(60_000)).toBe(1000);
  });

  it("do not stack on the turn cue when the turn arrives already short", () => {
    const heard = runTurn(4000);
    expect(heard[0]).toEqual({ at: 4000, cue: "turn" });
    expect(heard[1]?.cue).toBe("beep");
    expect(heard[1]?.at).toBeLessThan(4000);
  });

  it("hold while the clock is paused, and after expiry", () => {
    let step = stepTurnAlerts(IDLE_TURN_ALERTS, true, view(20_000));
    step = stepTurnAlerts(step.state, true, view(8000, { paused: true }));
    expect(step.cues).toEqual([]);
    step = stepTurnAlerts(step.state, true, view(0));
    expect(step.cues).toEqual([]);
  });

  it("run at the reduced-motion clock's one-second cadence too", () => {
    const beeps = runTurn(20_000, 1000).filter((h) => h.cue === "beep").map((b) => b.at);
    expect(beeps).toEqual([10_000, 9000, 8000, 7000, 6000, 5000, 4000, 3000, 2000, 1000]);
  });
});

it("the ring turns red at the moment beeps start", () => {
  expect(inFinalSeconds({ remainingMs: BEEP_FROM_MS + 1, expired: false })).toBe(false);
  expect(inFinalSeconds({ remainingMs: BEEP_FROM_MS, expired: false })).toBe(true);
  expect(inFinalSeconds({ remainingMs: 0, expired: true })).toBe(true);
});

describe("the switches", () => {
  const played = () =>
    (createAudioPlayer as jest.Mock).mock.results.reduce(
      (n, r) => n + (r.value.play as jest.Mock).mock.calls.length,
      0,
    );

  beforeEach(() => {
    (Haptics.notificationAsync as jest.Mock).mockClear();
    setFeedbackOn("sound", true);
    setFeedbackOn("vibration", true);
  });

  it("both on: the turn cue chimes and pulses, a beep only sounds", () => {
    const before = played();
    deliverTurnCue("turn");
    expect(played()).toBe(before + 1);
    expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1);
    deliverTurnCue("beep");
    expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1);
  });

  it("sound off keeps the pulse and silences chime and beeps", () => {
    const before = played();
    setFeedbackOn("sound", false);
    deliverTurnCue("turn");
    deliverTurnCue("beep");
    expect(played()).toBe(before);
    expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1);
  });

  it("vibration off keeps the chime and drops the pulse", () => {
    setFeedbackOn("vibration", false);
    const before = played();
    deliverTurnCue("turn");
    expect(played()).toBe(before + 1);
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
  });

  it("are remembered on the device", () => {
    setFeedbackOn("sound", false);
    expect(mockKv.get("feedback-sound")).toBe("off");
  });
});
