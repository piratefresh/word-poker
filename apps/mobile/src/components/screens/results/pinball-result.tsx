import { Image } from "expo-image";
import { StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";

import { Tile } from "@/components/game";
import { ArcadeDigits } from "@/components/hud/top-bar/arcade-digits";
import { fonts } from "@/constants/theme";

import type { ResultsSnapshot } from "./results-types";
import { getSimpleWinBindings } from "./simple-win-bindings";

const PLATE = require("../../../../assets/images/ui/pinball-score.webp");
const LIGHT_UP = FadeIn.delay(120).duration(195);

/** The machine takes the shot. The score lights once and holds until Continue. */
export function PinballResult({
  snapshot,
  size,
  reducedMotion,
}: {
  snapshot: ResultsSnapshot;
  size: number;
  reducedMotion: boolean;
}) {
  const { strings } = getSimpleWinBindings(snapshot, reducedMotion);
  const seat = snapshot.seats.find((player) => player.isYou && player.takesPot);
  if (!seat) return null;
  const word = seat.word;
  const k = size / 400;
  const tileScale = k * Math.min(1.12, 6.2 / Math.max(1, seat.tiles.length));
  // Two different pot winners can have different scores. Only a tie shares points.
  const separateWinners = snapshot.seats.some((p) => p.takesPot && p.place !== seat.place);
  const title = separateWinners
    ? seat.place === 1
      ? "MAIN POT"
      : "SIDE POT"
    : strings.winnerTitle;
  const points = !snapshot.revealed
    ? ""
    : separateWinners
      ? `${seat.total} POINTS`
      : strings.scoreLabel;
  const caption = separateWinners ? "YOUR SHARE" : strings.potCaption;
  const amount = separateWinners
    ? `$${(seat.net + seat.committed).toLocaleString()}`
    : strings.potLabel;
  const result = word ?? (snapshot.revealed ? "NO WORD" : "EVERYONE ELSE FOLDED");
  const label = [title, result, points, caption, amount].filter(Boolean).join(", ");
  return (
    <Animated.View
      accessible
      accessibilityLabel={label}
      entering={reducedMotion ? undefined : LIGHT_UP}
      pointerEvents="none"
      style={{ height: size, width: size }}
      testID="pinball-result"
    >
      <Image source={PLATE} contentFit="fill" style={StyleSheet.absoluteFill} />
      <View style={[styles.line, { top: "19%", height: "17%" }]}>
        <ArcadeDigits maxFontSizeMultiplier={1} style={{ fontSize: (title === "WINNER" ? 64 : 54) * k }}>
          {title}
        </ArcadeDigits>
      </View>
      <View style={[styles.line, { top: "37%", height: "19%", gap: 4 * k }]}>
        {word ? (
          seat.tiles.map((tile, i) => (
            <Tile
              key={tile.id}
              animation="none"
              chosenFace={word[i]}
              scale={tileScale}
              side="front"
              size="medium"
              tile={{ ...tile, multiplier: undefined }}
            />
          ))
        ) : (
          <Text maxFontSizeMultiplier={1} style={[styles.points, { fontSize: 26 * k }]}>{result}</Text>
        )}
      </View>
      <View style={[styles.line, { top: "56.5%", height: "10%" }]}>
        <Text maxFontSizeMultiplier={1} style={[styles.points, { fontSize: 30 * k }]}>{points}</Text>
      </View>
      <View style={[styles.line, { top: "65.5%", height: "6%" }]}>
        <Text maxFontSizeMultiplier={1} style={[styles.caption, { fontSize: 18 * k, letterSpacing: 3 * k }]}>
          {caption}
        </Text>
      </View>
      <View style={[styles.line, { top: "72%", height: "17%" }]}>
        <Text maxFontSizeMultiplier={1} style={[styles.amount, { fontSize: Math.min(50, 310 / amount.length) * k }]}>
          {amount}
        </Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  line: {
    position: "absolute",
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  points: { fontFamily: fonts.arcade, color: "#aaf6ff" },
  caption: { fontFamily: fonts.rubikSemiBold, color: "#ffdca2" },
  amount: {
    fontFamily: fonts.arcade,
    color: "#ffe87e",
    textShadowColor: "#ff612c",
    textShadowRadius: 6,
    textShadowOffset: { width: 0, height: 1 },
  },
});
