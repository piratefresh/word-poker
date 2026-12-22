/**
 * A Knockout table's own surfaces over the felt (§41, STO-1321, STO-1324): a check before a seat
 * still in leaves (leaving knocks it out; a dropped connection does not), the viewer's finishing
 * place once knocked out, and every seat's place and prize once the game ends. The blind level
 * rides on the pot's blinds line.
 * Watching needs nothing else: a knocked-out seat simply sits at 0 chips while the felt plays on.
 */

import type { KnockoutStanding } from "@wordpoker/contracts";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { GameButton } from "@/components/ui/game-button";
import { colors, fonts, fontSize, palette, radius, spacing } from "@/constants/theme";
import { knockoutOutcome, ordinal, prizeText } from "@/features/online/hosted/hosted-view";

export function KnockoutOverlay({ standing, heroSeat, covered, onLeave, confirmingLeave = false, onStay }: {
  standing: KnockoutStanding;
  heroSeat: number | null;
  /** Another surface (the hand's results) is up: hold the outcome cards until it closes. */
  covered: boolean;
  onLeave: () => void;
  /** The viewer, still in, asked to leave: confirm first, as leaving knocks them out. */
  confirmingLeave?: boolean;
  onStay?: () => void;
}) {
  const [watching, setWatching] = useState(false);
  const outcome = knockoutOutcome(standing, heroSeat);
  const places = [...standing.places].sort((a, b) => a.place - b.place || a.seat - b.seat);

  if (confirmingLeave) {
    return (
      <View accessibilityViewIsModal style={styles.scrim} testID="knockout-confirm-leave">
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.title}>LEAVE THE KNOCKOUT?</Text>
          <Text style={styles.text}>Leaving knocks you out now, and you can’t come back. If you only lose connection, your seat is held.</Text>
          <View style={styles.buttons}>
            <GameButton label="STAY" onPress={onStay ?? (() => {})} style={styles.button}
              testID="knockout-stay" variant="dark" />
            <GameButton label="LEAVE" onPress={onLeave} style={styles.button} testID="knockout-leave" variant="gold" />
          </View>
        </View>
      </View>
    );
  }

  if (!covered && standing.over) {
    return (
      <View accessibilityViewIsModal style={styles.scrim} testID="knockout-results">
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.title}>KNOCKOUT OVER</Text>
          {outcome && <Text style={styles.text}>{outcome}</Text>}
          {places.map((entry) => (
            <View key={entry.seat} style={styles.row} accessible
              accessibilityLabel={`${ordinal(entry.place)}, ${entry.seat === heroSeat ? "You" : entry.name}${entry.prize === null ? "" : entry.prize ? `, ${prizeText(entry.prize)}` : ", no prize"}`}>
              <Text style={styles.place}>{ordinal(entry.place)}</Text>
              <Text style={[styles.text, styles.name]} numberOfLines={1}>{entry.seat === heroSeat ? "You" : entry.name}</Text>
              <Text style={styles.prize}>{prizeText(entry.prize)}</Text>
            </View>
          ))}
          <GameButton label="LEAVE TABLE" onPress={onLeave} testID="knockout-leave" variant="gold" />
        </View>
      </View>
    );
  }

  if (!covered && outcome && !watching) {
    return (
      <View accessibilityViewIsModal style={styles.scrim} testID="knockout-out">
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.title}>KNOCKED OUT</Text>
          <Text accessibilityRole="alert" style={styles.text}>{outcome}</Text>
          <View style={styles.buttons}>
            <GameButton label="KEEP WATCHING" onPress={() => setWatching(true)} style={styles.button}
              testID="knockout-watch" variant="dark" />
            <GameButton label="LEAVE" onPress={onLeave} style={styles.button} testID="knockout-leave" variant="gold" />
          </View>
        </View>
      </View>
    );
  }

  return null;
}

const styles = StyleSheet.create({
  scrim: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.6)",
    justifyContent: "center",
    padding: spacing.lg,
  },
  card: {
    backgroundColor: palette.felt800,
    borderColor: colors.goldDeep,
    borderRadius: radius.lg,
    borderWidth: 1,
    gap: spacing.sm,
    maxWidth: 420,
    padding: spacing.lg,
    width: "100%",
  },
  title: { color: colors.goldHi, fontFamily: fonts.monoBold, fontSize: fontSize.title, letterSpacing: 1.4, textAlign: "center" },
  text: { color: colors.text, fontFamily: fonts.mono, fontSize: fontSize.small, textAlign: "center" },
  row: { alignItems: "center", flexDirection: "row", gap: spacing.sm },
  place: { color: colors.goldHi, fontFamily: fonts.monoBold, fontSize: fontSize.small, width: 40 },
  name: { flex: 1, textAlign: "left" },
  prize: { color: colors.goldHi, fontFamily: fonts.monoBold, fontSize: fontSize.small },
  buttons: { flexDirection: "row", gap: spacing.xs },
  button: { flex: 1 },
});
