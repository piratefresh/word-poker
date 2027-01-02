/**
 * chip-case.tsx — every VIP tier as a chip in a case (STO-1384). Picking a chip shows that tier in
 * the lid; it changes nothing the player owns.
 */

import { Image } from "expo-image";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { VIP_TIERS, vipProgress, vipTier } from "@wordpoker/game-rules";

import { fonts } from "@/constants/theme";
import { formatCoins } from "@/lib/ui/format";
import { VIP_PERKS, tierColor, tierInk, tierLabel } from "@/lib/vip/vip-look";

import { Brass, Well } from "./brass";
import type { ClubLayout } from "./club-layout";
import { CHIP_ART, PERK_ART, ROOM_ART } from "./vip-art";

const PIPS = 24;
/** Display type is already large; past this it would push the chips off the lid. */
const DISPLAY_SCALE = 1.3;

export function ChipCase({ layout, onPick, picked, points }: { layout: ClubLayout; onPick: (tier: number) => void; picked: number; points: number }) {
  const own = vipProgress(points).tier;
  const k = layout.caseScale;
  const disc = layout.compact ? 44 : layout.sevenUp ? Math.min(68 * k, (layout.caseWidth - 66) / 7 - 8) : 60;

  return (
    <View>
      <Lid layout={layout} picked={picked} points={points} />
      <View aria-hidden style={styles.hinges}>
        <Image contentFit="contain" source={ROOM_ART.hinge} style={styles.hinge} />
        <Image contentFit="contain" source={ROOM_ART.hinge} style={styles.hinge} />
      </View>
      <Brass style={[styles.base, { paddingVertical: layout.compact ? 6 : 10 * k }]}>
        {VIP_TIERS.map((tier, index) => {
          const state = index === own ? "your tier" : index < own ? "reached" : "locked";
          return (
            <Pressable
              accessibilityLabel={`${tier.name}, ${state}`}
              accessibilityRole="button"
              accessibilityState={{ selected: index === picked }}
              aria-pressed={index === picked}
              key={tier.name}
              onPress={() => onPick(index)}
              style={[styles.pick, layout.compact ? styles.pickCompact : { width: layout.sevenUp ? "14.28%" : "25%" }]}
              testID={`vip-tier-${index}`}
            >
              <View style={[styles.slot, { borderRadius: disc, height: disc, width: disc }, index === picked && styles.slotOn]}>
                <Image contentFit="contain" source={CHIP_ART[index]} style={[StyleSheet.absoluteFill, styles.chip, index > own && styles.locked]} />
              </View>
              <Text maxFontSizeMultiplier={DISPLAY_SCALE} style={[styles.pickName, layout.narrow && styles.pickNameNarrow, { color: tierInk(index), fontSize: layout.sevenUp && !layout.compact ? Math.max(12, Math.min(12 * k, layout.caseWidth * 0.02)) : 12 }]}>
                {tierLabel(index).replace(" ", "\n")}
              </Text>
            </Pressable>
          );
        })}
      </Brass>
      <Image aria-hidden contentFit="contain" source={ROOM_ART.handle} style={styles.handle} />
      <Text style={styles.footer}>Tiers are for life. Points never reset.</Text>
    </View>
  );
}

function Lid({ layout, picked, points }: { layout: ClubLayout; picked: number; points: number }) {
  const progress = vipProgress(points);
  const tier = vipTier(picked);
  const mine = picked === progress.tier;
  const locked = picked > progress.tier;
  const k = layout.caseScale;
  const pad = layout.compact ? 6 : 12 * k;
  const small = { fontSize: layout.compact ? 12 : 13 * k };

  return (
    <Brass style={{ gap: layout.compact ? 6 : 10 * k, paddingHorizontal: pad + 2, paddingVertical: pad }}>
      <View accessibilityLiveRegion="polite" style={[styles.top, { gap: 12 * k }]} testID="vip-tier-card">
        <Hero fraction={locked ? points / tier.threshold : mine ? progress.fraction : 1} picked={picked} ring={mine && progress.next !== null ? progress.next : picked} size={layout.compact ? 60 : Math.min(116 * k, layout.caseWidth * 0.29)} />
        <View style={[styles.detail, layout.pointsBeside && styles.detailBeside]}>
          <View style={layout.pointsBeside && styles.half}>
            <Text style={[styles.kicker, { fontSize: 12 * k }]}>{mine ? "YOUR TIER" : locked ? "LOCKED" : "REACHED"}</Text>
            <Text adjustsFontSizeToFit maxFontSizeMultiplier={DISPLAY_SCALE} numberOfLines={1} style={[styles.name, { color: tierColor(picked), fontSize: layout.compact ? Math.min(24, layout.caseWidth * 0.047) : Math.min(27 * k, layout.caseWidth * (layout.pointsBeside ? 0.045 : 0.07)) }]}>
              {tierLabel(picked)}
            </Text>
          </View>
          <View style={layout.pointsBeside && [styles.half, styles.beside]}>
            <Text style={[styles.meta, small]}>
              {mine ? <><Text style={styles.strong}>{formatCoins(points)}</Text> VIP Points</> : <>Starts at <Text style={styles.strong}>{formatCoins(tier.threshold)}</Text> pts</>}
            </Text>
            {mine && progress.next === null ? <Text style={[styles.meta, small]}>Top tier</Text> : null}
            {mine && progress.next !== null ? (
              <Text style={[styles.meta, small]}>
                <Text style={styles.strong}>{formatCoins(progress.toNext)}</Text> points to <Text style={{ color: tierInk(progress.next) }}>{vipTier(progress.next).name}</Text>
              </Text>
            ) : null}
            {locked ? <Text style={[styles.meta, small]}><Text style={styles.strong}>{formatCoins(tier.threshold - points)}</Text> points to go</Text> : null}
          </View>
        </View>
      </View>

      <Well style={[styles.stats, { paddingVertical: layout.compact ? 3 : 7 * k }]}>
        <Stat k={k} label="daily bonus" value={String(tier.dailyBonus)} />
        <Stat divided k={k} label="on coin packs" value={`+${tier.purchaseBonusPercent}%`} />
        <Stat divided k={k} label="points earned" value={`×${tier.multiplier}`} />
      </Well>

      <Well style={[styles.prize, layout.pointsBeside && styles.prizeBeside, { minHeight: layout.compact ? 34 : 60 * k, paddingVertical: layout.compact ? 1 : 7 }]}>
        <Image aria-hidden contentFit="contain" source={PERK_ART[picked]} style={{ height: layout.compact ? 30 : 46 * k, width: layout.compact ? 30 : 46 * k }} />
        <View style={layout.pointsBeside ? styles.prizeTextBeside : styles.prizeText}>
          <Text style={[styles.meta, small]}>
            {tier.reward ? <><Text style={styles.strong}>{`+${formatCoins(tier.reward)} coins`}</Text>{locked ? " when you arrive" : " paid"}</> : "Everyone starts here"}
          </Text>
          {VIP_PERKS[picked] ? <Text style={[styles.perk, small]}>{`★ ${VIP_PERKS[picked]}`}</Text> : null}
        </View>
      </Well>
    </Brass>
  );
}

/** The tier's chip inside a ring of bulbs that fills as the points do. */
function Hero({ fraction, picked, ring, size }: { fraction: number; picked: number; ring: number; size: number }) {
  // One bulb lights for the first point, and the last waits for the tier itself.
  const lit = fraction >= 1 ? PIPS : Math.min(PIPS - 1, Math.max(fraction > 0 ? 1 : 0, Math.round(fraction * PIPS)));
  const pip = size * 0.07;
  return (
    <View aria-hidden style={{ height: size, width: size }}>
      {Array.from({ length: PIPS }, (_, i) => {
        const angle = (i / PIPS) * 2 * Math.PI;
        return (
          <View
            key={i}
            style={{
              backgroundColor: i < lit ? tierColor(ring) : "#4a3a68",
              borderRadius: pip,
              height: pip,
              left: size * (0.5 + 0.46 * Math.sin(angle)) - pip / 2,
              position: "absolute",
              top: size * (0.5 - 0.46 * Math.cos(angle)) - pip / 2,
              width: pip,
            }}
          />
        );
      })}
      <Image contentFit="contain" source={CHIP_ART[picked]} style={{ height: size * 0.76, left: size * 0.12, position: "absolute", top: size * 0.12, width: size * 0.76 }} />
    </View>
  );
}

function Stat({ divided = false, k, label, value }: { divided?: boolean; k: number; label: string; value: string }) {
  return (
    <View style={[styles.stat, divided && styles.divided]}>
      <Text maxFontSizeMultiplier={DISPLAY_SCALE} style={[styles.statValue, { fontSize: 18 * k }]}>{value}</Text>
      <Text style={[styles.statLabel, { fontSize: 12 * k }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  hinges: { flexDirection: "row", justifyContent: "space-between", marginVertical: -8, paddingHorizontal: "18%", zIndex: 1 },
  hinge: { height: 26, width: 46 },
  base: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", paddingHorizontal: 2, rowGap: 8 },
  pick: { alignItems: "center", gap: 5, minHeight: 44 },
  /** As wide as its name, because seven equal columns are too slim for "WORDSMITH" beside a notch. */
  pickCompact: { flexBasis: "auto", flexGrow: 1, minWidth: 44 },
  slot: { backgroundColor: "#1c0b30", boxShadow: "0px 2px 4px rgba(10, 2, 24, 0.7)" },
  slotOn: { boxShadow: "0px 0px 0px 3px #fff3c8, 0px 0px 10px rgba(255, 243, 200, 0.55)" },
  chip: { margin: 2 },
  locked: { opacity: 0.55 },
  pickName: { fontFamily: fonts.arcade, letterSpacing: 0.1, textAlign: "center" },
  pickNameNarrow: { letterSpacing: -0.5 },
  handle: { alignSelf: "center", height: 28, marginTop: -3, width: 90 },
  footer: { color: "#e4def0", fontFamily: fonts.rubikMedium, fontSize: 13, paddingTop: 6, textAlign: "center" },
  top: { alignItems: "center", flexDirection: "row" },
  detail: { flex: 1, gap: 2, minWidth: 0 },
  detailBeside: { alignItems: "center", flexDirection: "row", gap: 12 },
  half: { flex: 1, minWidth: 0 },
  beside: { borderLeftColor: "rgba(255, 215, 122, 0.4)", borderLeftWidth: 1, paddingLeft: 12, paddingVertical: 2 },
  kicker: { color: "#c9cdea", fontFamily: fonts.rubikSemiBold, letterSpacing: 1 },
  name: { fontFamily: fonts.arcade, letterSpacing: 0.5 },
  meta: { color: "#c9cdea", flexShrink: 1, fontFamily: fonts.rubikMedium },
  strong: { color: "#fff0d1", fontFamily: fonts.rubikSemiBold },
  stats: { flexDirection: "row" },
  stat: { alignItems: "center", flex: 1, paddingHorizontal: 2 },
  divided: { borderLeftColor: "rgba(201, 205, 234, 0.22)", borderLeftWidth: 1 },
  statValue: { color: "#fff0d1", fontFamily: fonts.arcade },
  statLabel: { color: "#c9cdea", fontFamily: fonts.rubikMedium, textAlign: "center" },
  prize: { alignItems: "center", flexDirection: "row", gap: 12, paddingHorizontal: 12 },
  prizeBeside: { justifyContent: "center" },
  prizeText: { flex: 1 },
  prizeTextBeside: { columnGap: 16, flexDirection: "row", flexShrink: 1, flexWrap: "wrap" },
  perk: { color: "#ffd77a", fontFamily: fonts.rubikSemiBold },
});
