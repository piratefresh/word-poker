/**
 * menu-slab.tsx — one of the street menu's mode boards (STO-597, STO-1350) and the two rails they
 * hang on. `street-boards.ts` lays everything out on the club's wall.
 *
 * Like the table's GameButton, the face sits on a darker lip; a press sinks the face onto it.
 * The artwork is decoration: only the board's upright steps answer a touch.
 */

import { type Ref, useState } from "react";
import { Pressable, StyleSheet, Text, View, type TextStyle } from "react-native";
import Svg, { Defs, G, LinearGradient, Path, Stop } from "react-native-svg";

import type { Board, homeBoards, Pose } from "@/components/screens/home/street-boards";
import { fonts } from "@/constants/theme";
import { menuFeedback } from "@/lib/ui/menu-feedback";
import { webTestID } from "@/lib/ui/web-id";

export interface MenuSlabProps {
  board: Board<string>;
  ref?: Ref<View>;
  /** Where the stack's own box starts in the window; the board's points are window pixels. */
  top: number;
  label: string;
  /** The letter on the leading tile. */
  letter: string;
  /** Greyed out and inert, with the reason under the label (e.g. Play Online with no internet). */
  disabled?: string;
  onPress: () => void;
  testID?: string;
}

const INK = "#190a22";
const CREAM = "#fff3cf";
const GOLD_TRIM = "#ffd23f";
const TONES = {
  gold: { face: ["#ffdf5c", "#ffc92e"], lip: "#d9691f", trim: "#fff0a6", shine: 0.32, neon: 0.16, ink: INK, letter: "#c4301f" },
  purple: { face: ["#7d3f98", "#64307e"], lip: "#3a1650", trim: "#b378cb", shine: 0.07, neon: 0.36, ink: CREAM, letter: INK },
  disabled: { face: ["#6a6272", "#564f5e"], lip: "#332d3a", trim: "#8a8193", shine: 0, neon: 0, ink: "#efe9dc", letter: "#564f5e" },
} as const;

/** Room around a board's touch box for its shadow and slanted corners. */
const BLEED = 24;

export function MenuSlab({ ref, board, top, label, letter, disabled, onPress, testID }: MenuSlabProps) {
  const [hovered, setHovered] = useState(false);
  const { box, key } = board;
  const tone = TONES[disabled ? "disabled" : key === "online" || key === "story" ? "gold" : "purple"];
  const canvas = { width: box.width + BLEED * 2, height: box.height + BLEED * 2 };

  return (
    <Pressable
      ref={ref}
      accessibilityLabel={label}
      accessibilityHint={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={!!disabled}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      // This box overlaps its neighbours' slanted ends, so its steps take the touches for it.
      pointerEvents="box-none"
      style={({ pressed }) => [
        styles.board,
        { left: box.left, top: box.top - top, width: box.width, height: box.height },
        !disabled && menuFeedback(hovered, pressed),
      ]}
      id={webTestID(testID)}
      testID={testID}
    >
      {({ pressed }) => {
        const sink = pressed ? board.sink : 0;
        return (
          <>
            <View aria-hidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Svg {...canvas} viewBox={`${box.left - BLEED} ${box.top - BLEED} ${canvas.width} ${canvas.height}`} style={styles.art}>
                <Defs>
                  <LinearGradient id={`${key}-face`} x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor={tone.face[0]} />
                    <Stop offset="1" stopColor={tone.face[1]} />
                  </LinearGradient>
                  <LinearGradient id={`${key}-neon`} x1="0" y1="0" x2="1" y2="0">
                    <Stop offset="0.72" stopColor="#ff2f55" stopOpacity={0} />
                    <Stop offset="1" stopColor="#ff2f55" stopOpacity={tone.neon} />
                  </LinearGradient>
                </Defs>
                <G y={7}>
                  <Path d={board.lip} fill="#0a0314" fillOpacity={0.4} stroke="#0a0314" strokeOpacity={0.2} strokeWidth={8} strokeLinejoin="round" />
                </G>
                <Path d={board.lip} fill={tone.lip} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
                <G y={sink}>
                  <Path d={board.face} fill={`url(#${key}-face)`} />
                  <Path d={board.shine} fill="#ffffff" fillOpacity={tone.shine} />
                  <Path d={board.face} fill={`url(#${key}-neon)`} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
                  <Path
                    d={board.trim}
                    fill="none"
                    stroke={key === "tutorial" ? GOLD_TRIM : tone.trim}
                    strokeWidth={(key === "tutorial" ? 2.2 : 1.5) * Math.min(board.k, 1.3)}
                    testID={testID && `${testID}-trim`}
                  />
                  <Path d={board.tileLip} fill="#c98d4f" stroke={INK} strokeWidth={4} strokeLinejoin="round" />
                  <Path d={board.tile} fill={INK} stroke={INK} strokeWidth={4} strokeLinejoin="round" />
                  <Path d={board.tile} fill={disabled ? "#cfc7b6" : CREAM} />
                </G>
              </Svg>
              <WallText pose={board.letter} box={box} sink={sink} style={[styles.letter, { color: tone.letter }]}>
                {letter}
              </WallText>
              <WallText
                pose={disabled ? { ...board.label, size: board.label.size * 0.86 } : board.label}
                box={box}
                sink={sink}
                note={disabled}
                style={{ color: tone.ink, textAlign: key === "story" || key === "offline" || key === "replay" ? "center" : "left" }}
              >
                {label.toUpperCase()}
              </WallText>
            </View>
            {board.steps.map((step, i) => (
              <View
                key={i}
                // Android drops a view that draws nothing, and its touches with it.
                collapsable={false}
                style={[
                  styles.board,
                  { left: step.left - box.left, top: step.top - box.top, width: step.width, height: step.height },
                ]}
              />
            ))}
          </>
        );
      }}
    </Pressable>
  );
}

/** Text turned and squeezed to lie on the wall, with an optional second line. */
function WallText({ pose, box, sink, note, style, children }: {
  pose: Pose;
  box: Board["box"];
  sink: number;
  note?: string;
  style: TextStyle | TextStyle[];
  children: string;
}) {
  const height = pose.size * 2.4;
  return (
    <View
      style={[
        styles.text,
        {
          left: pose.x - box.left - pose.width / 2,
          top: pose.y - box.top - height / 2 + sink,
          width: pose.width,
          height,
          transform: [{ rotate: `${pose.angle}rad` }, { scaleX: pose.scaleX }, { scaleY: pose.scaleY }],
        },
      ]}
    >
      <Text adjustsFontSizeToFit maxFontSizeMultiplier={1.2} numberOfLines={1} style={[styles.label, { fontSize: pose.size }, style]}>
        {children}
      </Text>
      {note ? (
        <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={[styles.label, { fontSize: Math.max(11, pose.size * 0.72) }, style]}>
          {note}
        </Text>
      ) : null}
    </View>
  );
}

/** The two steel rails that hook over the roof and carry the boards. */
export function MenuRails({ rails, top, width }: {
  rails: ReturnType<typeof homeBoards>["rails"];
  top: number;
  width: number;
}) {
  const ys = rails.flatMap(({ body }) => [...body.matchAll(/ (-?[\d.]+)/g)].map((match) => Number(match[1])));
  const from = Math.min(...ys) - BLEED;
  const height = Math.max(...ys) + BLEED - from;
  return (
    <View aria-hidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={[styles.board, { top: from - top, left: 0 }]} testID="home-rails">
      <Svg width={width} height={height} viewBox={`0 ${from} ${width} ${height}`}>
        {rails.map(({ lit, body, dark }) => (
          <G key={lit}>
            <G x={4} y={5}>
              <Path d={body} fill="#0a0314" fillOpacity={0.4} />
              <Path d={dark} fill="#0a0314" fillOpacity={0.4} />
            </G>
            <Path d={lit} fill="#8a4657" />
            <Path d={body} fill="#33213f" />
            <Path d={dark} fill="#1a1027" />
          </G>
        ))}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  board: { position: "absolute" },
  art: { position: "absolute", left: -BLEED, top: -BLEED },
  text: { position: "absolute", justifyContent: "center" },
  label: { fontFamily: fonts.arcade, letterSpacing: 0.2 },
  letter: { textAlign: "center" },
});
