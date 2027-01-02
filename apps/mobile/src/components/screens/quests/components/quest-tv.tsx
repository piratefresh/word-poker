import type { QuestId } from "@wordpoker/contracts";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Platform, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";

import { fonts, gradients, tileMaterial } from "@/constants/theme";
import { formatCoins } from "@/lib/ui/format";
import { webTestID } from "@/lib/ui/web-id";

import { QUEST_LOOKS, type QuestLook, type QuestTvData } from "../quest-tvs";
import { QuestCoin } from "./quest-coin";
import { SwitchOff } from "./switch-off";

const CHIP = require("@/assets/images/ui/v2/quests/chip.webp");
/** The web equivalent of Android's balanced line breaking. */
const BALANCED = (Platform.OS === "web" ? { textWrap: "balance" } : null) as TextStyle | null;
/** Keeps “5-letter” in one piece there too. */
const unbroken = (text: string): string => (Platform.OS === "web" ? text.replace(/-(?=\w)/g, "-\u2060") : text);
/** Away from the screen's light. */
const DUSK = "#24104d";
const ASLEEP = ["#3a1d70", "#21103f"] as const;

interface QuestTvProps {
  readonly quest: QuestTvData;
  /** The description's size; the rest of the screen is set from it. */
  readonly text: number;
  /** One of the large TVs the quests in progress get. */
  readonly large?: boolean;
  readonly justPaid: readonly QuestId[];
  readonly inView?: boolean;
  readonly style?: StyleProp<ViewStyle>;
}

/** What one TV shows: an open quest, or a paid one with its screen dimmed. */
export function QuestTv({ quest, text, large = false, justPaid, inView = true, style }: QuestTvProps) {
  const { id, title, description, goal, reward, progress, done } = quest;
  const label = done
    ? `${title}, done, ${formatCoins(reward)} coins paid`
    : `${title}. ${description} ${goal > 1 ? `${progress} of ${goal}` : "Once"}, pays ${formatCoins(reward)} coins`;
  return (
    <View
      accessibilityLabel={label}
      accessible
      id={webTestID(`quest-row-${id}`)}
      role="listitem"
      style={[styles.tv, style]}
      testID={`quest-row-${id}`}
    >
      <Screen large={large} quest={quest} text={text} />
      {done ? (
        <SwitchOff id={id} inView={inView} justPaid={justPaid}>
          <Screen large={large} lit quest={quest} text={text} />
        </SwitchOff>
      ) : null}
      <LinearGradient
        colors={["rgba(255,255,255,0.1)", "rgba(255,255,255,0.03)", "rgba(255,255,255,0)"]}
        end={{ x: 0.5, y: 0.45 }}
        locations={[0, 0.5, 0.52]}
        start={{ x: 0, y: 0 }}
        style={styles.glare}
      />
    </View>
  );
}

function Screen({ quest, text, large, lit = false }: { quest: QuestTvData; text: number; large: boolean; lit?: boolean }) {
  const { id, title, description, goal, reward, progress, done } = quest;
  const look = QUEST_LOOKS[id];
  const counting = goal > 1;
  const asleep = done && !lit;
  const titleSize = text * (large ? 1.8 : 1.2);
  // Android retains old gradient stops when locations becomes undefined.
  // Give both states two explicit stops so a newly paid TV actually dims.
  return (
    <LinearGradient
      aria-hidden
      colors={asleep ? ASLEEP : [look.hue, DUSK]}
      end={{ x: 0.25, y: 1 }}
      locations={asleep ? [0, 1] : [0.1, 0.82]}
      start={{ x: 0, y: 0 }}
      style={[styles.screen, done && styles.closed, { padding: text * (large ? 0.9 : 0.62) }]}
    >
      <Picture look={look} size={text * (large ? 2.25 : done ? 1.45 : 1.2)} />
      <View style={done ? [styles.receipt, { marginTop: text * 0.7 }] : styles.words}>
        <Text style={[styles.title, done && styles.center, { fontSize: titleSize, lineHeight: titleSize * 1.12 }]}>{title}</Text>
        {done ? (
          <View style={[styles.paid, { marginTop: text * 0.4 }]}>
            <Image contentFit="contain" source={CHIP} style={{ width: titleSize * 1.4, height: titleSize * 1.4 }} />
            <Text style={[styles.paidText, { fontSize: titleSize * 1.1 }]}>{`Paid +${formatCoins(reward)}`}</Text>
          </View>
        ) : (
          <>
            <Text
              style={[styles.description, BALANCED, { fontSize: text * (large ? 1.1 : 1), lineHeight: text * (large ? 1.38 : 1.26) }]}
              textBreakStrategy="balanced"
            >
              {unbroken(description)}
            </Text>
            {counting ? (
              <View style={[styles.track, { height: text * (large ? 0.6 : 0.45), marginTop: text * 0.5 }]}>
                <LinearGradient
                  colors={["#ffdc72", "#f8ad31"]}
                  style={[styles.progress, { width: `${Math.min(100, Math.max(0, (progress / goal) * 100))}%` }]}
                />
              </View>
            ) : null}
            <View style={[styles.foot, { marginTop: text * 0.35 }]}>
              <Text style={[styles.count, { fontSize: text * (large ? 1.1 : 1) }]}>{counting ? `${progress}/${goal}` : "Once"}</Text>
              <View style={styles.pay}>
                <QuestCoin size={text * 1.25} />
                <Text style={[styles.reward, { fontSize: text * (large ? 1.5 : 1.2) }]}>{`+${formatCoins(reward)}`}</Text>
              </View>
            </View>
          </>
        )}
      </View>
    </LinearGradient>
  );
}

/** The quest's picture: its word in letter tiles, or its number. */
function Picture({ look: { tiles, figure }, size }: { look: QuestLook; size: number }) {
  return (
    <View aria-hidden importantForAccessibility="no-hide-descendants" style={[styles.picture, { height: size * 1.25, gap: size * 0.13 }]}>
      {tiles ? (
        tiles.split("").map((letter, index) => (
          <LinearGradient
            colors={gradients.tile.colors}
            end={gradients.tile.end}
            key={index}
            start={gradients.tile.start}
            style={[styles.tile, { width: size, height: size * 1.1, borderRadius: size * 0.16, borderBottomWidth: Math.max(1.5, size * 0.1) }]}
          >
            <Text allowFontScaling={false} style={[styles.letter, { fontSize: size * 0.72, lineHeight: size * 0.95 }]}>{letter}</Text>
          </LinearGradient>
        ))
      ) : (
        <Text allowFontScaling={false} style={[styles.figure, { fontSize: size * 1.3, lineHeight: size * 1.55 }]}>{figure}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  tv: { overflow: "hidden", backgroundColor: ASLEEP[1] },
  screen: { flexGrow: 1 },
  closed: { justifyContent: "center", alignItems: "center" },
  // A title measured to its own width can lose its last word to pixel rounding in Yoga.
  receipt: { alignSelf: "stretch" },
  center: { textAlign: "center" },
  glare: { ...StyleSheet.absoluteFill, pointerEvents: "none" },
  picture: { flexDirection: "row", maxWidth: "100%", alignItems: "center" },
  // A seven-letter word narrows its tiles rather than leave a phone's screen.
  tile: { flexShrink: 1, minWidth: 0, alignItems: "center", justifyContent: "center", borderBottomColor: tileMaterial.slab },
  letter: { fontFamily: fonts.arcade, color: tileMaterial.ink },
  figure: { fontFamily: fonts.arcade, color: "#fff6e7" },
  words: { flexGrow: 1, justifyContent: "flex-end", paddingTop: 4 },
  title: { fontFamily: fonts.arcade, color: "#fff6e7" },
  description: { marginTop: 3, fontFamily: fonts.rubikMedium, color: "#fff6e7" },
  track: { overflow: "hidden", borderRadius: 99, backgroundColor: "rgba(28,11,38,0.69)" },
  progress: { height: "100%", borderRadius: 99 },
  foot: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: 8 },
  count: { fontFamily: fonts.rubikSemiBold, color: "#fff6e7", fontVariant: ["tabular-nums"] },
  pay: { flexDirection: "row", alignItems: "center", gap: 5, marginLeft: "auto" },
  reward: { fontFamily: fonts.arcade, color: "#ffd25c" },
  paid: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7 },
  paidText: { flexShrink: 1, fontFamily: fonts.arcade, textAlign: "center", color: "#a4ffd4" },
});
