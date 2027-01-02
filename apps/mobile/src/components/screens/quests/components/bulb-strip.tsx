import { Image } from "expo-image";
import { useState } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";

import { BULB_SETS, useBulbBeat, useShowLights } from "../hooks/use-show-lights";
import { BULB_STRIP } from "../quests-layout";

/** Six bulbs, and the same six with every third one switched off, rendered from the wall's model. */
const LIT = require("@/assets/images/ui/v2/quests/bulb-strip.png");
const DARK = require("@/assets/images/ui/v2/quests/bulb-strip-off.png");
const LENGTH = { height: 162, bulbs: 6 } as const;
const SPACING = LENGTH.height / LENGTH.bulbs;

/** The marquee bulbs beside the cabinet. One dark bulb in three steps down the strip. */
export function BulbStrip({ style }: { style?: StyleProp<ViewStyle> }) {
  const moving = useShowLights();
  const beat = useBulbBeat();
  const [height, setHeight] = useState(0);
  const step = useAnimatedStyle(() => ({
    opacity: beat.value < 0 ? 0 : 1,
    transform: [{ translateY: Math.max(0, beat.value) * SPACING }],
  }));
  return (
    <View onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)} style={[styles.strip, style]}>
      <Lengths height={height} source={LIT} />
      {moving ? (
        // Starts three bulbs early, so the strip's top is covered at every step.
        <Animated.View style={[styles.dark, step]}>
          <Lengths height={height + BULB_SETS * SPACING} source={DARK} />
        </Animated.View>
      ) : null}
    </View>
  );
}

function Lengths({ source, height }: { source: number; height: number }) {
  return Array.from({ length: Math.ceil(height / LENGTH.height) }, (_, index) => (
    <Image contentFit="fill" key={index} source={source} style={styles.length} />
  ));
}

const styles = StyleSheet.create({
  strip: { width: BULB_STRIP, overflow: "hidden", pointerEvents: "none" },
  length: { width: BULB_STRIP, height: LENGTH.height },
  dark: { position: "absolute", left: 0, top: -BULB_SETS * SPACING },
});
