import { useState, type ReactElement } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { LongGamePickId } from "@wordpoker/contracts";
import type { LongGameBoss } from "@wordpoker/game-rules";

import { colors, fonts, ledger } from "@/constants/theme";
import { BOSS_RULES, pickLine, pickTitle } from "@/features/long-game/long-game-picks";

export interface LongGameHudProps {
  table: number;
  target: number;
  banked: number;
  handsLeft: number;
  /** The picks held, in the order taken. */
  loadout?: readonly LongGamePickId[];
  /** A boss table's boss, by name, and its rule: shown for the whole table. */
  boss?: { name: string; rule: LongGameBoss["rule"] } | null;
}

/**
 * The run's numbers under the rack, always on: the table, the points banked against its target
 * as a bar, and the hands left to reach it; then the boss rule on a boss table, and the loadout,
 * each pick a chip that shows its effect when tapped.
 */
export function LongGameHud({ table, target, banked, handsLeft, loadout = [], boss = null }: LongGameHudProps): ReactElement {
  const [open, setOpen] = useState<LongGamePickId | null>(null);
  const fill = `${Math.min(100, (banked / Math.max(1, target)) * 100)}%` as const;
  const label = `Table ${table}. ${banked} of ${target} points banked. ${handsLeft} ${handsLeft === 1 ? "hand" : "hands"} left.`;
  const shown = open !== null && loadout.includes(open) ? open : null;
  return (
    <View style={styles.hud}>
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
      {boss === null ? null : (
        <Text accessibilityLabel={`Boss rule. ${BOSS_RULES[boss.rule].line}`} style={styles.boss} testID="long-game-hud-boss">
          {`${boss.name.toUpperCase()} · ${BOSS_RULES[boss.rule].title.toUpperCase()}`}
        </Text>
      )}
      {loadout.length === 0 ? null : (
        <View style={styles.loadout} testID="long-game-loadout">
          {loadout.map((id) => (
            <Pressable
              accessibilityHint={pickLine(id)}
              accessibilityRole="button"
              accessibilityState={{ expanded: shown === id }}
              key={id}
              onPress={() => setOpen(shown === id ? null : id)}
              style={[styles.chip, shown === id && styles.chipOn]}
              testID={`long-game-loadout-${id}`}
            >
              <Text style={styles.chipText}>{pickTitle(id).toUpperCase()}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {shown === null ? null : (
        <Text style={styles.effect} testID="long-game-loadout-effect">{pickLine(shown)}</Text>
      )}
      {boss === null || shown !== null ? null : <Text style={styles.effect}>{BOSS_RULES[boss.rule].line}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  hud: { gap: 6, marginTop: 10, paddingHorizontal: 12 },
  row: { alignItems: "center", flexDirection: "row", gap: 10 },
  table: { color: ledger.goldText, fontFamily: fonts.arcade, fontSize: 13, letterSpacing: 1 },
  meter: { flex: 1, gap: 4 },
  score: { color: ledger.parchment, fontFamily: fonts.arcade, fontSize: 16, textAlign: "center" },
  unit: { fontSize: 11 },
  track: { backgroundColor: "rgba(60,28,10,0.55)", borderRadius: 999, height: 10, overflow: "hidden" },
  fill: { backgroundColor: colors.gold, borderRadius: 999, bottom: 0, left: 0, position: "absolute", top: 0 },
  hands: { color: ledger.onFelt, fontFamily: fonts.arcade, fontSize: 13, letterSpacing: 1 },
  boss: { color: "#f08a6c", fontFamily: fonts.arcade, fontSize: 11, letterSpacing: 1, textAlign: "center" },
  loadout: { flexDirection: "row", flexWrap: "wrap", gap: 6, justifyContent: "center" },
  chip: { borderColor: "rgba(247,231,181,0.3)", borderRadius: 999, borderWidth: 2, paddingHorizontal: 10, paddingVertical: 4 },
  chipOn: { backgroundColor: "rgba(247,215,122,0.16)", borderColor: colors.gold },
  chipText: { color: ledger.parchment, fontFamily: fonts.arcade, fontSize: 10, letterSpacing: 0.8 },
  effect: { color: ledger.onFeltDim, fontFamily: fonts.rubikMedium, fontSize: 12, textAlign: "center" },
});
