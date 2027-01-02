import type { QuestId } from "@wordpoker/contracts";
import { useEffect, useState, type ReactElement, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";

import { useReduceMotion } from "@/components/hud/use-reduce-motion";

/** Time to recognise the quest before its TV goes. */
const HOLD_MS = 900;
const OFF_MS = 560;
// Each claim supplies its own immutable completion array. Remember playback
// across screen visits only while the provider holds that particular award.
const played = new WeakMap<readonly QuestId[], Set<QuestId>>();

interface SwitchOffProps {
  readonly id: QuestId;
  readonly justPaid: readonly QuestId[];
  readonly inView: boolean;
  readonly children: ReactNode;
}

/**
 * Only the transition to paid counts. A late claim must not light up an
 * already dim TV. Only a new award needs a motion listener or animation.
 */
export function SwitchOff(props: SwitchOffProps): ReactElement | null {
  const { id, justPaid } = props;
  const [award] = useState(() => justPaid.includes(id) && !played.get(justPaid)?.has(id) ? justPaid : null);
  return award ? <LitScreen {...props} justPaid={award} /> : null;
}

/** Hold the receipt in colour, then collapse it to a line and a dot over the dim one. */
function LitScreen({ id, justPaid, inView, children }: SwitchOffProps) {
  const still = useReduceMotion();
  const [over, setOver] = useState(still);
  const off = useSharedValue(0);
  const running = inView && !over && !still;
  if (still && !over) setOver(true);

  useEffect(() => {
    if (!running) return;
    const seen = played.get(justPaid) ?? new Set<QuestId>();
    seen.add(id);
    played.set(justPaid, seen);
    off.value = withDelay(HOLD_MS, withTiming(1, { duration: OFF_MS, easing: Easing.in(Easing.quad) }));
    const timer = setTimeout(() => setOver(true), HOLD_MS + OFF_MS);
    return () => {
      clearTimeout(timer);
      cancelAnimation(off);
    };
  }, [id, justPaid, off, running]);

  const picture = useAnimatedStyle(() => ({
    transform: [
      { scaleX: off.value < 0.6 ? 1 : Math.max(0.001, 1 - (off.value - 0.6) / 0.4) },
      { scaleY: off.value < 0.6 ? 1 - (off.value / 0.6) * 0.98 : 0.02 },
    ],
  }));
  const flash = useAnimatedStyle(() => ({ opacity: Math.min(0.9, off.value * 1.5) }));

  if (over || still) return null;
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
