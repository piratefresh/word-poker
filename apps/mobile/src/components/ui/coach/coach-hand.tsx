import { SymbolView } from "expo-symbols";
import { useEffect, type JSX } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { palette } from "@/constants/theme";

/** A point in the parent's own coordinates. */
export interface HandPoint {
  readonly x: number;
  readonly y: number;
}

const HAND = 38;
const RING = 30;
const PRESS = { duration: 140 };
const GLIDE = { duration: 800, easing: Easing.inOut(Easing.cubic) };

/**
 * A pointing hand that shows a gesture where it should be made (STO-1208): with `to` absent it
 * taps `from` over and over; with `to` it presses `from`, carries it to `to`, lifts, fades and
 * again. The fingertip sits on the point, a ring marks the press. Absolutely placed in its parent,
 * takes no touch, and stands still for a player who asked for reduced motion.
 */
export function CoachHand({ from, to }: { from: HandPoint; to?: HandPoint }): JSX.Element {
  const reduced = useReducedMotion();
  const x = useSharedValue(from.x);
  const y = useSharedValue(from.y);
  /** 0 lifted, 1 pressed: the ring shows the touch, the hand dips into it. */
  const press = useSharedValue(0);
  const opacity = useSharedValue(1);

  useEffect(() => {
    x.set(from.x);
    y.set(from.y);
    press.set(0);
    opacity.set(1);
    if (reduced) return;
    if (to === undefined) {
      // A tap: press and lift, then rest a beat.
      press.set(
        withRepeat(withSequence(withTiming(1, PRESS), withTiming(0, PRESS), withDelay(700, withTiming(0, PRESS))), -1),
      );
      return;
    }
    // A drag: appear on the point, press, carry it, lift, fade, and again.
    const carry = (start: number, end: number) =>
      withRepeat(
        withSequence(
          withDelay(200 + PRESS.duration, withTiming(end, GLIDE)),
          withDelay(PRESS.duration + 700, withTiming(start, { duration: 0 })),
        ),
        -1,
      );
    x.set(carry(from.x, to.x));
    y.set(carry(from.y, to.y));
    opacity.set(
      withRepeat(
        withSequence(
          withTiming(1, { duration: 200 }),
          withDelay(PRESS.duration + GLIDE.duration + PRESS.duration, withTiming(0, { duration: 300 })),
          withDelay(400, withTiming(0, { duration: 0 })),
        ),
        -1,
      ),
    );
    press.set(
      withRepeat(
        withSequence(
          withDelay(200, withTiming(1, PRESS)),
          withDelay(GLIDE.duration, withTiming(0, PRESS)),
          withDelay(700, withTiming(0, { duration: 0 })),
        ),
        -1,
      ),
    );
  }, [from.x, from.y, opacity, press, reduced, to, x, y]);

  const point = useAnimatedStyle(() => ({ left: x.get(), opacity: opacity.get(), top: y.get() }));
  const ring = useAnimatedStyle(() => ({
    opacity: press.get() * 0.9,
    transform: [{ scale: 0.6 + press.get() * 0.4 }],
  }));
  const hand = useAnimatedStyle(() => ({
    transform: [{ translateY: press.get() * -3 }, { scale: 1 - press.get() * 0.08 }],
  }));

  return (
    <Animated.View pointerEvents="none" style={[styles.point, point]} testID="coach-hand">
      <Animated.View style={[styles.ring, ring]} />
      <Animated.View style={[styles.hand, hand]}>
        <View style={styles.handShadow}>
          <SymbolView
            name={{ ios: "hand.point.up.left.fill", android: "touch_app", web: "touch_app" }}
            size={HAND}
            tintColor={palette.cream100}
          />
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // A zero-size anchor at the touch point; the ring centres on it and the hand hangs from it.
  point: { height: 0, position: "absolute", width: 0 },
  ring: {
    backgroundColor: "rgba(255,255,255,0.35)",
    borderColor: palette.gold200,
    borderRadius: RING / 2,
    borderWidth: 2,
    height: RING,
    left: -RING / 2,
    position: "absolute",
    top: -RING / 2,
    width: RING,
  },
  // The symbol's fingertip sits near its top left, so it is pulled up and left onto the point.
  hand: { left: -HAND * 0.3, position: "absolute", top: -HAND * 0.08 },
  handShadow: {
    shadowColor: palette.felt900,
    shadowOffset: { height: 2, width: 0 },
    shadowOpacity: 0.55,
    shadowRadius: 3,
  },
});
