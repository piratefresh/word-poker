/**
 * results-header.tsx — the bar over the results: the way back, and which hand just settled.
 *
 * The surface replaced the felt's payout band, and the back chevron the felt's HUD carried comes
 * with it (STO-379 decision 4): one 30pt control, sitting inside the safe-area inset so the
 * screen's modal does not draw a title under the status bar. `HAND #N · RESULTS` is centred by an
 * equal spacer on the other side rather than by absolute positioning, so the stamp stays on the
 * screen's centre line however tall the inset is.
 */

import type { ReactElement, ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BackChevron, WoodButton } from "@/components/hud/top-bar/wood-button";
import { fonts, fontSize, ledger, spacing } from "@/constants/theme";

/** The control's diameter — the design's circle, and the spacer that centres the stamp. */
const CONTROL = 30;

export interface ResultsHeaderProps {
  /** The hand whose payout this screen shows, 1-based: the bar's `HAND #N`. */
  readonly hand: number;
  /** Short tables have room for the summary next to the stamp. */
  readonly summary?: ReactNode;
  /** The back control's press: the screen's own exit, which the route owns. */
  readonly onBack: () => void;
}

export function ResultsHeader({
  hand,
  onBack,
  summary,
}: ResultsHeaderProps): ReactElement {
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.bar,
        {
          paddingLeft: Math.max(spacing.gutter, insets.left),
          paddingRight: Math.max(spacing.gutter, insets.right),
          paddingTop: insets.top + spacing.sm,
        },
      ]}
    >
      <WoodButton
        diameter={CONTROL}
        label="Back to the main menu"
        onPress={onBack}
        testID="results-back"
      >
        <BackChevron />
      </WoodButton>

      <View style={styles.title}>
        <Text allowFontScaling style={styles.stamp}>{`HAND #${hand} · RESULTS`}</Text>
        {summary}
      </View>

      {/* The circle's own width: with equal gaps either side, the stamp lands on centre. */}
      <View style={styles.spacer} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    paddingBottom: spacing.sm,
    paddingHorizontal: spacing.gutter,
    gap: spacing.sm,
  },
  spacer: { width: CONTROL },
  title: {
    alignItems: "center",
    flexDirection: "row",
    flexShrink: 1,
    flexWrap: "wrap",
    gap: spacing.md,
    justifyContent: "center",
  },
  stamp: {
    color: ledger.onFelt,
    fontFamily: fonts.arcade,
    fontSize: fontSize.small,
    letterSpacing: 1,
  },
});
