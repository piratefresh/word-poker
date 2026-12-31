import { Image } from "expo-image";
import { useId } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";

import { MAT, type MatBox } from "./felt-mat-box";

const FELT = require("../../../../../assets/images/ui/v2/felt-mat.jpg");

/** Shared by the landing and the playable table. Native views stay painted when Android
 * detaches the outgoing graphics surface and while the incoming table skin loads. */
export function FeltMat({ box }: { box: MatBox }) {
  const shade = useId();
  const { x, y, width, height } = box;
  const { radius, stitch } = MAT;
  if (width <= 2 * stitch || height <= 2 * stitch) return null;
  return (
    <View aria-hidden pointerEvents="none" style={[styles.mat, { left: x, top: y, width, height }]}>
      <Image source={FELT} contentFit="cover" style={styles.texture} />
      <Svg width={width} height={height}>
        <Defs>
          <RadialGradient
            id={shade}
            gradientUnits="userSpaceOnUse"
            cx={width / 2}
            cy={height / 2}
            r={Math.hypot(width, height) / 2}
          >
            <Stop offset="55%" stopColor="#000c04" stopOpacity={0} />
            <Stop offset="100%" stopColor="#000c04" stopOpacity={0.45} />
          </RadialGradient>
        </Defs>
        <Rect width={width} height={height} rx={radius} fill={`url(#${shade})`} />
        <Rect
          x={stitch}
          y={stitch}
          width={width - 2 * stitch}
          height={height - 2 * stitch}
          rx={radius - stitch}
          fill="none"
          stroke="#d6b668"
          strokeOpacity={0.55}
          strokeWidth={1.5}
          strokeDasharray={[8, 6]}
        />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  mat: {
    position: "absolute",
    transform: [{ rotate: `${MAT.tilt}deg` }],
    backgroundColor: "#10583b",
    boxShadow: "0 8px 14px rgba(20,8,2,0.6)",
    borderRadius: MAT.radius,
  },
  texture: { ...StyleSheet.absoluteFill, borderRadius: MAT.radius },
});
