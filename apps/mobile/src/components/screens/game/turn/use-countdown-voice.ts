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

// Shared and never released, like the wager button's: a hand ending mid-line must not abort it.
const players = new Map<number, AudioPlayer>();

/**
 * Speaks once per hero turn, as the countdown crosses the cue. A turn that opens at or under the
 * cue never crossed it, so it stays silent; a paused clock never crosses anything.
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
    if (source == null) return;
    // A refused audio session is never an error, as with the table's other sounds.
    try {
      let player = players.get(source);
      if (!player) players.set(source, (player = createAudioPlayer(source)));
      player.volume = 0.9;
      void player.seekTo(0).catch(() => {});
      player.play();
    } catch {}
  }, [active, crossed, phase, turnId]);
}
