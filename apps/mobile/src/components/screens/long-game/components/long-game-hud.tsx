import type { ReactElement } from "react";
import { StyleSheet, Text, View } from "react-native";

import { colors, fonts, ledger } from "@/constants/theme";

export interface LongGameHudProps {
  table: number;
  target: number;
  banked: number;
  handsLeft: number;
}

/**
 * The run's numbers under the rack, always on: the table, the points banked against its target
 * as a bar, and the hands left to reach it.
 */
export function LongGameHud({ table, target, banked, handsLeft }: LongGameHudProps): ReactElement {
  const fill = `${Math.min(100, (banked / Math.max(1, target)) * 100)}%` as const;
  const label = `Table ${table}. ${banked} of ${target} points banked. ${handsLeft} ${handsLeft === 1 ? "hand" : "hands"} left.`;
  return (
    <View accessibilityLabel={label} accessible style={styles.row} testID="long-game-hud">
      <Text style={styles.table}>{`TABLE ${table}`}</Text>
      <View style={styles.meter}>
        <Text style={styles.score} testID="long-game-hud-banked">
          {`${banked} / ${target}`}
          <Text style={styles.unit}> PTS</Text>
        </Text>
        <View style={styles.track}>
          <View style={[styles.fill, { width: fill }]} />
        </View>
      </View>
      <Text style={styles.hands} testID="long-game-hud-hands">{`${handsLeft} ${handsLeft === 1 ? "HAND" : "HANDS"}`}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: "center", flexDirection: "row", gap: 10, marginTop: 10, paddingHorizontal: 12 },
  table: { color: ledger.goldText, fontFamily: fonts.arcade, fontSize: 13, letterSpacing: 1 },
  meter: { flex: 1, gap: 4 },
  score: { color: ledger.parchment, fontFamily: fonts.arcade, fontSize: 16, textAlign: "center" },
  unit: { fontSize: 11 },
  track: { backgroundColor: "rgba(60,28,10,0.55)", borderRadius: 999, height: 10, overflow: "hidden" },
  fill: { backgroundColor: colors.gold, borderRadius: 999, bottom: 0, left: 0, position: "absolute", top: 0 },
  hands: { color: ledger.onFelt, fontFamily: fonts.arcade, fontSize: 13, letterSpacing: 1 },
});
