import type { RoundPhase } from "@wordpoker/contracts";
import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import { useEffect, useRef } from "react";

import type { TurnTimerView } from "@/components/hud/turn-clock";

/** Remaining time at which the coach calls the clock. The lines name no number, so this can move freely. */
export const COUNTDOWN_VOICE_AT_MS = 15_000;

/** The coach's running-out call, one line per betting round; the river's asks for the word. */
const LINES: Partial<Record<RoundPhase, number>> = {
  preflop: require("../../../../../assets/sounds/countdown/preflop.mp3"),
  flop: require("../../../../../assets/sounds/countdown/flop.mp3"),
  turn: require("../../../../../assets/sounds/countdown/turn.mp3"),
  river: require("../../../../../assets/sounds/countdown/river.mp3"),
};

/** The coach's hurry-up lines, any street: one plays each time a hero turn's clock goes red, in turn. */
const NUDGES: readonly number[] = [
  require("../../../../../assets/sounds/countdown/nudge-1.mp3"), // "Clock's running!"
  require("../../../../../assets/sounds/countdown/nudge-2.mp3"), // "Make your move!"
  require("../../../../../assets/sounds/countdown/nudge-3.mp3"), // "Time's almost up!"
  require("../../../../../assets/sounds/countdown/nudge-4.mp3"), // "Quick, the table's waiting!"
];
let nextNudge = 0;

// Shared and never released, like the wager button's: a hand ending mid-line must not abort it.
const players = new Map<number, AudioPlayer>();

function play(source: number, volume: number): void {
  // A refused audio session is never an error, as with the table's other sounds.
  try {
    let player = players.get(source);
    if (!player) players.set(source, (player = createAudioPlayer(source)));
    player.volume = volume;
    void player.seekTo(0).catch(() => {});
    player.play();
  } catch {}
}

/**
 * Speaks once per street, as the hero's countdown crosses the cue. The turn id is hand + street +
 * seat, so the action coming back round on the same street keeps the coach quiet: the nudge
 * (`useCountdownNudge`) is the call that repeats. A turn that opens at or under the cue never
 * crossed it, so it stays silent; a paused clock never crosses anything.
 */
export function useCountdownVoice(
  turnId: string,
  phase: RoundPhase,
  view: Pick<TurnTimerView, "remainingMs" | "totalMs" | "paused" | "expired">,
  active: boolean,
): void {
  const spokenFor = useRef<string | null>(null);
  const crossed =
    view.totalMs > COUNTDOWN_VOICE_AT_MS &&
    view.remainingMs <= COUNTDOWN_VOICE_AT_MS &&
    !view.expired &&
    !view.paused;

  useEffect(() => {
    if (!active || !crossed || spokenFor.current === turnId) return;
    spokenFor.current = turnId;
    const source = LINES[phase];
    if (source != null) play(source, 0.9);
  }, [active, crossed, phase, turnId]);
}

/**
 * One hurry-up line as the hero's clock enters its critical band (the red ring), on every turn
 * that gets that low, however often the action comes back. The lines take turns, so back-to-back
 * calls never repeat.
 */
export function useCountdownNudge(
  view: Pick<TurnTimerView, "remainingMs" | "urgency" | "paused" | "expired">,
  active: boolean,
): void {
  const red = active && view.urgency === "critical" && !view.paused && !view.expired && view.remainingMs > 0;

  useEffect(() => {
    if (!red) return;
    play(NUDGES[nextNudge % NUDGES.length], 0.9);
    nextNudge += 1;
  }, [red]);
}
