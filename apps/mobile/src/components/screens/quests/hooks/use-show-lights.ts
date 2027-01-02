import { useEffect } from "react";
import { useSharedValue, withSequence, withTiming, type SharedValue } from "react-native-reanimated";

import { useReduceMotion } from "@/components/hud/use-reduce-motion";
import { useLoopsEnabled } from "@/motion";

/** One bulb in this many dims at a time. The artwork and the strip's lengths are made for it. */
export const BULB_SETS = 3;
/** A set dims, holds and lights again, softly. */
const FADE_MS = 450;
const HOLD_MS = 300;
const STEP_MS = FADE_MS * 2 + HOLD_MS;
/** Every bulb stays lit this long between passes. */
const REST_MS = 9000;
/** Dimmed rather than out. */
const DIMMED = 0.7;
const FLICKER_MS = 9000;

/** Whether the lights move: not under reduced motion, and not behind another screen or app. */
export function useShowLights(): boolean {
  const still = useReduceMotion();
  return useLoopsEnabled() && !still;
}

export interface BulbLights {
  /** The set that is dimming. */
  readonly set: SharedValue<number>;
  /** How far it has dimmed: 0 is fully lit. */
  readonly dim: SharedValue<number>;
}

/** The marquee's light: now and then a slow dim passes along the bulbs once, then they all stay lit. */
export function useBulbLights(): BulbLights {
  const moving = useShowLights();
  const set = useSharedValue(0);
  const dim = useSharedValue(0);
  useEffect(() => {
    if (!moving) return;
    let timer: ReturnType<typeof setTimeout>;
    const step = (next: number) => {
      set.value = next;
      dim.value = withSequence(
        withTiming(DIMMED, { duration: FADE_MS }),
        withTiming(DIMMED, { duration: HOLD_MS }),
        withTiming(0, { duration: FADE_MS }),
      );
      const last = next === BULB_SETS - 1;
      timer = setTimeout(() => step(last ? 0 : next + 1), last ? STEP_MS + REST_MS : STEP_MS);
    };
    timer = setTimeout(() => step(0), REST_MS / 3);
    return () => {
      clearTimeout(timer);
      dim.value = 0;
    };
  }, [dim, moving, set]);
  return { set, dim };
}

/** How far the neon has dipped: 0 is lit. Two short dips now and then, like a tired tube. */
export function useNeonDip(): SharedValue<number> {
  const moving = useShowLights();
  const dip = useSharedValue(0);
  useEffect(() => {
    if (!moving) return;
    const flicker = () => {
      dip.value = withSequence(
        withTiming(0.8, { duration: 50 }),
        withTiming(0.1, { duration: 110 }),
        withTiming(0.1, { duration: 120 }),
        withTiming(0.55, { duration: 50 }),
        withTiming(0, { duration: 260 }),
      );
    };
    const timer = setInterval(flicker, FLICKER_MS);
    return () => {
      clearInterval(timer);
      dip.value = 0;
    };
  }, [dip, moving]);
  return dip;
}
