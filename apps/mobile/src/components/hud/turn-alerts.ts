/**
 * turn-alerts.ts — when the hero's turn calls for attention (STO-1111): a chime and a haptic pulse
 * as the turn arrives, then beeps through the last seconds that come closer together as the clock
 * runs out. Pure and tick-driven: it reads the same `TurnTimerView` the HUD draws, so a beep can
 * never disagree with the clock on screen, and pauses (the clock frozen) beep nothing.
 */

import type { TurnTimerView } from "./turn-clock";

/** Beeps — and the red ring — start with this much of the turn left. */
export const BEEP_FROM_MS = 10_000;
/** The gap between beeps at `BEEP_FROM_MS`, closing linearly to the minimum at zero. */
export const BEEP_GAP_MAX_MS = 1000;
export const BEEP_GAP_MIN_MS = 250;
/** A tick that lands this close to a beep's due time sounds it, so clock jitter never skips one. */
const BEEP_SLACK_MS = 50;

export type TurnCue = "turn" | "beep";

export interface TurnAlertState {
  onTurn: boolean;
  /** Remaining ms when the last beep sounded this turn, or null before the first. */
  lastBeepMs: number | null;
}

export const IDLE_TURN_ALERTS: TurnAlertState = { onTurn: false, lastBeepMs: null };

/** The countdown is in its beeping stretch: the last `BEEP_FROM_MS`, through expiry. */
export function inFinalSeconds(view: Pick<TurnTimerView, "remainingMs" | "expired">): boolean {
  return view.expired || view.remainingMs <= BEEP_FROM_MS;
}

/** How long after a beep at `remainingMs` the next one sounds. */
export function beepGapMs(remainingMs: number): number {
  const share = Math.min(1, Math.max(0, remainingMs / BEEP_FROM_MS));
  return BEEP_GAP_MIN_MS + (BEEP_GAP_MAX_MS - BEEP_GAP_MIN_MS) * share;
}

/**
 * One clock tick. `onTurn` is whether the hero is the one on the clock; `view` is that clock.
 * The turn cue fires on the crossing into the hero's turn only, so a re-render never repeats it.
 */
export function stepTurnAlerts(
  state: TurnAlertState,
  onTurn: boolean,
  view: Pick<TurnTimerView, "remainingMs" | "expired" | "paused">,
): { state: TurnAlertState; cues: TurnCue[] } {
  if (!onTurn) return { state: IDLE_TURN_ALERTS, cues: [] };
  const cues: TurnCue[] = state.onTurn ? [] : ["turn"];
  // A resync or a new budget that hands time back starts the beeps over.
  let lastBeepMs = state.onTurn && state.lastBeepMs !== null && view.remainingMs <= state.lastBeepMs
    ? state.lastBeepMs
    : null;
  const beeping = !view.paused && !view.expired && view.remainingMs > 0 && view.remainingMs <= BEEP_FROM_MS;
  // The turn cue already says "now": the first beep waits for the next tick rather than stacking on it.
  if (beeping && cues.length === 0 && (lastBeepMs === null || lastBeepMs - view.remainingMs + BEEP_SLACK_MS >= beepGapMs(lastBeepMs))) {
    cues.push("beep");
    lastBeepMs = view.remainingMs;
  }
  return { state: { onTurn: true, lastBeepMs }, cues };
}
