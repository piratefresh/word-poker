import * as Clipboard from "expo-clipboard";
import { useState, type ReactElement, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import type { LongGameRun } from "@wordpoker/game-rules";

import { GameButton } from "@/components/ui/game-button";
import { colors, fonts, ledger } from "@/constants/theme";
import { bankBreakdown, pickTitle } from "@/features/long-game/long-game-picks";
import type { LongGameResults } from "@/features/long-game/long-game-save";
import { rivalName, type LongGameVerdict } from "@/features/long-game/use-long-game";

export interface LongGameVerdictProps {
  run: LongGameRun;
  verdict: LongGameVerdict;
  /** The hero's word at a showdown, as the results read it. */
  word: string | null;
  handsLeft: number;
  onNextHand: () => void;
  onToDraft: () => void;
  /** Ends a won run for its results. */
  onEndRun: () => void;
}

/** What the hand did to the target, in one line. */
export function handLine({ hand, banked }: LongGameVerdict, word: string | null, rival: string): string {
  const points = banked > 0 ? `+${banked} PTS banked` : banked < 0 ? `${banked} PTS` : "nothing banked";
  switch (hand.end) {
    case "rival-folded":
      return `${rival} folded · ${points}`;
    case "hero-folded":
      return `You folded · ${points}`;
    default:
      return hand.won ? `${word ?? "Your word"} · ${points}` : `Lost the showdown · ${points}`;
  }
}

function kicker(run: LongGameRun, verdict: LongGameVerdict): string {
  if (verdict.wonNow) return "RUN WON";
  if (verdict.cleared) return `TABLE ${run.table} CLEARED`;
  return `HAND ${run.handsUsed} · TABLE ${run.table}`;
}

function detail(run: LongGameRun, verdict: LongGameVerdict, handsLeft: number): string {
  if (verdict.wonNow) return "The first boss table is down. The run is yours, and it can keep going.";
  if (verdict.cleared) return `${run.banked} of ${run.target} banked · stacks refill for the next table`;
  return `${run.banked} of ${run.target} banked · ${handsLeft} ${handsLeft === 1 ? "hand" : "hands"} left`;
}

/**
 * The run's word on a settled hand, over the felt: the banked points step by step (the engine's
 * steps), then the next hand, a cleared table, or the run won (keep going, or end it for the
 * results). A run that ended shows `LongGameResultsCard` instead.
 */
export function LongGameVerdictCard({ run, verdict, word, handsLeft, onNextHand, onToDraft, onEndRun }: LongGameVerdictProps): ReactElement {
  const rival = rivalName(run);
  return (
    <LongGameCard kicker={kicker(run, verdict)} line={handLine(verdict, word, rival)} detail={detail(run, verdict, handsLeft)}>
      {verdict.rivalWord === null ? null : (
        <Fact label={`${rival.toUpperCase()} PLAYED`} testID="long-game-rival-word" value={`${verdict.rivalWord.word} · ${verdict.rivalWord.score} PTS`} />
      )}
      <BankBreakdown rival={rival} run={run} verdict={verdict} />
      {run.status === "drafting" ? (
        <>
          <GameButton label={verdict.wonNow ? "KEEP GOING" : "CONTINUE"} onPress={onToDraft} testID="long-game-continue" variant="gold" />
          {verdict.wonNow ? <GameButton label="END RUN" onPress={onEndRun} testID="long-game-end-run" variant="dark" /> : null}
        </>
      ) : (
        <GameButton label="NEXT HAND" onPress={onNextHand} testID="long-game-next-hand" variant="gold" />
      )}
    </LongGameCard>
  );
}

const END_LINE = { busted: "Out of chips", "out-of-hands": "Out of hands", ended: "Run ended" } as const;

/** A run's end: the table reached, why, the best word, the final loadout, and any new best. */
export function LongGameResultsCard({ results, onNewRun, onLeave }: { results: LongGameResults; onNewRun: () => void; onLeave: () => void }): ReactElement {
  const { table, reason, won, bestWord, loadout, newBestTable, newBestWord } = results;
  const best = [newBestTable ? "furthest table" : null, newBestWord ? "best word" : null].filter((part) => part !== null);
  return (
    <LongGameCard
      kicker={won ? "RUN WON" : "RUN OVER"}
      line={`Reached table ${table}`}
      detail={`${END_LINE[reason]} at table ${table}.`}
    >
      {best.length > 0 ? (
        <Text style={styles.newBest} testID="long-game-new-best">{`NEW BEST · ${best.join(" & ").toUpperCase()}`}</Text>
      ) : null}
      <Fact label="BEST WORD" value={bestWord === null ? "No showdown word" : `${bestWord.word} · ${bestWord.score} PTS`} />
      <Fact label="LOADOUT" value={loadout.length === 0 ? "Nothing held" : loadout.map(pickTitle).join(", ")} />
      <SeedLine seed={results.seed} />
      <View style={styles.rule} />
      <GameButton label="NEW RUN" onPress={onNewRun} testID="long-game-new-run" variant="gold" />
      <GameButton label="LEAVE" onPress={onLeave} variant="dark" />
    </LongGameCard>
  );
}

/**
 * The pause menu over a held table: the seed, back to the table, a new run (confirmed, since this
 * one is still going), ending a won run for its results, or leave; the run is saved as it stands
 * either way.
 */
export function LongGamePauseCard({
  run,
  onResume,
  onNewRun,
  onEndRun,
  onLeave,
}: {
  run: LongGameRun;
  onResume: () => void;
  onNewRun: () => void;
  /** Ends a won run for its results. */
  onEndRun: () => void;
  onLeave: () => void;
}): ReactElement {
  const [confirming, setConfirming] = useState(false);
  if (confirming) {
    return (
      <LongGameCard kicker="NEW RUN?" line="Start over from table 1" detail={`This run, at table ${run.table}, will be lost.`}>
        <GameButton label="START OVER" onPress={onNewRun} testID="long-game-confirm-new-run" variant="gold" />
        <GameButton label="KEEP PLAYING" onPress={() => setConfirming(false)} variant="dark" />
      </LongGameCard>
    );
  }
  return (
    <LongGameCard kicker="PAUSED" line={`Table ${run.table} · ${run.banked} of ${run.target} PTS`} detail="Your run is saved. Leave now and continue it later.">
      <SeedLine seed={run.seed} />
      <View style={styles.rule} />
      <GameButton label="RESUME" onPress={onResume} testID="long-game-resume" variant="gold" />
      {run.won ? <GameButton label="END RUN" onPress={onEndRun} testID="long-game-end-run" variant="dark" /> : null}
      <GameButton label="NEW RUN" onPress={() => setConfirming(true)} testID="long-game-new-run" variant="dark" />
      <GameButton label="LEAVE" onPress={onLeave} variant="dark" />
    </LongGameCard>
  );
}

/** The banked points in order: the word, each pick that triggered, the total, and why a word banked nothing. */
function BankBreakdown({ run, verdict, rival }: { run: LongGameRun; verdict: LongGameVerdict; rival: string }): ReactElement {
  const { lines, banked, total, floored, why } = bankBreakdown(verdict, run, rival);
  return (
    <View style={styles.breakdown} testID="long-game-breakdown">
      {lines.map((line) => (
        <View key={line.key} style={styles.step} testID={`long-game-step-${line.key}`}>
          <Text style={styles.stepLabel}>{line.label}</Text>
          <Text style={[styles.stepPoints, line.points < 0 && styles.loss]}>{signed(line.points)}</Text>
        </View>
      ))}
      {why === null ? null : <Text style={styles.why} testID="long-game-why">{why}</Text>}
      {verdict.shattered ? <Text style={styles.why} testID="long-game-shattered">Glass shattered and left your loadout.</Text> : null}
      <View style={styles.rule} />
      <View style={styles.step} testID="long-game-step-banked">
        <Text style={styles.totalLabel}>BANKED</Text>
        <Text style={styles.totalPoints}>{signed(banked)}</Text>
      </View>
      {floored ? <Text style={styles.why}>{"The table total can't go below 0."}</Text> : null}
      <View style={styles.step} testID="long-game-step-total">
        <Text style={styles.totalLabel}>TABLE TOTAL</Text>
        <Text style={styles.totalPoints}>{`${total} / ${run.target}`}</Text>
      </View>
    </View>
  );
}

function signed(points: number): string {
  return points > 0 ? `+${points}` : String(points);
}

function Fact({ label, value, testID }: { label: string; value: string; testID?: string }): ReactElement {
  return (
    <View style={styles.fact} testID={testID}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={styles.factValue}>{value}</Text>
    </View>
  );
}

/** The run's seed, and a tap that copies it so another run can be started from it. */
export function SeedLine({ seed }: { seed: number }): ReactElement {
  const [copied, setCopied] = useState<boolean | null>(null);
  const copy = async () => setCopied(await Clipboard.setStringAsync(String(seed)).catch(() => false));
  return (
    <Pressable accessibilityLabel={`Copy seed ${seed}`} accessibilityRole="button" onPress={copy} style={styles.fact} testID="long-game-seed">
      <Text style={styles.factLabel}>SEED</Text>
      <Text style={styles.factValue}>{`${seed} · ${copied === null ? "tap to copy" : copied ? "copied" : "couldn't copy"}`}</Text>
    </Pressable>
  );
}

export function LongGameCard({ kicker: title, line, detail: text, children }: { kicker: string; line: string; detail: string; children: ReactNode }): ReactElement {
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
  newBest: { color: ledger.goldText, fontFamily: fonts.arcade, fontSize: 14, letterSpacing: 1, textAlign: "center" },
  fact: { alignItems: "center", gap: 2 },
  factLabel: { color: ledger.onFeltDim, fontFamily: fonts.arcade, fontSize: 11, letterSpacing: 1.2 },
  factValue: { color: ledger.parchment, fontFamily: fonts.rubikMedium, fontSize: 15, textAlign: "center" },
  breakdown: { gap: 6 },
  step: { alignItems: "baseline", flexDirection: "row", justifyContent: "space-between" },
  stepLabel: { color: ledger.parchment, fontFamily: fonts.rubikMedium, fontSize: 15 },
  stepPoints: { color: ledger.parchment, fontFamily: fonts.arcade, fontSize: 15 },
  loss: { color: "#f08a6c" },
  why: { color: ledger.onFeltDim, fontFamily: fonts.rubikMedium, fontSize: 13, textAlign: "center" },
  totalLabel: { color: ledger.goldText, fontFamily: fonts.arcade, fontSize: 13, letterSpacing: 1 },
  totalPoints: { color: ledger.goldText, fontFamily: fonts.arcade, fontSize: 17 },
  rule: { backgroundColor: "rgba(247,231,181,0.14)", height: 2, marginVertical: 4 },
});
