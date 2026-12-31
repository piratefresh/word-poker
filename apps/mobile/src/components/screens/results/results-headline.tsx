/**
 * results-headline.tsx — the sentence the hand ends on, and the pot plates under it.
 *
 * The three pieces arrive built (§1): the view never joins a sentence of its own, it puts the lead
 * and the emphasis on one line (STO-379 decision 12). Each plate is a `ResultsPot`, which counts
 * itself up on its own beat of the same clock.
 *
 * The block is a single accessibility node: a reader hears `Ellis takes the pot, $80 pot, …` once,
 * from the container, and the four texts inside it — the count-up's two layers included — are
 * hidden from the tree. Read as they are, they would arrive as five fragments, in an order nobody
 * wrote, with the pot republishing its digits sixty times a second as the entrance runs.
 */

import type { ReactElement } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  interpolate,
  useAnimatedStyle,
  type SharedValue,
} from "react-native-reanimated";

import {
  colors,
  fonts,
  fontSize,
  palette,
  resultsEntrance,
  spacing,
} from "@/constants/theme";
import { formatAmount } from "@/lib/ui/format";
import { beatProgress } from "./use-results-entrance";

import { ResultsPot } from "./results-pot";
import type { ResultsSnapshot } from "./results-types";

export interface ResultsHeadlineProps {
  /** The settled hand: its headline pieces, and the pot the count settles on. */
  readonly snapshot: ResultsSnapshot;
  readonly onArt?: boolean;
  /** The entrance's shared clock: the sentence and the pot each read a beat of it. */
  readonly clock: SharedValue<number>;
}

export function ResultsHeadlineView({
  snapshot,
  clock,
  onArt,
}: ResultsHeadlineProps): ReactElement {
  const { emphasis, lead, subline } = snapshot.headline;
  const pots = snapshot.pots
    .map((pot) => `${pot.label} ${formatAmount(pot.amount)} ${pot.to ?? ""}`.trim().toLowerCase())
    .join(", ");
  const label =
    snapshot.pots.length > 1
      ? `${lead} ${emphasis}, ${pots}`
      : `${lead} ${emphasis}, ${formatAmount(snapshot.pot)} pot, ${subline}`;

  // The eyebrow and the sentence enter as one block: they are one thought, and two rises would
  // read as two lines arriving at different times.
  const enter = useAnimatedStyle(() => {
    const progress = beatProgress(
      clock,
      resultsEntrance.headline,
      resultsEntrance.rise,
    );

    return {
      opacity: progress,
      transform: [{ translateY: interpolate(progress, [0, 1], [10, 0]) }],
    };
  });

  return (
    <View
      accessibilityLabel={label}
      accessibilityRole="header"
      accessible
      style={styles.block}
    >
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.content}
      >
        <Animated.View style={enter}>
          <Text allowFontScaling style={[styles.sentence, onArt && styles.onArt]}>
            {`${lead} ${emphasis}`}
          </Text>
        </Animated.View>

        <View style={styles.plates}>
          {snapshot.pots.map((pot) => (
            <ResultsPot
              amount={pot.amount}
              clock={clock}
              key={pot.label}
              label={pot.label}
              to={pot.to}
            />
          ))}
        </View>

        {subline === "" ? null : (
          <Text allowFontScaling style={[styles.subline, onArt && styles.onArt]}>
            {subline}
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { alignItems: "center" },
  onArt: {
    color: palette.cream100,
    textShadowColor: "rgba(0,0,0,0.85)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  content: { alignItems: "center", gap: spacing.xs, maxWidth: "100%" },
  plates: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, justifyContent: "center", maxWidth: "100%" },
  sentence: {
    color: palette.cream100,
    fontFamily: fonts.arcade,
    fontSize: fontSize.title,
    letterSpacing: 0.6,
    textAlign: "center",
    textTransform: "uppercase",
  },
  // Already uppercase: the copy is the only thing that decides its case.
  subline: {
    color: colors.textDim,
    fontFamily: fonts.ui,
    fontSize: fontSize.caption,
    letterSpacing: 1,
    textAlign: "center",
  },
});
