/**
 * results-screen.tsx — the hand's payoff, over the felt it was played on.
 *
 * One screen, after every hand: the hand's number, the table with every seat still in its place
 * and the pot in the middle (STO-960), the two ways out, and a rating card. It is a scroll view
 * rather than a live surface — no timers of its own, no sockets, one frozen payload and one
 * entrance sequence (STO-379).
 *
 * The table owns the renderer and keeps it mounted through the modal. Both modes supply the
 * settled hand and their own deal action. Switching to the fallback never remounts the modal.
 *
 * The payload is frozen the moment it is handed over: the table can advance behind this
 * surface (a deal, a bot's beat), and nothing rendered here may follow it — a scoreboard that
 * re-rendered mid-entrance would show a hand nobody played.
 */

import { QUEST_CATALOG } from "@wordpoker/game-rules";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useRef, useState, type ReactElement } from "react";
import { Modal, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { isCompactWindow } from "@/components/screens/game/screen-scale";
import {
  colors,
  fonts,
  fontSize,
  radius,
  resultsTable,
  spacing,
} from "@/constants/theme";
import type { TableSkin } from "@/features/table/table-preferences";
import { MODAL_ORIENTATIONS } from "@/lib/ui/modal-orientations";
import { useQuests, type HandReport } from "@/lib/quests/quests-provider";
import { useResultsEntrance } from "./use-results-entrance";

import { PondResultsLayer } from "./pond-results-layer";
import { RatingCard } from "./rating-card";
import { ResultsActions, type NextHandProps } from "./results-actions";
import { ResultsArt, resultsDeck } from "./results-art";
import { ResultsHeader } from "./results-header";
import { ResultsTable } from "./results-table";
import { RiverReview, type RiverReviewProps } from "./river-review";
import type { ResultsSnapshot } from "./results-types";

export interface ResultsScreenProps {
  /** The settled hand, mapped once by `buildResultsSnapshot`. */
  readonly snapshot: ResultsSnapshot;
  /** This hand's quest claim: only the quests it completed are shown. */
  readonly report?: HandReport | null;
  /** Undefined while the renderer is loading, disabled or unavailable. */
  readonly skin?: TableSkin;
  /** Leaves for the next hand (the engine's own `deal`). */
  readonly replay?: { readonly requested: number; readonly total: number };
  /** River Review (§44), for the seat that holds it: drawn under the scoreboard. */
  readonly review?: RiverReviewProps;
  /** Continuous play (STO-1110): the countdown to the table's own deal, and the sit-out toggle. */
  readonly nextHand?: NextHandProps;
  /** The surface is up (once, on mount): offline starts the next hand's clock here (STO-1110). */
  readonly onShown?: () => void;
  readonly onDeal: () => void;
  /** Leaves the table for the home tabs — what the back control shares. */
  readonly onExit: () => void;
}

export function ResultsScreen({ snapshot, report, skin: activeSkin, replay, review, nextHand, onShown, onDeal, onExit }: ResultsScreenProps): ReactElement {
  const shown = useRef(onShown);
  useEffect(() => {
    shown.current?.();
  }, []);
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  // Frozen here, once: the surface renders the hand it was opened on, whatever the table does
  // next (STO-380's acceptance criterion, and the reason this is a `useState` and not a prop).
  // Keep the same host through GPU fallback so the countdown and rating survive.
  const [{ hand, overPond }] = useState(() => ({ hand: snapshot, overPond: activeSkin === "lily-pad-lounge" }));
  const Layer = overPond ? PondResultsLayer : Modal;
  const { claimOutcomes } = useQuests();
  const outcome = report ? claimOutcomes[report.handToken] : undefined;
  const completed = outcome?.status === "confirmed" ? outcome.completed : [];

  const heroWon = hand.seats.some((seat) => seat.isYou && seat.takesPot);
  const { clock, fade, ready } = useResultsEntrance({ heroWon });
  const [artFailed, setArtFailed] = useState(false);
  const onArtError = () => setArtFailed(true);
  const skin = artFailed ? undefined : activeSkin;
  const deck = resultsDeck(skin, landscape, heroWon);
  const pond = skin === "lily-pad-lounge";
  const widePond = pond && landscape;
  const compact = pond && isCompactWindow({ width, height: height - insets.top - insets.bottom });
  const gutter = compact ? spacing.sm : spacing.gutter;
  // Keep the hand and its artwork together on tablets and desktop.
  const sheet = skin && { maxWidth: landscape ? 960 : 480 };
  const sides = {
    paddingLeft: Math.max(gutter, insets.left),
    paddingRight: Math.max(gutter, insets.right),
  };

  const content = useAnimatedStyle(() => ({ opacity: fade.get() }));

  const summary = (
    <Text
      style={[styles.summary, skin && styles.summaryOnArt, pond && styles.pondSummary, landscape && !pond && styles.summaryRow]}
      testID="results-summary"
    >
      {hand.summary}
    </Text>
  );
  const actions = (
    <ResultsActions
      clock={clock}
      inline={widePond}
      nextHand={nextHand}
      onDeal={onDeal}
      onExit={onExit}
      ready={ready}
      replay={replay}
    />
  );

  return (
    // `onRequestClose` is Android's hardware back: it does exactly what `Main menu` does, and
    // never backs into a hand that has already paid out (STO-383).
    <Layer
      supportedOrientations={MODAL_ORIENTATIONS}
      animationType={pond ? "none" : "fade"}
      onRequestClose={onExit}
      testID="results-modal"
      transparent
      visible
    >
      <View
        style={[styles.surface, skin && { backgroundColor: deck?.room ?? "transparent" }]}
        testID="results-surface"
      >
        {skin && !deck ? (
          <LinearGradient
            colors={pond
              ? ["rgba(0,28,39,0.78)", "rgba(0,28,39,0.12)", "rgba(0,28,39,0.1)", "rgba(0,28,39,0.78)"]
              : ["rgba(0,0,0,0.48)", "rgba(0,0,0,0.12)", "rgba(0,0,0,0.24)", "rgba(0,0,0,0.72)"]}
            locations={[0, 0.22, 0.7, 1]}
            pointerEvents="none"
            style={StyleSheet.absoluteFill}
          />
        ) : null}
        <View style={[styles.sheet, sheet]}>
          {deck && <ResultsArt deck={deck} section="header" inset={insets.top} onError={onArtError} />}
          <ResultsHeader hand={hand.hand} onBack={onExit} summary={widePond && summary} />
        </View>
        <Animated.View style={[styles.sheet, sheet, styles.body, content]}>
          <ScrollView contentContainerStyle={styles.scroll} testID="results-scroll">
            <View style={[styles.board, sides, (widePond || compact) && styles.shortBoard]}>
              {deck && <ResultsArt deck={deck} section="board" onError={onArtError} />}
              <ResultsTable clock={clock} compact={compact} landscape={landscape} skin={skin} snapshot={hand} />
            </View>

            <View style={[styles.content, sides, { paddingBottom: pond ? spacing.lg : insets.bottom + spacing.huge }]}>
              {deck && <ResultsArt deck={deck} section="footer" onError={onArtError} />}
              {pond ? !landscape && summary : (
                <View style={landscape ? styles.footerRow : styles.footer}>
                  {summary}
                  <View style={[styles.actions, landscape && styles.actionsRow]}>{actions}</View>
                </View>
              )}

              {review === undefined ? null : <RiverReview {...review} />}

              {/* The quests this hand completed (STO-525); nothing renders when none did, so
                  `.maestro/offline-hand.yaml` sees the same screen it always has. */}
              {completed.length > 0 ? (
                <View style={styles.questChips} testID="quest-completions">
                  {completed.map((id) => {
                    const def = QUEST_CATALOG.find((candidate) => candidate.id === id);
                    if (def === undefined) return null;
                    return (
                      <View key={id} style={styles.questChip} testID={`quest-complete-${id}`}>
                        <Text style={styles.questChipText}>{`★ ${def.title} · +${def.reward}`}</Text>
                      </View>
                    );
                  })}
                </View>
              ) : null}

              {/* A rating is only worth its replay: a table that keeps its seed has no card. */}
              {hand.seed !== null ? (
                <View style={[styles.rating, skin && styles.ratingOnArt, pond && styles.pondRating]}>
                  <RatingCard handNo={hand.hand} seed={hand.seed} />
                </View>
              ) : null}
            </View>
          </ScrollView>
          {pond && (
            <View style={[styles.dock, sides, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}>
              {actions}
            </View>
          )}
        </Animated.View>
      </View>
    </Layer>
  );
}

const styles = StyleSheet.create({
  surface: { backgroundColor: resultsTable.room, flex: 1 },
  sheet: { alignSelf: "center", width: "100%" },
  body: { flex: 1 },
  scroll: { flexGrow: 1 },
  board: { paddingTop: spacing.sm },
  shortBoard: { paddingTop: 0 },
  dock: { alignSelf: "center", width: "100%", maxWidth: 760, paddingTop: spacing.xs },
  content: {
    flexGrow: 1,
    gap: spacing.md,
    paddingTop: spacing.md,
    width: "100%",
  },
  footer: { flexDirection: "column-reverse", gap: spacing.sm },
  footerRow: { alignItems: "center", flexDirection: "row", gap: spacing.lg },
  summary: {
    color: colors.textDim,
    fontFamily: fonts.mono,
    fontSize: fontSize.micro,
    letterSpacing: 1.4,
  },
  summaryRow: { flex: 1 },
  summaryOnArt: { color: colors.textBright, textAlign: "center" },
  pondSummary: {
    alignSelf: "center",
    backgroundColor: "rgba(2,36,42,0.86)",
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  pondRating: { alignSelf: "center", backgroundColor: "#06272d", marginTop: spacing.huge, maxWidth: 480, width: "100%" },
  actions: { alignSelf: "stretch" },
  actionsRow: { flex: 1 },
  // The rating is the afterthought of the payoff: under the scoreboard, spaced off it.
  rating: { marginTop: spacing.md },
  ratingOnArt: { backgroundColor: colors.scrim, borderRadius: radius.lg },
  questChips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs, marginTop: spacing.sm },
  questChip: {
    backgroundColor: colors.goldDeep,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  questChipText: {
    color: colors.goldHi,
    fontFamily: fonts.monoBold,
    fontSize: fontSize.caption,
    letterSpacing: 1,
  },
});
