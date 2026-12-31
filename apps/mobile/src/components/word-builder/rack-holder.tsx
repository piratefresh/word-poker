import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, View } from "react-native";

import { HOLDER } from "./rack-holder-box";

export interface RackHolderProps {
  width: number;
  tileHeight: number;
}

/** The first tile lands before the stack swaps screens. A native view keeps the wood
 * under it even on Android, where the outgoing canvas loses its texture on detach. */
export function RackHolder({ width, tileHeight }: RackHolderProps) {
  const height = HOLDER.top + tileHeight + HOLDER.ledge;
  const ledgeTop = HOLDER.top + tileHeight - 2;
  return (
    <View pointerEvents="none" style={[styles.holder, { width: width + 2 * HOLDER.side, height }]}>
      <LinearGradient colors={["#c48a4e", "#a2692f", "#6e4120"]} style={styles.wall}>
        <View style={styles.rim} />
      </LinearGradient>
      <View style={[styles.groove, { top: ledgeTop - 3 }]} />
      <LinearGradient colors={["#d9a05f", "#b87a3c", "#8a5a2a"]} style={[styles.ledge, { top: ledgeTop }]}>
        <View style={styles.lip} />
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  holder: { position: "absolute", left: -HOLDER.side, top: -HOLDER.top },
  wall: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 6,
    borderRadius: 8,
    boxShadow: "0 5px 6px rgba(10,4,0,0.55)",
  },
  rim: { height: 1.5, marginTop: 1, marginHorizontal: 8, backgroundColor: "rgba(255,226,170,0.45)" },
  groove: { position: "absolute", left: 0, right: 0, height: 3, backgroundColor: "rgba(20,8,0,0.55)" },
  ledge: { position: "absolute", left: 0, right: 0, bottom: 0, borderRadius: 6 },
  lip: { height: 1.5, marginTop: 1, marginHorizontal: 6, backgroundColor: "rgba(255,236,196,0.55)" },
});
