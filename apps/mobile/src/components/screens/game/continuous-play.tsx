/**
 * continuous-play.tsx — the between-hands surfaces of continuous play (STO-1110).
 *
 * The table deals the next hand on its own: the results show, a short countdown runs, and the
 * seat is dealt in without a tap. What is left for the seat to say is the opposite — "Sit out next
 * hand" — and, while it sits out, "I'm back". A seat with no chips is not removed; it is offered
 * coins when its Wallet cannot cover another buy-in. Online and offline share these; the
 * countdown's numbers are the engine's (`nextHandCountdown`), so the two tables cannot disagree
 * about when the deal lands.
 */

import { nextHandCountdown } from "@wordpoker/game-rules";
import { router } from "expo-router";
import { useEffect, useState, type ReactElement } from "react";
import { StyleSheet, Text, View } from "react-native";

import { GameButton } from "@/components/ui/game-button";
import { colors, fonts, fontSize, radius, spacing } from "@/constants/theme";
import { coinStoreEnabled } from "@/lib/wallet/coin-store";

/** How often the countdown re-reads the clock: often enough that a second never reads late. */
const COUNTDOWN_TICK_MS = 250;

/**
 * The countdown's whole seconds left (3, 2, 1, 0) to a deal at `nextHandAt` on this device's
 * clock, or null while the results still hold or no deal is scheduled.
 */
export function useNextHandCountdown(nextHandAt: number | null, now: () => number = Date.now): number | null {
  // The reading is keyed to the deal it is for, so a new deal never shows the last one's count.
  const [reading, setReading] = useState<{ at: number; count: number | null } | null>(null);
  useEffect(() => {
    if (nextHandAt === null) return;
    const read = () => setReading({ at: nextHandAt, count: nextHandCountdown(now(), nextHandAt) });
    const first = setTimeout(read, 0);
    const timer = setInterval(read, COUNTDOWN_TICK_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [nextHandAt, now]);
  return nextHandAt !== null && reading?.at === nextHandAt ? reading.count : null;
}

/** "Next hand in 3": the label a countdown reads, or null when none is running. */
export function countdownLabel(count: number | null): string | null {
  if (count === null) return null;
  return count > 0 ? `NEXT HAND IN ${count}` : "DEALING…";
}

/** The seat's "Sit out next hand" toggle; reads as what a tap will do. */
export function SitOutToggle({
  sitOutNext,
  onChange,
}: {
  sitOutNext: boolean;
  onChange: (sitOut: boolean) => void;
}): ReactElement {
  return (
    <GameButton
      compact
      label={sitOutNext ? "I'M BACK — DEAL ME IN" : "SIT OUT NEXT HAND"}
      onPress={() => onChange(!sitOutNext)}
      testID="action-sit-out"
      variant={sitOutNext ? "gold" : "dark"}
    />
  );
}

/**
 * What a seat with no chips and no hand in play reads. It is offered the Coin Store only when its
 * Wallet cannot cover another buy-in (`needsCoins`); one that can is told how to use it, since the
 * table has no re-buy yet (§27). It stands in the rack's or the controls' place, never over a seat,
 * and wraps to that width.
 */
export function OutOfChips({ needsCoins }: { needsCoins: boolean }): ReactElement {
  const store = needsCoins && coinStoreEnabled();
  return (
    <View style={styles.outOfChips} testID="out-of-chips">
      <Text style={[styles.text, styles.outOfChipsText]}>
        {store
          ? "OUT OF CHIPS — GET COINS TO KEEP PLAYING"
          : needsCoins
            ? "OUT OF CHIPS — SITTING OUT"
            : "NO CHIPS AT THIS TABLE — LEAVE AND REJOIN TO BUY IN"}
      </Text>
      {store ? (
        <GameButton compact label="GET COINS" onPress={() => router.push("/store")} testID="action-get-coins" variant="gold" />
      ) : null}
    </View>
  );
}

/** Over the felt while the seat, chips and all, is sitting the hand out or about to. */
export function SitOutBanner({
  sittingOut,
  sitOutNext,
  onSitOut,
}: {
  sittingOut: boolean;
  sitOutNext: boolean;
  onSitOut: (sitOut: boolean) => void;
}): ReactElement | null {
  if (!sittingOut && !sitOutNext) return null;
  if (sittingOut && !sitOutNext) {
    // Already said I'm back: this hand plays on without the seat, the next deals it in.
    return (
      <View pointerEvents="none" style={styles.banner} testID="sit-out-banner">
        <Text style={styles.text}>SITTING OUT · BACK IN NEXT HAND</Text>
      </View>
    );
  }
  return (
    <View style={styles.banner} testID="sit-out-banner">
      <Text style={styles.text}>{sittingOut ? "SITTING OUT THIS HAND" : "SITTING OUT NEXT HAND"}</Text>
      <GameButton compact label="I'M BACK" onPress={() => onSitOut(false)} testID="action-im-back" variant="gold" />
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    alignItems: "center",
    alignSelf: "center",
    backgroundColor: colors.surfaceStrong,
    borderColor: colors.goldDeep,
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: "row",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    position: "absolute",
    // Between the board and the rack: clear of every seat around the felt.
    top: "56%",
  },
  outOfChips: {
    alignItems: "center",
    alignSelf: "center",
    backgroundColor: colors.surfaceStrong,
    borderColor: colors.goldDeep,
    borderRadius: radius.lg,
    borderWidth: 1,
    flexDirection: "row",
    gap: spacing.sm,
    marginHorizontal: spacing.md,
    // Landscape centres it beside the betting buttons: no wider than the room they leave.
    maxWidth: 400,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  outOfChipsText: { flexShrink: 1 },
  text: {
    color: colors.goldHi,
    fontFamily: fonts.monoBold,
    fontSize: fontSize.small,
    letterSpacing: 1.4,
  },
});
