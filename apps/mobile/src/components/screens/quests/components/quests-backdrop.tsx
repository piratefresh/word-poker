import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated";

import { useNeonDip } from "../hooks/use-neon-dip";
import type { Box, QuestsLayout } from "../quests-layout";
import type { QuestsWall } from "../quests-wall";

const ART = {
  wall: require("@/assets/images/ui/v2/quests/wall.webp"),
  crown: require("@/assets/images/ui/v2/quests/crown.webp"),
  crownDark: require("@/assets/images/ui/v2/quests/crown-neon-off.webp"),
  wallDark: require("@/assets/images/ui/v2/quests/wall-neon-off.webp"),
  streak: require("@/assets/images/ui/v2/quests/streak.webp"),
} as const;

/** Where the wall's dark sign was cropped from, as shares of the still. */
const WALL_SIGN = { left: 800 / 2200, top: 60 / 1100, width: 600 / 2200, height: 240 / 1100 } as const;

/** The sign's still reaches past its frame by its own glow. */
const CROWN = { width: 3 / 2.02, height: 1.8 / 0.82 } as const;

/**
 * The still artwork behind Quests, rendered from the club's Blender kit: the whole TV wall in a large
 * browser window, and elsewhere the sign over a plain cabinet. It is decoration: every word
 * and control is native and sits on top.
 *
 * The camera never moves, so the sign's flicker is a still too: the same view with the neon off, faded
 * in and out over the lit one.
 */
export function QuestsBackdrop({ width, height, layout, wall }: { width: number; height: number; layout: QuestsLayout; wall?: QuestsWall }) {
  const { sign, streak, deck } = layout;
  const crown: Box = {
    left: sign.left - ((CROWN.width - 1) / 2) * sign.width,
    top: sign.top - ((CROWN.height - 1) / 2) * sign.height,
    width: sign.width * CROWN.width,
    height: sign.height * CROWN.height,
  };
  const dip = useNeonDip();
  return (
    <View
      accessibilityElementsHidden
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, styles.passive]}
      testID="quests-backdrop"
    >
      <LinearGradient colors={["#100e2c", "#451b4d", "#190e2b"]} style={StyleSheet.absoluteFill} />
      {wall ? (
        <View style={[styles.art, wall.art]}>
          <Image contentFit="fill" source={ART.wall} style={styles.fill} />
          <DarkSign box={signOn(wall.art)} dip={dip} source={ART.wallDark} />
          {/* The still lets the skyline through at the joins. Cover only the two
              hairlines, in the same 2200 × 1100 coordinates as the glass. */}
          {[900, 1300].map((x) => (
            <LinearGradient
              colors={["#38154e", "#1c0a31"]}
              key={x}
              style={[styles.art, {
                left: (x - 2) * wall.art.width / 2200,
                top: 220 * wall.scale,
                width: 4 * wall.art.width / 2200,
                height: 630 * wall.scale,
              }]}
            />
          ))}
        </View>
      ) : (
        <>
          <Image contentFit="fill" source={ART.crown} style={[styles.art, crown]} />
          <DarkSign box={crown} dip={dip} source={ART.crownDark} />
          <Image contentFit="fill" source={ART.streak} style={[styles.art, streak]} />
          <View style={[styles.art, styles.cabinet, { left: 0, top: deck.top - 6, width, height: height - deck.top + 6 }]} />
        </>
      )}
    </View>
  );
}

function signOn(art: Box): Box {
  return {
    left: WALL_SIGN.left * art.width,
    top: WALL_SIGN.top * art.height,
    width: WALL_SIGN.width * art.width,
    height: WALL_SIGN.height * art.height,
  };
}

function DarkSign({ dip, source, box }: { dip: SharedValue<number>; source: number; box: Box }) {
  const shown = useAnimatedStyle(() => ({ opacity: dip.value }));
  return (
    <Animated.View style={[styles.art, box, shown]}>
      <Image contentFit="fill" source={source} style={styles.fill} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  passive: { overflow: "hidden", pointerEvents: "none" },
  art: { position: "absolute" },
  fill: { width: "100%", height: "100%" },
  cabinet: { borderTopWidth: 5, borderTopColor: "#e9a243", backgroundColor: "#2b0f38" },
});
