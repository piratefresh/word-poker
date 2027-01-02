import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated";

import { useBulbLights, useNeonDip, type BulbLights } from "../hooks/use-show-lights";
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

/** The wall with one set of bulbs switched off, each drawn over the still in turn. */
const BULBS_DARK = [
  require("@/assets/images/ui/v2/quests/wall-bulbs-0.webp"),
  require("@/assets/images/ui/v2/quests/wall-bulbs-1.webp"),
  require("@/assets/images/ui/v2/quests/wall-bulbs-2.webp"),
] as const;
/** Where the wall's dark sign was cropped from, as shares of the still. */
const WALL_SIGN = { left: 800 / 2200, top: 60 / 1100, width: 600 / 2200, height: 240 / 1100 } as const;

/** The sign's still reaches past its frame by its own glow. */
const CROWN = { width: 3 / 2.02, height: 1.8 / 0.82 } as const;

/**
 * The still artwork behind Quests, rendered from the club's Blender kit: the whole TV wall in a large
 * browser window, and elsewhere the room and sign over a plain cabinet. It is decoration: every word
 * and control is native and sits on top.
 *
 * The camera never moves, so the lights are stills too: the same view with some of them switched off,
 * faded in and out over the lit one.
 */
export function QuestsBackdrop({ width, height, layout, wall }: { width: number; height: number; layout: QuestsLayout; wall?: QuestsWall }) {
  const { sign, streak, deck } = layout;
  const crown: Box = {
    left: sign.left - ((CROWN.width - 1) / 2) * sign.width,
    top: sign.top - ((CROWN.height - 1) / 2) * sign.height,
    width: sign.width * CROWN.width,
    height: sign.height * CROWN.height,
  };
  const lights = useBulbLights();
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
          {BULBS_DARK.map((source, set) => (
            <DarkBulbs box={wall.art} key={set} lights={lights} set={set} source={source} />
          ))}
          <DarkSign box={signOn(wall.art)} dip={dip} source={ART.wallDark} />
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

function DarkBulbs({ lights, set, source, box }: { lights: BulbLights; set: number; source: number; box: Box }) {
  const shown = useAnimatedStyle(() => ({ opacity: lights.set.value === set ? lights.dim.value : 0 }));
  return (
    <Animated.View style={[styles.art, box, shown]}>
      <Image contentFit="fill" source={source} style={styles.fill} />
    </Animated.View>
  );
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
