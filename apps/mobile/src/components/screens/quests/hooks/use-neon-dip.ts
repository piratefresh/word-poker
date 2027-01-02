import { useEffect } from "react";
import { useSharedValue, withSequence, withTiming, type SharedValue } from "react-native-reanimated";

import { useReduceMotion } from "@/components/hud/use-reduce-motion";
import { useLoopsEnabled } from "@/motion";

const FLICKER_MS = 9000;

/** Whether the sign flickers: not under reduced motion, and not behind another screen or app. */
function useShowLights(): boolean {
  const still = useReduceMotion();
  return useLoopsEnabled() && !still;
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
