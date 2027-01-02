/**
 * club-room.tsx — the still room behind the VIP Club (STO-1384): a strip of club wall, the plank
 * wall below it, and the red curtain with the neon sign hung over its swags. Decoration only; the live 3D is STO-1383.
 */

import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, View } from "react-native";

import type { ClubLayout } from "./club-layout";
import { ROOM_ART } from "./vip-art";

/** width / height of the stills. */
const WALL_ASPECT = 3600 / 276;
const SIGN_ASPECT = 808 / 247;
const PLANK = 100;

export function ClubRoom({ height, layout, top, width }: { height: number; layout: ClubLayout; top: number; width: number }) {
  const bandHeight = layout.band;
  const wallWidth = Math.max(width, bandHeight * WALL_ASPECT);
  const planks = Math.ceil(Math.max(0, height - top - bandHeight) / PLANK);
  return (
    <View aria-hidden pointerEvents="none" style={StyleSheet.absoluteFill} testID="vip-room">
      <LinearGradient colors={["#4b2070", "#3a1a58", "#2b1344"]} style={StyleSheet.absoluteFill} />
      {Array.from({ length: planks }, (_, i) => (
        <View key={i} style={[styles.seam, { top: top + bandHeight + (i + 0.55) * PLANK }]} />
      ))}
      <View style={[styles.band, { height: top + bandHeight }]}>
        <Image contentFit="cover" source={ROOM_ART.wall} style={{ height: bandHeight, marginLeft: (width - wallWidth) / 2, marginTop: top, width: wallWidth }} />
      </View>
    </View>
  );
}

/** The curtain and sign hang in front of the lists, so they slide behind. */
export function ClubDrapes({ layout, top, width }: { layout: ClubLayout; top: number; width: number }) {
  const signWidth = layout.sign * SIGN_ASPECT;
  const swags = Math.max(2, Math.round(width / (layout.valance * 7)));
  return (
    <View aria-hidden pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Image contentFit="cover" contentPosition="bottom" source={ROOM_ART.drape} style={[styles.drape, { left: 0, width: layout.drape }]} />
      <Image contentFit="cover" contentPosition="bottom" source={ROOM_ART.drape} style={[styles.drape, { right: 0, width: layout.drape }]} />
      <View style={[styles.header, { height: top }]} />
      <View style={[styles.swags, { top }]}>
        {Array.from({ length: swags }, (_, i) => (
          <Image contentFit="fill" key={i} source={ROOM_ART.valance} style={{ height: layout.valance, width: width / swags }} />
        ))}
      </View>
      <View style={[styles.sign, { height: layout.sign, left: (width - signWidth) / 2, top: top + (layout.band - layout.sign) / 2, width: signWidth }]} testID="vip-sign">
        <Image contentFit="fill" source={ROOM_ART.sign} style={StyleSheet.absoluteFill} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  band: { backgroundColor: "#241c55", left: 0, overflow: "hidden", position: "absolute", right: 0, top: 0 },
  seam: { backgroundColor: "rgba(20, 6, 38, 0.5)", height: 2, left: 0, position: "absolute", right: 0 },
  drape: { bottom: 0, position: "absolute", top: 0 },
  header: { backgroundColor: "#7c1228" },
  sign: { boxShadow: "0px 0px 22px rgba(255, 47, 120, 0.6), 0px 4px 6px rgba(12, 4, 42, 0.7)", position: "absolute" },
  swags: { flexDirection: "row", left: 0, position: "absolute", right: 0 },
});
