import { LinearGradient } from "expo-linear-gradient";
import { useEffect, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

/**
 * A community tile's reveal, in four beats on one clock (ms):
 * a gold comet sweeps past, the tile pops up large and tilted for a look, spins edge-on as it
 * drops into its slot, and lands white-hot gold that cools to its face with a burst of sparks.
 */
const POP = 180;
const HOLD = 440;
const FLY = 640;
const TOTAL = 1050;
/** The flop's three take turns: the next pops as the last one flies down, never on top of it. */
const FLOP_STAGGER = HOLD;
const FLOP_TILES = 3;

export function communityRevealDelayMs(index: number): number {
  return (index < FLOP_TILES ? index : 0) * FLOP_STAGGER;
}

const at = (ms: number) => ms / TOTAL;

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
  children: ReactNode;
}) {
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) return;
    progress.set(
      withDelay(
        delayMs,
        withTiming(1, { duration: TOTAL, easing: Easing.linear }),
      ),
    );
    return () => cancelAnimation(progress);
  }, [delayMs, progress, reduceMotion]);

  const lift = -height * 1.15;

  const tileStyle = useAnimatedStyle(() => {
    const p = progress.get();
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
      [0, at(HOLD), at(HOLD) + 0.07, at(FLY) + 0.06, 1],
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

  // The comet: a gold streak that sweeps across the slot just before the tile pops.
  const cometStyle = useAnimatedStyle(() => {
    const t = interpolate(progress.get(), [0, at(POP) + 0.05], [0, 1], "clamp");
    return {
      opacity: interpolate(t, [0, 0.2, 0.7, 1], [0, 1, 0.8, 0]),
      transform: [
        { translateY: lift },
        { translateX: interpolate(t, [0, 1], [-width * 2.4, width * 1.2]) },
        { rotateZ: "-18deg" },
        { scaleX: interpolate(t, [0, 0.5, 1], [0.5, 1.2, 0.3]) },
      ],
    };
  });

  return (
    <View style={styles.root}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.comet,
          { width: width * 3, top: height / 2 - 11 },
          cometStyle,
        ]}
      >
        <LinearGradient
          colors={["rgba(246,211,107,0)", "rgba(246,211,107,0.7)", "#fff6d8"]}
          end={{ x: 1, y: 0.5 }}
          start={{ x: 0, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      <Animated.View pointerEvents="none" style={[styles.ring, ringStyle]} />
      <Animated.View style={tileStyle}>
        <Animated.View pointerEvents="none" style={[styles.halo, haloStyle]} />
        {children}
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
  comet: {
    borderRadius: 11,
    height: 22,
    boxShadow: "0 0 16px 4px rgba(246,211,107,0.6)",
    left: 0,
    overflow: "hidden",
    position: "absolute",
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
