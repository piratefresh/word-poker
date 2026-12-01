import { useEffect, useRef } from "react";

import { haptic } from "@/components/word-builder/haptics";
import { playSound } from "@/lib/feedback/sound";

import { IDLE_TURN_ALERTS, stepTurnAlerts, type TurnAlertState, type TurnCue } from "./turn-alerts";
import type { TurnTimerView } from "./turn-clock";

// ponytail: reused cues — the wager button's turn chime and Slot Speller's shortest tick as the beep.
const TURN_CHIME = require("@/assets/images/ui/v2/button/your-turn.mp3");
const BEEP = require("@/assets/sounds/slot-speller/nudge1.mp3");

/** Play one cue. Each sits behind its own switch, which `playSound` and `haptic` read. */
export function deliverTurnCue(cue: TurnCue): void {
  if (cue === "turn") {
    playSound(TURN_CHIME, 0.7);
    haptic("turn");
  } else {
    playSound(BEEP, 0.6);
  }
}

/**
 * Chime, pulse and countdown beeps for the hero's turn (STO-1111), stepped on every tick of the
 * shared clock. `onTurn` is whether `view` is the hero's own clock.
 */
export function useTurnAlerts(view: TurnTimerView, onTurn: boolean): void {
  const state = useRef<TurnAlertState>(IDLE_TURN_ALERTS);
  const { remainingMs, expired, paused } = view;
  useEffect(() => {
    const next = stepTurnAlerts(state.current, onTurn, { remainingMs, expired, paused });
    state.current = next.state;
    next.cues.forEach(deliverTurnCue);
  }, [onTurn, remainingMs, expired, paused]);
}
