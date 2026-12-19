import type { RoundPhase } from "@wordpoker/contracts";
import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import { useEffect, useRef } from "react";

import type { TurnTimerView } from "@/components/hud/turn-clock";

/** Remaining time at which the coach calls the clock. The lines name no number, so this can move freely. */
export const COUNTDOWN_VOICE_AT_MS = 15_000;

/** Which line a turn's clock calls: a betting round, or §19's word window after the river. */
export type CountdownStage = RoundPhase | "word";

/**
 * The coach's running-out call, one line per stage. The river clip asks for the word, so it belongs
 * to the word window; river betting has no line of its own and gets a nudge.
 */
const LINES: Partial<Record<CountdownStage, number>> = {
  preflop: require("../../../../../assets/sounds/countdown/preflop.mp3"),
  flop: require("../../../../../assets/sounds/countdown/flop.mp3"),
  turn: require("../../../../../assets/sounds/countdown/turn.mp3"),
  word: require("../../../../../assets/sounds/countdown/river.mp3"),
};

/** The coach's hurry-up lines, any street: a turn whose street line was already said gets one of these, in turn. */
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
 * One voice line per hero turn at most, as its countdown crosses the cue. The first turn on a
 * street gets that street's line; the action coming back round on the same street (the turn id is
 * hand + street + seat, so it repeats) gets a hurry-up nudge instead, the nudges taking turns. A
 * turn that opens at or under the cue never crossed it, so it stays silent, and a pause can't
 * make one turn speak twice: only time above the cue re-arms the call.
 */
export function useCountdownVoice(
  turnId: string,
  stage: CountdownStage,
  view: Pick<TurnTimerView, "remainingMs" | "totalMs" | "paused" | "expired">,
  active: boolean,
): void {
  const armed = useRef(false);
  const streetSpokenFor = useRef<string | null>(null);
  const above = active && view.remainingMs > COUNTDOWN_VOICE_AT_MS;
  const crossed =
    active &&
    view.totalMs > COUNTDOWN_VOICE_AT_MS &&
    view.remainingMs <= COUNTDOWN_VOICE_AT_MS &&
    !view.expired &&
    !view.paused;

  useEffect(() => {
    if (above) armed.current = true;
    if (!crossed || !armed.current) return;
    armed.current = false;
    const line = LINES[stage];
    if (streetSpokenFor.current !== turnId && line != null) {
      streetSpokenFor.current = turnId;
      play(line, 0.9);
    } else {
      play(NUDGES[nextNudge % NUDGES.length], 0.9);
      nextNudge += 1;
    }
  }, [above, crossed, stage, turnId]);
}
