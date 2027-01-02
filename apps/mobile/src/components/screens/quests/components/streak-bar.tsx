import { STREAK_REWARDS } from "@wordpoker/contracts";
import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, Text, View } from "react-native";

import { fonts, ledger } from "@/constants/theme";
import { formatCoins } from "@/lib/ui/format";
import { webTestID } from "@/lib/ui/web-id";

import { HEADER_TEXT_SCALE, type Box } from "../quests-layout";

interface StreakBarProps {
  readonly box: Box;
  readonly current: number | null;
  readonly text: number;
  /** The wall's plaque is wide and low, so the words sit at either end of the week. */
  readonly inline?: boolean;
}

/**
 * The seven-day bar on the streak plaque. `current` is the player's streak, or null while we don't
 * know it: then the bar only lists the rewards, and nothing reads as claimed.
 */
export function StreakBar({ box, current, text, inline = false }: StreakBarProps) {
  const length = STREAK_REWARDS.length;
  const streak = current ?? 0;
  // Day 8 starts the cycle again, so the bar shows where in the week the streak is.
  const claimed = streak > 0 ? ((streak - 1) % length) + 1 : 0;
  const next = streak % length;
  const small = Math.max(12, text * 0.64);

  const title = (
    <Text adjustsFontSizeToFit maxFontSizeMultiplier={HEADER_TEXT_SCALE} numberOfLines={1} style={[styles.title, { fontSize: text }]}>
      {current === null ? "Daily streak" : streak > 0 ? `${formatCoins(streak)}-day streak` : "Start a streak"}
    </Text>
  );
  const reward =
    current === null ? null : (
      <Text maxFontSizeMultiplier={HEADER_TEXT_SCALE} numberOfLines={1} style={[styles.next, { fontSize: Math.max(13, text * 0.7) }]}>
        {`${streak > 0 ? "Tomorrow" : "Play today"} +${STREAK_REWARDS[next]}`}
      </Text>
    );

  return (
    <View
      id={webTestID("quest-streak")}
      style={[styles.bar, inline && styles.inline, box, { gap: text * (inline ? 0.9 : 0.3), paddingHorizontal: text * 0.72 }]}
      testID="quest-streak"
    >
      {inline ? title : <View style={styles.head}>{title}{reward}</View>}
      <View accessibilityLabel="Streak rewards" role="list" style={[styles.week, inline && styles.grow]}>
        <LinearGradient
          aria-hidden
          colors={["#ffdc72", "#f8ad31"]}
          style={[styles.fill, { width: `${(claimed / length) * 100}%` }]}
          testID="quest-streak-fill"
        />
        {STREAK_REWARDS.map((coins, index) => {
          const lit = index < claimed;
          return (
            <View
              accessibilityLabel={`Day ${index + 1}, ${coins} coins${lit ? ", claimed" : ""}`}
              accessible
              key={index}
              role="listitem"
              style={[styles.day, index > 0 && styles.divider]}
              testID={`quest-streak-pip-${index + 1}`}
            >
              <Text
                adjustsFontSizeToFit
                aria-hidden
                maxFontSizeMultiplier={HEADER_TEXT_SCALE}
                numberOfLines={1}
                style={[styles.reward, { fontSize: small, lineHeight: small * 1.78 }, lit ? styles.lit : current !== null && index === next && styles.upNext]}
              >
                {box.width < 320 ? coins : `+${coins}`}
              </Text>
            </View>
          );
        })}
      </View>
      {inline ? reward : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { position: "absolute", justifyContent: "center" },
  inline: { flexDirection: "row", alignItems: "center" },
  grow: { flex: 1 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  title: { flexShrink: 1, fontFamily: fonts.arcade, letterSpacing: 0.2, color: "#fff3d8" },
  next: { fontFamily: fonts.rubikSemiBold, color: "#ffd25c", fontVariant: ["tabular-nums"] },
  week: { flexDirection: "row", overflow: "hidden", borderRadius: 99, borderWidth: 2, borderColor: "#1c0b26", backgroundColor: "#1c0b26" },
  fill: { position: "absolute", left: 0, top: 0, bottom: 0 },
  day: { flex: 1, alignItems: "center" },
  divider: { borderLeftWidth: 1.5, borderLeftColor: "rgba(28,11,38,0.53)" },
  reward: { fontFamily: fonts.rubikSemiBold, color: "#dac8ec", fontVariant: ["tabular-nums"] },
  lit: { color: ledger.ink },
  upNext: { color: "#ffd25c" },
});
