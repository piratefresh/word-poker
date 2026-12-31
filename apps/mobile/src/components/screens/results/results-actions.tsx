import type { ReactElement } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated";

import { countdownLabel, SitOutToggle, useNextHandCountdown } from "@/components/screens/game/continuous-play";
import { GameButton } from "@/components/ui/game-button";
import { resultsEntrance, spacing } from "@/constants/theme";

import { beatProgress } from "./use-results-entrance";

export interface ResultsActionsProps {
  /** The entrance's shared clock: the row fades in on its own beat of it. */
  readonly clock: SharedValue<number>;
  /** Whether the sequence has settled — the primary's own gate. */
  readonly ready: boolean;
  readonly inline?: boolean;
  readonly replay?: { readonly requested: number; readonly total: number };
  /**
   * Continuous play (STO-1110): the table deals on its own at `at` (this device's clock), and the
   * seat may sit the next hand out. The primary then reads the countdown and deals sooner.
   */
  readonly nextHand?: NextHandProps;
  readonly onDeal: () => void;
  readonly onExit: () => void;
}

export interface NextHandProps {
  readonly at: number | null;
  readonly sitOutNext: boolean;
  readonly onSitOut: (sitOut: boolean) => void;
}

export function ResultsActions({ clock, ready, inline, replay, nextHand, onDeal, onExit }: ResultsActionsProps): ReactElement {
  const countdown = countdownLabel(useNextHandCountdown(nextHand?.at ?? null));
  const dealLabel = countdown ?? (replay ? `PLAY ANOTHER ${replay.requested}/${replay.total}` : "DEAL ANOTHER");
  const accessibleDealLabel = countdown !== null
    ? `${countdown}. Deal now`
    : replay
      ? `Play another hand, ${replay.requested} of ${replay.total} players want to play again`
      : "Deal another hand";
  const enter = useAnimatedStyle(() => ({
    opacity: beatProgress(clock, resultsEntrance.cta, resultsEntrance.ctaIn),
  }));

  return (
    <Animated.View style={[styles.column, inline && styles.row, enter]}>
      <View style={[styles.row, inline && styles.inline]}>
        <GameButton
          accessibilityLabel="Main menu"
          compact
          horizontalPadding={spacing.sm}
          label="MAIN MENU"
          onPress={onExit}
          style={styles.menu}
          testID="results-main-menu"
          variant="dark"
        />
        <GameButton
          accessibilityLabel={accessibleDealLabel}
          compact
          disabled={!ready}
          horizontalPadding={spacing.sm}
          label={dealLabel}
          onPress={onDeal}
          style={styles.deal}
          testID="results-deal"
          variant="gold"
        />
      </View>
      {nextHand === undefined ? null : (
        <SitOutToggle onChange={nextHand.onSitOut} sitOutNext={nextHand.sitOutNext} />
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  column: { gap: spacing.sm },
  row: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  inline: { flex: 1 },
  menu: { flexGrow: 1 },
  // Reserve space for the replay count and countdown so the buttons stay put as they change.
  deal: { flexBasis: 164, flexGrow: 2 },
});
