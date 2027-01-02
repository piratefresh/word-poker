/**
 * earn-list.tsx — the four ways to earn VIP Points, in one list (STO-1384). The word and bet
 * previews are local arithmetic from the game's rules: trying one never awards anything.
 */

import { Image } from "expo-image";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  VIP_DAILY_PLAY_CAP,
  VIP_MATCH_MIN_HANDS,
  VIP_MATCH_POINTS,
  VIP_SESSION_BONUS_EVERY,
  applyVipEarn,
  vipProgress,
  vipPurchaseBonus,
  vipStreakPoints,
  vipTier,
} from "@wordpoker/game-rules";

import { fonts } from "@/constants/theme";
import { formatCoins } from "@/lib/ui/format";
import { VIP_EARN_COLORS, VIP_PACKS, tierInk } from "@/lib/vip/vip-look";

import { Brass, KeyFace } from "./brass";
import { SAMPLE_BETS, SAMPLE_LETTERS, SAMPLE_WORDS, betPays, samplePays, wordPays, type SampleHand } from "./sample-hand";
import { EARN_ART } from "./vip-art";

interface EarnListProps {
  readonly hand: SampleHand;
  readonly narrow: boolean;
  readonly onHand: (hand: SampleHand) => void;
  readonly playToday: number;
  readonly points: number;
  readonly scale: number;
}

export function EarnList({ hand, narrow, onHand, playToday, points, scale: k }: EarnListProps) {
  const progress = vipProgress(points);
  const { tier, next } = progress;
  const boost = vipTier(tier).multiplier;
  const today = Math.min(playToday, VIP_DAILY_PLAY_CAP);

  const finish = samplePays(tier, { completed: true, showdown: false });
  const tenth = samplePays(tier, { completed: true, handInSession: VIP_SESSION_BONUS_EVERY, showdown: false }) - finish;
  const match = applyVipEarn({ bet: 0, play: VIP_MATCH_POINTS, word: 0 }, tier, 0).play;
  const bestWord = wordPays(tier, { bestWord: true, everyTile: true, letters: SAMPLE_LETTERS.at(-1) ?? 0 });
  const bestBet = betPays(tier, { allIn: false, coins: SAMPLE_BETS.at(-1) ?? 0 });
  const allInAdds = betPays(tier, { ...hand, allIn: true }) - betPays(tier, { ...hand, allIn: false });

  return (
    <View style={styles.list}>
      <Text style={[styles.lead, { fontSize: 13 * k }]}>
        {next === null ? "Top tier. " : <><Text style={styles.strong}>{formatCoins(progress.toNext)}</Text> pts to <Text style={{ color: tierInk(next) }}>{vipTier(next).name}</Text>. </>}
        {boost > 1 ? <><Text style={styles.strong}>{`×${boost}`}</Text> boost included.</> : next !== null ? <>Next boost <Text style={styles.strong}>{`×${vipTier(next).multiplier}`}</Text>.</> : null}
        {"\nWord and bet points have no daily cap."}
      </Text>

      <Way art="play" figure={String(VIP_DAILY_PLAY_CAP - today)} figureLabel="Left today" k={k} narrow={narrow} note={`Resets at ${resetTime()}`} title="PLAY LONGER">
        <View style={styles.meter}>
          <View aria-hidden style={[styles.track, { height: 14 * k }]}>
            <View style={[styles.fill, { backgroundColor: today >= VIP_DAILY_PLAY_CAP ? "#ff9f7a" : "#6fd394", width: `${(today / VIP_DAILY_PLAY_CAP) * 100}%` }]} />
          </View>
          <Text style={[styles.meta, { fontSize: 13 * k }]} testID="vip-play-today"><Text style={styles.strong}>{today}</Text>{` / ${VIP_DAILY_PLAY_CAP} pts`}</Text>
        </View>
        {today >= VIP_DAILY_PLAY_CAP ? <Text style={[styles.meta, { fontSize: 13 * k }]}>Daily play limit reached.</Text> : null}
        <View>
          <Row color={VIP_EARN_COLORS.play} k={k} label="Finish a hand" value={`+${finish}`} />
          <Row color={VIP_EARN_COLORS.play} k={k} label={`Bonus every ${VIP_SESSION_BONUS_EVERY}th hand at a table`} value={`+${tenth}`} />
          <Row color={VIP_EARN_COLORS.play} k={k} label={`Leave after ${VIP_MATCH_MIN_HANDS}+ hands`} small="or finish an offline game" value={`+${match}`} />
          <Row color={VIP_EARN_COLORS.play} k={k} label={"Login streak, days 2–\u20607"} small="No daily cap or tier boost" value={`+${vipStreakPoints(2)} to +${vipStreakPoints(7)}`} />
        </View>
      </Way>

      <Way art="word" figure={`+${wordPays(tier, hand)}`} figureLabel="This hand pays" k={k} narrow={narrow} note={`Up to ${bestWord} at showdown`} title="BIGGER WORDS">
        <View style={styles.rackRow}>
          <Text style={[styles.ask, { fontSize: 13 * k }]}>Letters</Text>
          <View aria-hidden style={styles.rack}>
            {[...(SAMPLE_WORDS[hand.letters] ?? "")].map((letter, i) => (
              <View key={i} style={[styles.tile, { height: 28 * k, maxWidth: 28 * k }]}>
                <Text allowFontScaling={false} style={[styles.letter, { fontSize: 17 * k }]}>{letter}</Text>
              </View>
            ))}
          </View>
        </View>
        <Choices k={k} label="letters in your word" onChoose={(letters) => onHand({ ...hand, letters })} options={SAMPLE_LETTERS} testID="vip-letters" value={hand.letters} />
        <View style={styles.extras}>
          <Extra adds={wordPays(tier, { ...hand, bestWord: false, everyTile: true }) - wordPays(tier, { ...hand, bestWord: false, everyTile: false })} color={VIP_EARN_COLORS.word} k={k} label="All tiles" on={hand.everyTile} onToggle={() => onHand({ ...hand, everyTile: !hand.everyTile })} testID="vip-every-tile" />
          <Extra adds={wordPays(tier, { ...hand, bestWord: true }) - wordPays(tier, { ...hand, bestWord: false })} color={VIP_EARN_COLORS.word} k={k} label="Best word" on={hand.bestWord} onToggle={() => onHand({ ...hand, bestWord: !hand.bestWord })} testID="vip-best-word" />
        </View>
      </Way>

      <Way art="bet" figure={`+${betPays(tier, hand)}`} figureLabel="This hand pays" k={k} narrow={narrow} note={`Up to ${bestBet} at showdown`} title="BET HARD">
        <View style={styles.between}>
          <Text style={[styles.ask, { fontSize: 13 * k }]}>Coins you bet</Text>
          <Text style={[styles.meta, { fontSize: 12 * k }]}>Online only</Text>
        </View>
        <Choices k={k} label="coins in the pot" onChoose={(coins) => onHand({ ...hand, coins })} options={SAMPLE_BETS} testID="vip-coins" value={hand.coins} />
        <View style={styles.extras}>
          <Extra adds={allInAdds} color={VIP_EARN_COLORS.bet} k={k} label={allInAdds ? "Won a pot all-in" : "All-in win (limit reached)"} on={hand.allIn} onToggle={() => onHand({ ...hand, allIn: !hand.allIn })} testID="vip-all-in" />
        </View>
      </Way>

      <Way art="buy" figure={`+${formatCoins(Math.max(...VIP_PACKS.map((pack) => pack.points)))}`} figureLabel="Max per pack" k={k} narrow={narrow} note="No points boost" title="BUY COINS">
        <View>
          <View aria-hidden style={styles.packRow}>
            <Text style={[styles.meta, styles.cell, { fontSize: 12 * k }]}>Coins in pack</Text>
            <Text style={[styles.meta, styles.cell, styles.center, { fontSize: 12 * k }]}>Bonus coins</Text>
            <Text style={[styles.meta, styles.cell, styles.end, { fontSize: 12 * k }]}>VIP points</Text>
          </View>
          {VIP_PACKS.map(({ coins, points: packPoints }) => {
            const bonus = vipPurchaseBonus(coins, tier);
            return (
              <View accessibilityLabel={`${formatCoins(coins)} coins, ${formatCoins(bonus)} bonus coins, ${formatCoins(packPoints)} VIP points`} accessible key={coins} style={[styles.packRow, styles.ruled]}>
                <Text style={[styles.label, styles.cell, { fontSize: 13 * k }]}>{formatCoins(coins)}</Text>
                <Text style={[styles.label, styles.cell, styles.center, { fontSize: 13 * k }]}>{`+${formatCoins(bonus)}`}</Text>
                <Text style={[styles.value, styles.cell, styles.end, { color: VIP_EARN_COLORS.buy, fontSize: 17 * k }]}>{`+${formatCoins(packPoints)}`}</Text>
              </View>
            );
          })}
        </View>
      </Way>
    </View>
  );
}

/** When the UTC day turns over, on the player's own clock. */
function resetTime(): string {
  const midnight = new Date();
  midnight.setUTCHours(24, 0, 0, 0);
  return midnight.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function Way({ art, children, figure, figureLabel, k, narrow, note, title }: { art: keyof typeof EARN_ART; children: ReactNode; figure: string; figureLabel: string; k: number; narrow: boolean; note: string; title: string }) {
  const color = VIP_EARN_COLORS[art];
  return (
    <Brass style={{ gap: 7 * k, padding: 11 * k }}>
      <View style={styles.head}>
        <Image aria-hidden contentFit="contain" source={EARN_ART[art]} style={{ height: 46 * k, width: 42 * k }} />
        <View style={styles.headText}>
          <Text accessibilityRole="header" adjustsFontSizeToFit maxFontSizeMultiplier={1.3} numberOfLines={narrow ? 2 : 1} style={[styles.title, { color, fontSize: narrow ? 15 : 19 * k }]}>{title}</Text>
          <Text style={[styles.meta, { fontSize: 12 * k }]}>{note}</Text>
        </View>
        <View accessibilityLabel={`${figureLabel} ${figure}`} accessibilityLiveRegion="polite" accessible>
          <Text style={[styles.meta, styles.end, { fontSize: 12 * k }]}>{figureLabel}</Text>
          <Text maxFontSizeMultiplier={1.3} style={[styles.figure, styles.end, { color, fontSize: 29 * k }]} testID={`vip-pays-${art}`}>{figure}</Text>
        </View>
      </View>
      {children}
    </Brass>
  );
}

function Row({ color, k, label, small, value }: { color: string; k: number; label: string; small?: string; value: string }) {
  return (
    <View accessibilityLabel={`${label}${small ? `, ${small}` : ""}: ${value}`} accessible style={[styles.between, styles.ruled, { minHeight: 30 * k }]}>
      <View style={styles.headText}>
        <Text style={[styles.label, { fontSize: 13 * k }]}>{label}</Text>
        {small ? <Text style={[styles.meta, { fontSize: 12 * k }]}>{small}</Text> : null}
      </View>
      <Text maxFontSizeMultiplier={1.3} style={[styles.value, { color, fontSize: 17 * k }]}>{value}</Text>
    </View>
  );
}

function Choices({ k, label, onChoose, options, testID, value }: { k: number; label: string; onChoose: (value: number) => void; options: readonly number[]; testID: string; value: number }) {
  return (
    <View accessibilityRole="radiogroup" style={styles.choices}>
      {options.map((option, i) => {
        const text = `${option}${i === options.length - 1 ? "+" : ""}`;
        const chosen = option === value;
        return (
          <Pressable accessibilityLabel={`${text} ${label}`} accessibilityRole="radio" accessibilityState={{ checked: chosen }} key={option} onPress={() => onChoose(option)} style={styles.choice} testID={`${testID}-${option}`}>
            <KeyFace chosen={chosen} />
            <Text maxFontSizeMultiplier={1.3} style={[styles.choiceText, { fontSize: 16 * k }, chosen && styles.choiceOn]}>{text}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Extra({ adds, color, k, label, on, onToggle, testID }: { adds: number; color: string; k: number; label: string; on: boolean; onToggle: () => void; testID: string }) {
  return (
    <Pressable accessibilityLabel={`${label}, adds ${adds}`} accessibilityRole="checkbox" accessibilityState={{ checked: on }} onPress={onToggle} style={styles.extra} testID={testID}>
      <KeyFace chosen={false} />
      <View style={[styles.tick, on && { backgroundColor: color, borderColor: color }]}>{on ? <Text allowFontScaling={false} style={styles.check}>✓</Text> : null}</View>
      <Text style={[styles.label, styles.headText, { fontSize: 13 * k }]}>{label}</Text>
      <Text maxFontSizeMultiplier={1.3} style={[styles.value, { color, fontSize: 16 * k }]}>{`+${adds}`}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { gap: 12 },
  lead: { color: "#c9cdea", fontFamily: fonts.rubikMedium, textAlign: "center" },
  strong: { color: "#fff0d1", fontFamily: fonts.rubikSemiBold },
  meta: { color: "#c9cdea", fontFamily: fonts.rubikMedium },
  label: { color: "#fff0d1", fontFamily: fonts.rubikMedium },
  ask: { color: "#fff0d1", fontFamily: fonts.rubikSemiBold },
  value: { fontFamily: fonts.arcade },
  head: { alignItems: "center", flexDirection: "row", gap: 7 },
  headText: { flex: 1, minWidth: 0 },
  title: { fontFamily: fonts.arcade, letterSpacing: 0.3 },
  figure: { fontFamily: fonts.arcade },
  end: { textAlign: "right" },
  center: { textAlign: "center" },
  between: { alignItems: "center", flexDirection: "row", gap: 6, justifyContent: "space-between", paddingVertical: 3 },
  ruled: { borderTopColor: "rgba(255, 255, 255, 0.16)", borderTopWidth: 1 },
  meter: { alignItems: "center", flexDirection: "row", gap: 9 },
  track: { backgroundColor: "#0c1030", borderRadius: 9, flex: 1, overflow: "hidden" },
  fill: { borderRadius: 9, height: "100%" },
  rackRow: { alignItems: "center", flexDirection: "row", gap: 8 },
  rack: { flex: 1, flexDirection: "row", gap: 3, justifyContent: "flex-end" },
  tile: { alignItems: "center", backgroundColor: "#e6d3bb", borderBottomColor: "#b9a08c", borderBottomWidth: 3, borderRadius: 5, flex: 1, justifyContent: "center" },
  letter: { color: "#43213f", fontFamily: fonts.arcade },
  choices: { flexDirection: "row", gap: 4 },
  choice: { alignItems: "center", borderRadius: 10, flex: 1, justifyContent: "center", minHeight: 44 },
  choiceText: { color: "#fff0d1", fontFamily: fonts.arcade },
  choiceOn: { color: "#3a2210" },
  extras: { flexDirection: "row", gap: 6 },
  extra: { alignItems: "center", borderRadius: 10, flex: 1, flexDirection: "row", gap: 6, minHeight: 44, paddingHorizontal: 9, paddingVertical: 6 },
  tick: { alignItems: "center", backgroundColor: "#171331", borderColor: "#c9cdea", borderRadius: 5, borderWidth: 2, height: 19, justifyContent: "center", width: 19 },
  check: { color: "#1a1030", fontFamily: fonts.rubikSemiBold, fontSize: 12, lineHeight: 15 },
  packRow: { alignItems: "center", flexDirection: "row", paddingVertical: 4 },
  cell: { flex: 1 },
});
