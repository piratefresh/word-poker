import { useEffect } from "react";
import { useSharedValue, withSequence, withTiming, type SharedValue } from "react-native-reanimated";

import { useReduceMotion } from "@/components/hud/use-reduce-motion";
import { useLoopsEnabled } from "@/motion";

/** One bulb in this many is dark at a time. The artwork and the strip's tile are made for it. */
export const BULB_SETS = 3;
/** How long a bulb stays dark. Each one blinks well under three times a second. */
const BEAT_MS = 420;
const FLICKER_MS = 9000;

/** Whether the lights move: not under reduced motion, and not behind another screen or app. */
export function useShowLights(): boolean {
  const still = useReduceMotion();
  return useLoopsEnabled() && !still;
}

/** Which set of bulbs is dark, moving along one at a time; -1 while the lights hold still, all lit. */
export function useBulbBeat(): SharedValue<number> {
  const moving = useShowLights();
  const beat = useSharedValue(-1);
  useEffect(() => {
    if (!moving) return;
    let set = 0;
    const timer = setInterval(() => {
      set = (set + 1) % BULB_SETS;
      beat.value = set;
    }, BEAT_MS);
    return () => {
      clearInterval(timer);
      beat.value = -1;
    };
  }, [beat, moving]);
  return beat;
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
