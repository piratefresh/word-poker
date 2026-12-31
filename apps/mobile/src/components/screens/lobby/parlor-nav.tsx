/** Night lobby masthead: back, player, live readout, and wallet. */

import { type ReactElement } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { useScreenZoom } from "@/components/screens/game/screen-scale";
import { formatCoins } from "@/lib/ui/format";
import { border, fonts, fontSize, layout, nightLobby, radius, spacing } from "@/constants/theme";

export interface ParlorNavProps {
  onBack: () => void;
  me?: string | null;
  title?: string;
  /** At the Solo table the speaker switch takes the avatar's place. */
  sound?: ReactElement;
  readout?: string;
  level?: number | null;
  coins?: number | null;
  /** A guest has no Wallet: the chip says so instead of a balance. */
  guest?: boolean;
  /** Coins that just landed, drawn as a badge under the chip. */
  gained?: number | null;
}

export function ParlorNav({
  onBack,
  me,
  sound,
  title = "ONLINE",
  readout,
  level,
  coins,
  guest = false,
  gained = null,
}: ParlorNavProps): ReactElement {
  const name = me?.trim();
  const initial = name === undefined || name.length === 0 ? null : Array.from(name)[0]?.toUpperCase();

  const zoom = useScreenZoom();
  const balanceText = sound
    ? {
        maxFontSizeMultiplier: 1.2,
        adjustsFontSizeToFit: true,
        numberOfLines: 1,
        style: [styles.walletText, styles.soloAmount],
      }
    : { style: styles.walletText };

  return (
    <View style={[styles.nav, sound && styles.soloNav, zoom]}>
      <View style={[styles.left, sound && styles.soloLeft]}>
        <Pressable
          accessibilityLabel="Back"
          accessibilityRole="button"
          hitSlop={sound ? undefined : layout.hitSlop}
          onPress={onBack}
          style={({ pressed }) => [styles.back, sound && styles.soloBack, pressed && styles.pressed]}
          testID="parlor-back"
        >
          <Svg height={13} viewBox="0 0 9 13" width={9}>
            <Path
              d="M7 1L2 6.5L7 12"
              fill="none"
              stroke={nightLobby.gold.light}
              strokeLinecap="round"
              strokeWidth={1.8}
            />
          </Svg>
        </Pressable>
        {sound ?? (
          <View
            accessible
            accessibilityLabel={initial === null ? "Signed out" : `Signed in as ${name}`}
            accessibilityRole="image"
            style={styles.avatar}
            testID="parlor-avatar"
          >
            <Text style={styles.initial}>{initial ?? "·"}</Text>
          </View>
        )}
        {sound ? null : (
          <View style={styles.titleBlock}>
            <Text style={styles.title}>{title}</Text>
            {readout ? (
              <Text numberOfLines={1} style={styles.readout}>
                {readout}
              </Text>
            ) : null}
          </View>
        )}
      </View>
      {sound ? (
        <View pointerEvents="none" style={styles.soloTitle}>
          <Text
            accessibilityRole="header"
            accessibilityLabel={name ? `${title}, ${name}` : title}
            maxFontSizeMultiplier={1.2}
            style={styles.soloText}
          >
            {title}
          </Text>
          {level == null ? null : (
            <Text
              maxFontSizeMultiplier={1.2}
              accessibilityLabel={`Level ${level}`}
              style={styles.soloLevel}
              testID="lobby-level"
            >
              LV {level}
            </Text>
          )}
        </View>
      ) : null}

      {level == null && coins == null && !guest ? null : (
        <View style={[styles.stats, sound && styles.soloStats]}>
          {sound || level == null ? null : (
            <View
              accessibilityLabel={`Level ${level}`}
              accessibilityRole="text"
              style={styles.level}
              testID="lobby-level"
            >
              <Text style={styles.levelText}>LV {level}</Text>
            </View>
          )}
          {guest ? (
            <View
              accessibilityLabel="Playing as a guest"
              accessibilityRole="text"
              style={[styles.wallet, sound && styles.soloAmount]}
              testID="lobby-wallet"
            >
              <Text {...balanceText}>GUEST</Text>
            </View>
          ) : coins == null ? null : (
            <View
              accessibilityLabel={`Wallet, ${formatCoins(coins)} coins`}
              accessibilityRole="text"
              style={[styles.wallet, sound && styles.soloAmount]}
              testID="lobby-wallet"
            >
              <View style={styles.coin} />
              <Text {...balanceText}>{formatCoins(coins)}</Text>
              {gained === null ? null : (
                <View style={styles.gained} testID="lobby-wallet-gained">
                  <Text style={styles.gainedText}>+{formatCoins(gained)}</Text>
                </View>
              )}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  soloNav: { paddingBottom: 0, paddingHorizontal: 12 },
  soloStats: { maxWidth: "36%" },
  soloAmount: { flexShrink: 1 },
  soloLeft: { gap: 0 },
  soloBack: { width: 44, height: 44, borderColor: "#f0bd5a" },
  soloTitle: { position: "absolute", left: "33%", width: "34%", alignItems: "center" },
  soloText: { color: "#fff3cf", fontFamily: fonts.arcade, fontSize: 29, lineHeight: 31, letterSpacing: 0.7 },
  soloLevel: { color: "#ffd877", fontFamily: fonts.arcade, fontSize: 12, lineHeight: 14 },
  nav: {
    alignItems: "center",
    flexDirection: "row",
    gap: spacing.sm,
    justifyContent: "space-between",
    paddingBottom: spacing.md,
    paddingHorizontal: spacing.gutter,
  },
  left: { alignItems: "center", flex: 1, flexDirection: "row", gap: spacing.sm, minWidth: 0 },
  back: {
    alignItems: "center",
    backgroundColor: "rgba(8,12,28,0.8)",
    borderColor: "#e0974a",
    borderRadius: radius.pill,
    borderWidth: border.thick,
    height: 36,
    justifyContent: "center",
    width: 36,
  },
  pressed: { opacity: 0.72 },
  avatar: {
    alignItems: "center",
    backgroundColor: "#d4a24c",
    borderColor: "#e0974a",
    borderRadius: radius.pill,
    borderWidth: border.thick,
    height: 42,
    justifyContent: "center",
    width: 42,
  },
  initial: { color: "#2a1906", fontFamily: fonts.arcade, fontSize: fontSize.bodyLg },
  titleBlock: { flex: 1, gap: 3, minWidth: 0 },
  title: { color: nightLobby.text.cream, fontFamily: fonts.arcade, fontSize: fontSize.h3, letterSpacing: 0.8 },
  readout: { color: nightLobby.text.muted, fontFamily: fonts.rubikMedium, fontSize: fontSize.caption },
  stats: { alignItems: "center", flexDirection: "row", gap: spacing.xs },
  level: { backgroundColor: "rgba(8,12,28,0.72)", borderColor: "#e0974a", borderRadius: radius.pill, borderWidth: border.thick, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  levelText: { color: nightLobby.gold.light, fontFamily: fonts.arcade, fontSize: fontSize.body },
  wallet: {
    alignItems: "center",
    backgroundColor: "rgba(8,12,28,0.72)",
    borderColor: "#e0974a",
    borderRadius: radius.pill,
    borderWidth: border.thick,
    flexDirection: "row",
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  coin: { backgroundColor: "#ffe28a", borderColor: "#c98a2c", borderRadius: radius.pill, borderWidth: 2, height: 15, width: 15 },
  walletText: { color: nightLobby.gold.light, fontFamily: fonts.arcade, fontSize: fontSize.body },
  gained: { backgroundColor: nightLobby.status.seat, borderRadius: radius.pill, paddingHorizontal: spacing.xs, position: "absolute", right: 0, top: "100%", marginTop: 4 },
  gainedText: { color: "#0e3b22", fontFamily: fonts.arcade, fontSize: fontSize.caption },
});
