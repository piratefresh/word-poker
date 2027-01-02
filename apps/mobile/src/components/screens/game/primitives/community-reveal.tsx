import { useEffect, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

/**
 * A community tile's reveal, in three beats on one clock (ms):
 * the tile pops up large and tilted for a look, spins edge-on as it drops into its slot, and lands white-hot gold that cools to its face with a burst of sparks.
 */
const POP = 180;
const HOLD = 440;
const FLY = 640;
const TOTAL = 1050;
const FLASH_PEAK = HOLD / TOTAL + 0.07;
/** The flop's three take turns: the next pops as the last one flies down, never on top of it. */
const FLOP_STAGGER = HOLD;
const FLOP_TILES = 3;

export function communityRevealDelayMs(index: number): number {
  return (index < FLOP_TILES ? index : 0) * FLOP_STAGGER;
}

/** The last tile has landed and its sparks have cleared. */
export const FLOP_SETTLED_MS = communityRevealDelayMs(FLOP_TILES - 1) + TOTAL;

function at(ms: number): number {
  "worklet";
  return ms / TOTAL;
}

function easeInOutCubic(t: number) {
  "worklet";
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

/** Overshoots past 1 and settles back: the pop's bounce. */
function backOut(t: number) {
  "worklet";
  const c = 1.8;
  return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
}
const GOLD = "#f6d36b";
const SPARKS = [-150, -110, -70, -30, 10, 50, 200, 250];

function Spark({
  progress,
  angle,
  reach,
}: {
  progress: SharedValue<number>;
  angle: number;
  reach: number;
}) {
  const style = useAnimatedStyle(() => {
    const t = interpolate(progress.get(), [at(FLY), 1], [0, 1], "clamp");
    const radians = (angle * Math.PI) / 180;
    return {
      opacity: interpolate(t, [0, 0.05, 0.7, 1], [0, 1, 0.8, 0]),
      transform: [
        { translateX: Math.cos(radians) * reach * t },
        { translateY: Math.sin(radians) * reach * t + 10 * t * t },
        { scale: 1 - 0.6 * t },
      ],
    };
  });
  return <Animated.View pointerEvents="none" style={[styles.spark, style]} />;
}

export function CommunityReveal({
  delayMs,
  width,
  height,
  children,
}: {
  delayMs: number;
  width: number;
  height: number;
  children: (detail: number) => ReactNode;
}) {
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(reduceMotion ? 1 : 0);
  const [enlarged, setEnlarged] = useState(!reduceMotion);
  const [landed, setLanded] = useState(false);

  // iOS scales the already drawn glyphs. Start with twice the pixels for the pop,
  // then return to native size under the flash, before the letter becomes visible again.
  useAnimatedReaction(
    () => progress.get() >= FLASH_PEAK,
    (covered, previous) => {
      if (covered && previous === false) scheduleOnRN(setEnlarged, false);
    },
  );

  useEffect(() => {
    if (reduceMotion) return;
    progress.set(
      withDelay(
        delayMs,
        withTiming(1, { duration: TOTAL, easing: Easing.linear }),
      ),
    );
    // If the native flip gets interrupted on a transparent frame, the letter still has to show.
    const end = setTimeout(() => setLanded(true), delayMs + TOTAL);
    return () => {
      clearTimeout(end);
      cancelAnimation(progress);
    };
  }, [delayMs, progress, reduceMotion]);

  const lift = -height * 1.15;

  const tileStyle = useAnimatedStyle(() => {
    const p = progress.get();
    // The flash and sparks outlive the flip. Drop its perspective as soon as the tile lands.
    if (p >= at(FLY)) return { opacity: 1, transform: [] };
    // The fly eases in and out on its own, so it snaps down rather than drifting.
    const fly = easeInOutCubic(
      interpolate(p, [at(HOLD), at(FLY)], [0, 1], "clamp"),
    );
    const pop = backOut(
      interpolate(p, [0, at(POP)], [0, 1], "clamp"),
    );
    const hold = interpolate(p, [at(POP), at(HOLD)], [0, 1], "clamp");
    const heroScale = 0.4 + 1.5 * pop - 0.06 * hold;
    return {
      opacity: interpolate(p, [0, 0.02], [0, 1], "clamp"),
      transform: [
        { perspective: 700 },
        { translateY: lift * (1 - fly) - 4 * hold * (1 - fly) },
        { scale: heroScale + (1 - heroScale) * fly },
        { rotateZ: `${(-9 + 3 * hold) * (1 - fly)}deg` },
        { rotateY: `${360 * fly}deg` },
      ],
    };
  });

  // The gold rim behind the tile while it is shown off.
  const haloStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      progress.get(),
      [0, at(POP), at(HOLD), at(FLY)],
      [0, 1, 0.9, 0],
      "clamp",
    ),
  }));

  // The tile turns white-hot before it goes edge-on (so its mirrored back never shows), and cools to its face once it has landed.
  const flashStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      progress.get(),
      [0, at(HOLD), FLASH_PEAK, at(FLY) + 0.06, 1],
      [0, 0, 0.97, 0.9, 0],
      "clamp",
    ),
  }));

  // The landing ring spreads from the slot.
  const ringStyle = useAnimatedStyle(() => {
    const t = interpolate(progress.get(), [at(FLY), 1], [0, 1], "clamp");
    return {
      opacity: t === 0 ? 0 : 0.9 * (1 - t),
      transform: [{ scale: 1 + 0.45 * t }],
    };
  });

  if (landed) return <>{children(1)}</>;
  return (
    <View style={styles.root}>
      <Animated.View pointerEvents="none" style={[styles.ring, ringStyle]} />
      <Animated.View style={[enlarged && { width, height }, tileStyle]}>
        <Animated.View pointerEvents="none" style={[styles.halo, haloStyle]} />
        <View style={enlarged && styles.doubleSize}>{children(enlarged ? 2 : 1)}</View>
        <Animated.View
          pointerEvents="none"
          style={[styles.flash, flashStyle]}
        />
      </Animated.View>
      {reduceMotion
        ? null
        : SPARKS.map((angle, index) => (
            <View
              key={angle}
              pointerEvents="none"
              style={[styles.sparkOrigin, { left: width / 2, top: height / 2 }]}
            >
              <Spark
                angle={angle}
                progress={progress}
                reach={width * (0.7 + (index % 3) * 0.25)}
              />
            </View>
          ))}
    </View>
  );
}

const styles = StyleSheet.create({
  // Above its neighbours, so the shown-off tile is never under the next slot.
  root: { zIndex: 10 },
  doubleSize: {
    position: "absolute",
    left: "-50%",
    top: "-50%",
    width: "200%",
    height: "200%",
    transform: [{ scale: 0.5 }],
  },
  halo: {
    borderColor: GOLD,
    borderRadius: 10,
    borderWidth: 2,
    bottom: -4,
    boxShadow: `0 0 18px 6px rgba(246,211,107,0.75)`,
    left: -4,
    position: "absolute",
    right: -4,
    top: -4,
  },
  flash: {
    backgroundColor: "#fff1bf",
    borderRadius: 7,
    bottom: 0,
    boxShadow: `0 0 22px 8px rgba(246,211,107,0.9)`,
    left: 0,
    position: "absolute",
    right: 0,
    top: 0,
  },
  ring: {
    borderColor: GOLD,
    borderRadius: 10,
    borderWidth: 2,
    bottom: -3,
    left: -3,
    position: "absolute",
    right: -3,
    top: -3,
  },
  sparkOrigin: { height: 0, position: "absolute", width: 0 },
  spark: {
    backgroundColor: "#fff3c4",
    borderRadius: 2,
    boxShadow: `0 0 6px 2px rgba(246,211,107,0.9)`,
    height: 4,
    left: -2,
    position: "absolute",
    top: -2,
    width: 4,
  },
});
