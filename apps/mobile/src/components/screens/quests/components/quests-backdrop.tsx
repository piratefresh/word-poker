import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";

import type { Box, QuestsLayout } from "../quests-layout";
import type { QuestsWall } from "../quests-wall";

const ART = {
  wall: require("@/assets/images/ui/v2/quests/wall.webp"),
  room: require("@/assets/images/ui/v2/quests/room.webp"),
  crown: require("@/assets/images/ui/v2/quests/crown.webp"),
  streak: require("@/assets/images/ui/v2/quests/streak.webp"),
} as const;

/** The sign's still reaches past its frame by its own glow. */
const CROWN = { width: 3 / 2.02, height: 1.8 / 0.82 } as const;

/**
 * The still artwork behind Quests, rendered from the club's Blender kit: the whole TV wall in a large
 * browser window, and elsewhere the room and sign over a plain cabinet. It is decoration: every word
 * and control is native and sits on top.
 */
export function QuestsBackdrop({ width, height, layout, wall }: { width: number; height: number; layout: QuestsLayout; wall?: QuestsWall }) {
  const { sign, streak, deck } = layout;
  const crown: Box = {
    left: sign.left - ((CROWN.width - 1) / 2) * sign.width,
    top: sign.top - ((CROWN.height - 1) / 2) * sign.height,
    width: sign.width * CROWN.width,
    height: sign.height * CROWN.height,
  };
  return (
    <View
      accessibilityElementsHidden
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, styles.passive]}
      testID="quests-backdrop"
    >
      {wall ? (
        <Image contentFit="fill" source={ART.wall} style={[styles.art, wall.art]} />
      ) : (
        <>
          <Image contentFit="cover" contentPosition="bottom" source={ART.room} style={[styles.art, { left: 0, top: 0, width, height: deck.top }]} />
          <Image contentFit="fill" source={ART.crown} style={[styles.art, crown]} />
          <Image contentFit="fill" source={ART.streak} style={[styles.art, streak]} />
          <View style={[styles.art, styles.cabinet, { left: 0, top: deck.top - 6, width, height: height - deck.top + 6 }]} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  passive: { overflow: "hidden", pointerEvents: "none" },
  art: { position: "absolute" },
  cabinet: { borderTopWidth: 5, borderTopColor: "#e9a243", backgroundColor: "#2b0f38" },
});
