import type { QuestId } from "@wordpoker/contracts";
import { useEffect, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";

import { useReduceMotion } from "@/components/hud/use-reduce-motion";

/** Time to recognise the quest before its TV goes. */
const HOLD_MS = 900;
const OFF_MS = 560;
/** A quest pays once, so its TV switches off once, however often the screen is opened. */
const played = new Set<QuestId>();

/**
 * The open quest's picture over its paid one, for a quest that has just paid: it holds for a moment,
 * then collapses to a bright line and a dot like an old TV. The paid screen is beneath it all along.
 *
 * `play` counts only as the TV turns paid: the quest's state can arrive before the claim that paid it,
 * and a TV already seen as paid must not light up again.
 */
export function SwitchOff({ id, play, children }: { id: QuestId; play: boolean; children: ReactNode }) {
  const still = useReduceMotion();
  const [over, setOver] = useState(() => !play || played.has(id));
  const off = useSharedValue(0);
  const running = !over && !still;

  useEffect(() => {
    if (!running) return;
    off.value = withDelay(HOLD_MS, withTiming(1, { duration: OFF_MS, easing: Easing.in(Easing.quad) }));
    const timer = setTimeout(() => {
      played.add(id);
      setOver(true);
    }, HOLD_MS + OFF_MS);
    return () => clearTimeout(timer);
  }, [id, off, running]);

  const picture = useAnimatedStyle(() => ({
    transform: [
      { scaleX: off.value < 0.6 ? 1 : Math.max(0.001, 1 - (off.value - 0.6) / 0.4) },
      { scaleY: off.value < 0.6 ? 1 - (off.value / 0.6) * 0.98 : 0.02 },
    ],
  }));
  const flash = useAnimatedStyle(() => ({ opacity: Math.min(0.9, off.value * 1.5) }));

  if (!running) return null;
  return (
    <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.cover} testID={`quest-switch-off-${id}`}>
      <Animated.View style={[styles.fill, picture]}>
        {children}
        <Animated.View style={[styles.cover, styles.flash, flash]} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { ...StyleSheet.absoluteFill, pointerEvents: "none" },
  fill: { flex: 1 },
  flash: { backgroundColor: "#fff6e7" },
});
