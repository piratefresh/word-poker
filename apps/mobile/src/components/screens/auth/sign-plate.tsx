import { useId, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import Svg, { Defs, G, LinearGradient, Path, Stop } from "react-native-svg";

import { useReduceMotion } from "@/components/hud/use-reduce-motion";
import { useLoopsEnabled } from "@/motion";

import { bulbSpots } from "./sign-layout";

type Finish = {
  /** Corner size, and how many flats each is cut into: one is a plain chamfer. */
  corner: number;
  cuts: number;
  /** Painted from the outside in, each `[inset, colour]` over the last. */
  rings: readonly (readonly [number, string])[];
  /** The face inside the rings, lit from the top. */
  face: { inset: number; top: string; bottom: string };
  /** A raised key's thick lower side. */
  side?: string;
  glint?: boolean;
};

const key = (corner: number, edge: string, top: string, bottom: string, side: string): Finish => ({
  corner,
  cuts: 3,
  rings: [[0, edge]],
  face: { inset: 2, top, bottom },
  side,
});

const FINISHES = {
  marquee: {
    corner: 17,
    cuts: 1,
    rings: [[0, "#9a3042"], [1.5, "#ed7958"], [3.5, "#a03a44"], [15, "#f1a44b"], [17.5, "#ffc364"]],
    face: { inset: 19, top: "#351b48", bottom: "#180d2a" },
  },
  plate: {
    corner: 12,
    cuts: 1,
    rings: [[0, "#7a2432"], [1.8, "#c04a4e"], [5, "#84283a"], [6.2, "#c98a4a"]],
    face: { inset: 7, top: "#1c0f2c", bottom: "#1c0f2c" },
  },
  gold: { ...key(12, "#fff0b8", "#ffdd6c", "#f4a634", "#ac521c"), glint: true },
  pill: key(22, "#e0974a", "#221a44", "#0d0a22", "#8a4f22"),
  cream: key(22, "#ffffff", "#fffdf6", "#f3e8d2", "#c4743a"),
  black: key(22, "#4a4a52", "#1c1c20", "#000000", "#c4743a"),
  chip: key(7, "#ffffff", "#fff6e2", "#f1dcae", "#b98d55"),
} satisfies Record<string, Finish>;

export type PlateFinish = keyof typeof FINISHES;

/** How far a key stands off the sign. Its face, and so its label, sits this much above the middle of the box. */
export const KEY_DEPTH = 5;

/** A plate with cut corners. Corners get tighter towards the middle, so every ring keeps an even width. */
function outline(width: number, height: number, inset: number, corner: number, cuts: number, top = 0) {
  const r = Math.max(1, Math.min(corner - inset * 0.45, height / 2 - inset));
  const middles = [
    [width - inset - r, inset + r, -90],
    [width - inset - r, height - inset - r, 0],
    [inset + r, height - inset - r, 90],
    [inset + r, inset + r, 180],
  ];
  const points = middles.flatMap(([x, y, from]) =>
    Array.from({ length: cuts + 1 }, (_, i) => {
      const angle = ((from + (90 * i) / cuts) * Math.PI) / 180;
      return `${(x + r * Math.cos(angle)).toFixed(2)} ${(top + y + r * Math.sin(angle)).toFixed(2)}`;
    }),
  );
  return `M${points.join("L")}Z`;
}

type Size = { width: number; height: number };

/** Fills whatever it is put in, and is drawn at the size that turns out to be. */
export function Plate({ finish, onSize }: { finish: PlateFinish; onSize?: (size: Size) => void }) {
  const [size, setSize] = useState<Size | null>(null);
  const id = `plate-${useId().replace(/\W/g, "")}`;
  const { corner, cuts, rings, face, side, glint }: Finish = FINISHES[finish];
  const width = size?.width ?? 0;
  const height = (size?.height ?? 0) - (side ? KEY_DEPTH : 0);
  return (
    <View
      onLayout={({ nativeEvent: { layout } }) => {
        const next = { width: layout.width, height: layout.height };
        setSize(next);
        onSize?.(next);
      }}
      // Until it is measured, and on the server, a plain panel keeps the words readable.
      style={[styles.plate, !size && { backgroundColor: face.top, borderRadius: corner }]}
    >
      {size ? (
        <Svg height={size.height} width={size.width}>
          <Defs>
            <LinearGradient id={id} x1="0" x2="0" y1="0" y2="1">
              <Stop offset="0" stopColor={face.top} />
              <Stop offset="1" stopColor={face.bottom} />
            </LinearGradient>
          </Defs>
          {side ? <Path d={outline(width, height, 0, corner, cuts, KEY_DEPTH)} fill={side} /> : null}
          {rings.map(([inset, fill]) => (
            <Path d={outline(width, height, inset, corner, cuts)} fill={fill} key={inset} />
          ))}
          <Path d={outline(width, height, face.inset, corner, cuts)} fill={`url(#${id})`} />
          {glint ? (
            <G fill="#fff3c0" fillOpacity={0.45}>
              {[[67, 61], [54, 34]].map(([from, to]) => (
                <Path
                  d={`M${width - from} ${height - 3}H${width - to}L${width - to + 22} 3H${width - from + 22}Z`}
                  key={from}
                />
              ))}
            </G>
          ) : null}
        </Svg>
      ) : null}
    </View>
  );
}

/** Two crests of light lap the frame; each bulb meets one every six seconds. */
const CREST_SECONDS = 6;
const CREST = {
  "0%": { opacity: 1 },
  "10%": { opacity: 0.86 },
  "20%": { opacity: 0.61 },
  "30%": { opacity: 0.48 },
  "50%": { opacity: 0.45 },
  "70%": { opacity: 0.48 },
  "80%": { opacity: 0.61 },
  "90%": { opacity: 0.86 },
  "100%": { opacity: 1 },
};

/** The marquee: the lit frame, whatever size its contents make it. */
export function Marquee() {
  const [size, setSize] = useState<Size | null>(null);
  const reduceMotion = useReduceMotion();
  const running = useLoopsEnabled() && !reduceMotion;
  const spots = size ? bulbSpots(size.width, size.height) : [];
  return (
    <View style={styles.plate} testID="sign-marquee">
      <Plate finish="marquee" onSize={setSize} />
      {spots.map(({ x, y }, i) => (
        <View key={i} style={[styles.bulb, { left: x - BULB / 2, top: y - BULB / 2 }]}>
          <Animated.View
            style={[
              styles.halo,
              running
                ? {
                    animationDelay: `${(((i / spots.length) * 2) % 1) * CREST_SECONDS - CREST_SECONDS}s`,
                    animationDuration: `${CREST_SECONDS}s`,
                    animationIterationCount: "infinite",
                    animationName: CREST,
                    animationTimingFunction: "linear",
                  }
                : styles.haloStill,
            ]}
          />
          <View style={styles.glass}>
            <View style={styles.filament} />
          </View>
        </View>
      ))}
    </View>
  );
}

const BULB = 13;

const styles = StyleSheet.create({
  plate: {
    ...StyleSheet.absoluteFill,
    pointerEvents: "none",
  },
  bulb: {
    height: BULB,
    position: "absolute",
    width: BULB,
  },
  halo: {
    ...StyleSheet.absoluteFill,
    borderRadius: BULB / 2,
    boxShadow: "0px 0px 7px 3px rgba(255, 184, 84, 0.85), 0px 0px 24px 11px rgba(255, 100, 34, 0.5)",
  },
  haloStill: {
    opacity: 0.7,
  },
  glass: {
    alignItems: "center",
    backgroundColor: "#ffc45c",
    borderColor: "#c8702f",
    borderRadius: BULB / 2,
    borderWidth: 1.5,
    height: BULB,
    justifyContent: "center",
    width: BULB,
  },
  filament: {
    backgroundColor: "#fff3c4",
    borderRadius: 3.5,
    height: 7,
    width: 7,
  },
});
