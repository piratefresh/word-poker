/**
 * results-table.tsx — the settled hand, laid out the way it was sat (STO-960).
 *
 * You are at the bottom and everyone else keeps their side of the table, so a player can read who
 * bet what from where they sat. `MAX_SEATS` is four, so this is a plain arrangement of rows rather
 * than `PokerTable`'s ring: the seat plates are far wider than a nameplate and need the room.
 *
 * Landscape puts the side seats either side of the headline; portrait gives them a row of their own
 * above it. Seats keep their ladder order for the entrance, so the winner still lands first.
 */

import { LinearGradient } from "expo-linear-gradient";
import type { ReactElement, ReactNode } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";
import type { SharedValue } from "react-native-reanimated";

import { elevation, resultsEntrance, resultsTable, spacing } from "@/constants/theme";
import type { TableSkin } from "@/features/table/table-preferences";

import { ResultCard, type ResultCardSide } from "./result-card";
import { ResultsHeadlineView } from "./results-headline";
import type { ResultsSeat, ResultsSnapshot } from "./results-types";

// The gold winner ring and gain/loss colours stay the same across tables.
const PLATES = {
  regular: { backgroundColor: resultsTable.room, borderColor: "#ae9580", ...elevation.card },
  "soup-of-the-day": undefined,
  "pinball-orbit": { backgroundColor: "#21133e", borderColor: "#bf8353" },
  "lily-pad-lounge": { backgroundColor: "#06343a", borderColor: "#72cbb6", minWidth: 120 },
  "pirate-ship": { backgroundColor: "#081b36", borderColor: "#5e7084" },
  "winter-pop-up-book": { backgroundColor: "#0a2034", borderColor: "#55788a" },
  "hologram-table": { backgroundColor: "#260819", borderColor: "#b63b38" },
  "under-the-sofa": { backgroundColor: "#220d35", borderColor: "#805096" },
} satisfies Record<TableSkin, ViewStyle | undefined>;

export interface ResultsTableProps {
  readonly snapshot: ResultsSnapshot;
  readonly clock: SharedValue<number>;
  readonly landscape: boolean;
  readonly skin?: TableSkin;
  readonly compact?: boolean;
}

export function ResultsTable({ snapshot, clock, landscape, skin, compact }: ResultsTableProps): ReactElement {
  const pond = skin === "lily-pad-lounge";
  const others = snapshot.seats
    .filter((seat) => seat.seatIndex !== 0)
    .sort((a, b) => a.seatIndex - b.seatIndex);
  // Clockwise from your left: one opponent faces you, two sit either side, three fill the table.
  const [left, top, right] =
    others.length === 1
      ? [undefined, others[0], undefined]
      : others.length === 2
        ? [others[0], undefined, others[1]]
        : others;
  const you = snapshot.seats.find((seat) => seat.seatIndex === 0);

  const place = (seat: ResultsSeat | undefined, side: ResultCardSide): ReactNode => {
    if (seat === undefined) return null;
    const index = snapshot.seats.indexOf(seat);
    return (
      <ResultCard
        key={seat.playerId}
        compact={pond && (side === "top" || side === "bottom") && (landscape || compact)}
        landscape={landscape && !pond}
        motion={{
          clock,
          // The winner is the ladder's first place (§20): it enters on its own beat and the
          // field follows it in, one seat after another.
          at:
            index === 0
              ? resultsEntrance.winner
              : resultsEntrance.cards + (index - 1) * resultsEntrance.cardStagger,
          winner: seat.takesPot,
        }}
        plateStyle={skin && PLATES[skin]}
        seat={seat}
        side={side}
      />
    );
  };

  const headline = <ResultsHeadlineView clock={clock} onArt={!!skin} snapshot={snapshot} />;

  // Leave the lotus and notch in view. Long side words can wrap without
  // pushing the hero's seat below the action row on a short screen.
  if (pond && landscape) {
    return (
      <View style={styles.pondWide} testID="results-table">
        <View style={[styles.side, styles.sideEnd]}>{place(left, "left")}</View>
        <View style={styles.pondCentre}>
          {place(top, "top")}
          {headline}
          {place(you, "bottom")}
        </View>
        <View style={[styles.side, styles.sideStart]}>{place(right, "right")}</View>
      </View>
    );
  }

  return (
    <View
      style={[styles.table, skin && (landscape ? styles.wide : styles.tall), pond && styles.pond, compact && styles.compact]}
      testID="results-table"
    >
      {!skin ? (
        <LinearGradient
          colors={resultsTable.felt}
          pointerEvents="none"
          style={styles.felt}
          testID="results-felt"
        >
          <View style={styles.stitch} />
        </LinearGradient>
      ) : null}
      <View style={styles.row}>{place(top, "top")}</View>
      {landscape ? (
        <View style={styles.middle}>
          <View style={styles.side}>{place(left, "left")}</View>
          <View style={styles.centre}>{headline}</View>
          <View style={[styles.side, styles.sideEnd]}>{place(right, "right")}</View>
        </View>
      ) : (
        <>
          <View style={styles.middle}>
            <View style={pond ? styles.fitWord : styles.side}>{place(left, "left")}</View>
            <View style={[pond ? styles.fitWord : styles.side, styles.sideEnd]}>{place(right, "right")}</View>
          </View>
          {headline}
        </>
      )}
      <View style={styles.row}>{place(you, "bottom")}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  table: {
    gap: spacing.sm,
    padding: spacing.md,
  },
  wide: { gap: spacing.xs, minHeight: 316, justifyContent: "space-around", paddingTop: spacing.xs, paddingBottom: spacing.lg },
  tall: { minHeight: 520, justifyContent: "space-around" },
  pond: { paddingHorizontal: 0 },
  compact: { minHeight: 0, paddingVertical: 0, gap: spacing.xs },
  pondWide: { alignItems: "center", flexDirection: "row", gap: spacing.sm },
  pondCentre: { alignItems: "center", gap: spacing.xs, width: "47%", maxWidth: 308 },
  sideStart: { alignItems: "flex-start" },
  fitWord: { flexShrink: 1, minWidth: 0 },
  felt: { ...StyleSheet.absoluteFill, borderRadius: 28, overflow: "hidden" },
  // The design's stitched edge, an inset dashed line round the whole felt.
  stitch: {
    borderColor: resultsTable.stitch,
    borderRadius: 20,
    borderStyle: "dashed",
    borderWidth: 1.5,
    bottom: spacing.xs,
    left: spacing.xs,
    position: "absolute",
    right: spacing.xs,
    top: spacing.xs,
  },
  row: { alignItems: "center" },
  middle: {
    alignItems: "center",
    flexDirection: "row",
    gap: spacing.sm,
    justifyContent: "space-between",
  },
  side: { flex: 1, minWidth: 0 },
  sideEnd: { alignItems: "flex-end" },
  centre: { flexShrink: 0, maxWidth: "36%", paddingHorizontal: spacing.xs },
});
