/** brass.tsx — the chip case's brass-rimmed panel, its dark inset, and the raised key (STO-1384). */

import { LinearGradient } from "expo-linear-gradient";
import type { ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

const PANEL = ["#5a2482", "#431a68", "#34134f"] as const;
const PLAQUE = ["#1f2c63", "#111a40"] as const;

/** `plaque` is the slim navy bar the tabs and the list's heading sit on. */
export function Brass({ children, plaque = false, style }: { children: ReactNode; plaque?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <LinearGradient colors={["#ffdc86", "#a85f24", "#d98f3c"]} locations={[0, 0.35, 1]} style={[styles.rim, plaque && styles.plaqueRim]}>
      <View style={[styles.groove, plaque && styles.plaqueGroove]}>
        <LinearGradient colors={plaque ? PLAQUE : PANEL} style={[styles.face, plaque && styles.plaqueFace, style]}>
          {children}
        </LinearGradient>
      </View>
    </LinearGradient>
  );
}

export function Well({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.well, style]}>{children}</View>;
}

/** The face of a control: gold when chosen, raised violet when not. */
export function KeyFace({ chosen }: { chosen: boolean }) {
  return <LinearGradient colors={chosen ? ["#ffe08a", "#e9a63c"] : ["#4d4a8f", "#2f2c66"]} style={[StyleSheet.absoluteFill, styles.key, chosen && styles.keyOn]} />;
}

const styles = StyleSheet.create({
  rim: { borderRadius: 16, boxShadow: "1px 5px 8px rgba(12, 4, 42, 0.6)", padding: 6 },
  groove: { backgroundColor: "#4a2212", borderRadius: 11, padding: 2 },
  face: { borderColor: "#ffc85c", borderRadius: 10, borderWidth: 2 },
  plaqueRim: { borderRadius: 13, padding: 4 },
  plaqueGroove: { borderRadius: 10, padding: 1 },
  plaqueFace: { borderRadius: 9, borderWidth: 0 },
  well: { backgroundColor: "#0c1030", borderColor: "rgba(0, 0, 0, 0.45)", borderRadius: 10, borderWidth: 1 },
  key: { borderColor: "#7d76cf", borderRadius: 10, borderWidth: 1.5 },
  keyOn: { borderColor: "#fff0b0" },
});
