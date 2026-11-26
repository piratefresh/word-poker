import type { ReactElement, ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { LONG_GAME_RULES, tableTarget, type LongGameRun } from "@wordpoker/game-rules";

import { GameButton } from "@/components/ui/game-button";
import { colors, fonts, ledger } from "@/constants/theme";
import { RIVAL_NAME, type LongGameVerdict } from "@/features/long-game/use-long-game";

export interface LongGameVerdictProps {
  run: LongGameRun;
  verdict: LongGameVerdict;
  /** The hero's word at a showdown, as the results read it. */
  word: string | null;
  handsLeft: number;
  onNextHand: () => void;
  onToDraft: () => void;
  onNewRun: () => void;
  onLeave: () => void;
}

/** What the hand did to the target, in one line. */
export function handLine({ hand, banked }: LongGameVerdict, word: string | null): string {
  if (banked > 0) return `${word ?? "Your word"} · +${banked} PTS banked`;
  switch (hand.end) {
    case "rival-folded":
      return `${RIVAL_NAME} folded · nothing banked`;
    case "hero-folded":
      return "You folded · nothing banked";
    default:
      return "Lost the showdown · nothing banked";
  }
}

function kicker(run: LongGameRun, verdict: LongGameVerdict): string {
  if (verdict.wonNow) return "RUN WON";
  if (verdict.cleared) return `TABLE ${run.table} CLEARED`;
  if (run.status === "ended") return "RUN OVER";
  return `HAND ${run.handsUsed} · TABLE ${run.table}`;
}

function detail(run: LongGameRun, verdict: LongGameVerdict, handsLeft: number): string {
  if (run.end !== null) {
    const why = run.end.reason === "busted" ? "out of chips" : "out of hands";
    return `Reached table ${run.end.table} · ${why} at ${run.banked} of ${run.target}`;
  }
  if (verdict.wonNow) return "The first boss table is down. The run is yours, and it can keep going.";
  if (verdict.cleared) return `${run.banked} of ${run.target} banked · stacks refill for the next table`;
  return `${run.banked} of ${run.target} banked · ${handsLeft} ${handsLeft === 1 ? "hand" : "hands"} left`;
}

/** The run's word on a settled hand, over the felt: the next hand, a cleared table, the run won, or the run over. */
export function LongGameVerdictCard({ run, verdict, word, handsLeft, onNextHand, onToDraft, onNewRun, onLeave }: LongGameVerdictProps): ReactElement {
  return (
    <LongGameCard kicker={kicker(run, verdict)} line={handLine(verdict, word)} detail={detail(run, verdict, handsLeft)}>
      {run.status === "ended" ? (
        <>
          <GameButton label="NEW RUN" onPress={onNewRun} testID="long-game-new-run" variant="gold" />
          <GameButton label="LEAVE" onPress={onLeave} variant="dark" />
        </>
      ) : run.status === "drafting" ? (
        <>
          <GameButton label={verdict.wonNow ? "KEEP GOING" : "CONTINUE"} onPress={onToDraft} testID="long-game-continue" variant="gold" />
          {verdict.wonNow ? <GameButton label="LEAVE" onPress={onLeave} variant="dark" /> : null}
        </>
      ) : (
        <GameButton label="NEXT HAND" onPress={onNextHand} testID="long-game-next-hand" variant="gold" />
      )}
    </LongGameCard>
  );
}

/**
 * The step in front of a table while the run's draft is open: before table 1, and after every
 * clear. It passes the draft for now; the draft screen (STO-1154) takes this place, offering
 * `run.draft` and closing it with `takePick`.
 */
export function LongGameTableStep({ run, onPlay, onLeave }: { run: LongGameRun; onPlay: () => void; onLeave: () => void }): ReactElement {
  const table = run.status === "drafting" ? run.table + 1 : run.table;
  return (
    <LongGameCard
      kicker={run.table === 1 && run.status === "playing" ? "THE LONG GAME" : `TABLE ${table}`}
      line={`Table ${table} · reach ${tableTarget(table)} PTS`}
      detail={`${LONG_GAME_RULES.handsPerTable} hands against ${RIVAL_NAME}. Only a showdown win banks your word's score.`}
    >
      <GameButton label={`PLAY TABLE ${table}`} onPress={onPlay} testID="long-game-play-table" variant="gold" />
      <GameButton label="LEAVE" onPress={onLeave} variant="dark" />
    </LongGameCard>
  );
}

function LongGameCard({ kicker: title, line, detail: text, children }: { kicker: string; line: string; detail: string; children: ReactNode }): ReactElement {
  return (
    <View style={styles.scrim} testID="long-game-card">
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.card}>
          <Text style={styles.kicker} testID="long-game-card-kicker">{title}</Text>
          <Text style={styles.line}>{line}</Text>
          <Text style={styles.detail}>{text}</Text>
          <View style={styles.rule} />
          {children}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: colors.scrim, elevation: 30, zIndex: 30 },
  scroll: { flexGrow: 1, justifyContent: "center", paddingHorizontal: 16, paddingVertical: 40 },
  card: {
    alignItems: "stretch",
    alignSelf: "center",
    backgroundColor: "#18231e",
    borderColor: "#6b3416",
    borderRadius: 26,
    borderWidth: 6,
    gap: 12,
    maxWidth: 420,
    paddingHorizontal: 18,
    paddingVertical: 24,
    width: "100%",
  },
  kicker: { color: ledger.goldText, fontFamily: fonts.arcade, fontSize: 15, letterSpacing: 1.5, textAlign: "center" },
  line: { color: ledger.parchment, fontFamily: fonts.arcade, fontSize: 20, textAlign: "center" },
  detail: { color: ledger.onFeltDim, fontFamily: fonts.rubikMedium, fontSize: 14, textAlign: "center" },
  rule: { backgroundColor: "rgba(247,231,181,0.14)", height: 2, marginVertical: 4 },
});
