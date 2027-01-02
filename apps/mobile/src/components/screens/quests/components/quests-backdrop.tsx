import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated";

import { useNeonDip } from "../hooks/use-neon-dip";
import type { Box, QuestsLayout } from "../quests-layout";
import type { QuestsWall } from "../quests-wall";

const ART = {
  wall: require("@/assets/images/ui/v2/quests/wall.webp"),
  room: require("@/assets/images/ui/v2/quests/room.webp"),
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
 * browser window, and elsewhere the room and sign over a plain cabinet. It is decoration: every word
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
      {wall ? (
        <>
          <Image contentFit="fill" source={ART.wall} style={[styles.art, wall.art]} />
          <DarkSign box={signOn(wall.art)} dip={dip} source={ART.wallDark} />
          {/* The still lets the skyline through at the joins. Cover only the two
              hairlines, in the same 2200 × 1100 coordinates as the glass. */}
          {[900, 1300].map((x) => (
            <LinearGradient
              colors={["#38154e", "#1c0a31"]}
              key={x}
              style={[styles.art, {
                left: wall.art.left + (x - 2) * wall.scale,
                top: wall.art.top + 220 * wall.scale,
                width: 4 * wall.scale,
                height: 632 * wall.scale,
              }]}
            />
          ))}
        </>
      ) : (
        <>
          <Image contentFit="cover" contentPosition="bottom" source={ART.room} style={[styles.art, { left: 0, top: 0, width, height: deck.top }]} />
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
    left: art.left + WALL_SIGN.left * art.width,
    top: art.top + WALL_SIGN.top * art.height,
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
