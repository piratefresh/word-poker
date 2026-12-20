import { memo } from "react";
import { StyleSheet } from "react-native";
import Animated, { interpolate, useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop } from "react-native-svg";

type BeamProps = { progress: SharedValue<number>; width: number; height: number };

// A perspective fan. The narrow ends stay near the vanishing point as the viewer travels up.
const streaks = Array.from({ length: 40 }, (_, i) => {
  const angle = i * 137.508;
  const radius = 50 + (i * 73) % 365;
  const length = 12 + (i * 47) % 145;
  const color = ["#fff6ba", "#79faff", "#f791ff", "#ccfcff"][i % 4];
  // Android allocates a full-canvas bitmap for every translucent SVG group.
  const alpha = 0.42 + (i % 5) * 0.13;
  return (
    <G key={i} rotation={angle}>
      <Path d={`M${radius} 0 l${length} -5 v10 Z`} fill={color} fillOpacity={alpha * 0.24} />
      <Path d={`M${radius} 0 l${length} -1.4 v2.8 Z`} fill={color} fillOpacity={alpha} />
      <Circle cx={radius + length} cy={0} r={i % 3 + 1} fill="#ffffff" fillOpacity={alpha} />
    </G>
  );
});

function Trails({ progress, delay, size }: Pick<BeamProps, "progress"> & { delay: number; size: number }) {
  const flight = useAnimatedStyle(() => {
    const t = progress.get() - delay;
    return {
      opacity: interpolate(t, [0, 0.1, 0.33, 0.5], [0, 1, 1, 0], "clamp"),
      transform: [
        { rotate: `${delay * 240 + t * 35}deg` },
        { scale: 0.12 + 12 * Math.max(0, Math.min(t, 0.5)) ** 2 },
      ],
    };
  });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, flight]}>
      <Svg width={size} height={size} viewBox="-500 -500 1000 1000">{streaks}</Svg>
    </Animated.View>
  );
}

export const SoloBeam = memo(function SoloBeam({ progress, width, height }: BeamProps) {
  const size = Math.max(width, height);
  // Keep the beam laid out between trips so Android doesn't rebuild it on the first frame.
  const veil = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0.02, 0.19, 0.64, 0.91], [0, 1, 1, 0], "clamp"),
  }));
  const light = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0.18, 0.45], [0, 1], "clamp"),
    transform: [
      { translateY: height * interpolate(progress.get(), [0.08, 0.34, 0.6], [-0.55, -0.23, 0], "clamp") },
      { scale: interpolate(progress.get(), [0.06, 0.34, 0.54, 0.68, 0.9], [0.38, 0.85, 1, 2.9, 3.4], "clamp") },
    ],
  }));
  const shaft = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0.02, 0.18, 0.32, 0.52], [0, 1, 1, 0], "clamp"),
    transform: [{ scaleX: interpolate(progress.get(), [0.06, 0.28, 0.49], [0.05, 1, 3], "clamp") }],
  }));
  return (
    <Animated.View pointerEvents="none" aria-hidden style={[styles.beam, { width, height }, veil]}>
      <Animated.View style={[StyleSheet.absoluteFill, shaft]}>
        <Svg width={width} height={height} viewBox="0 0 100 100" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id="beam-column" x1="0%" x2="100%" y1="0%" y2="0%">
              <Stop offset="0" stopColor="#324aff" stopOpacity={0} />
              <Stop offset="0.32" stopColor="#68faff" stopOpacity={0.55} />
              <Stop offset="0.5" stopColor="#e2ffff" stopOpacity={0.94} />
              <Stop offset="0.68" stopColor="#68faff" stopOpacity={0.55} />
              <Stop offset="1" stopColor="#324aff" stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Path d="M22 0 H78 L126 100 H-26Z" fill="url(#beam-column)" />
          <Path d="M32 0 L0 91 L34 0 M68 0 L100 91 L66 0 M42 0 L21 85 L43 0 M58 0 L79 85 L57 0" fill="#e2ffff" opacity={0.7} />
        </Svg>
      </Animated.View>
      <Animated.View style={[{ width: size, height: size }, light]}>
        <Svg width={size} height={size} viewBox="0 0 100 100">
          <Defs>
            <RadialGradient id="solo-light" cx="50%" cy="50%" rx="50%" ry="50%">
              <Stop offset="0" stopColor="#fffde9" />
              <Stop offset="0.08" stopColor="#e4ffff" />
              <Stop offset="0.18" stopColor="#72ecff" stopOpacity={0.96} />
              <Stop offset="0.34" stopColor="#ae87ff" stopOpacity={0.76} />
              <Stop offset="0.42" stopColor="#5375ff" stopOpacity={0.86} />
              <Stop offset="0.65" stopColor="#8e49fc" stopOpacity={0.48} />
              <Stop offset="1" stopColor="#341790" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width="100" height="100" fill="url(#solo-light)" />
        </Svg>
        <Trails progress={progress} delay={0.12} size={size} />
        <Trails progress={progress} delay={0.32} size={size} />
      </Animated.View>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  beam: { position: "absolute", top: 0, left: 0, alignItems: "center", justifyContent: "center", overflow: "hidden" },
});
