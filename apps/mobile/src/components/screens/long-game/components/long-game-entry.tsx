import { useState, type ReactElement } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";

import { LONG_GAME_PICK_POOL } from "@wordpoker/game-rules";

import { INPUT_GROUP_COLORS } from "@/components/ui/input-group";
import { GameButton } from "@/components/ui/game-button";
import { fonts, ledger } from "@/constants/theme";
import { pickTitle } from "@/features/long-game/long-game-picks";
import type { LongGameRecords, SavedLongGame } from "@/features/long-game/long-game-save";

import { LongGameCard } from "./long-game-verdict";

export interface LongGameEntryProps {
  records: LongGameRecords;
  /** The run in progress on the device, if any. */
  saved: SavedLongGame | null;
  onContinue: () => void;
  /** A new run: from a typed seed, or a drawn one. */
  onNewRun: (seed?: number) => void;
  onLeave: () => void;
}

/** A typed seed the engine takes: a whole number, nothing else. */
export function parseSeed(text: string): number | null {
  const trimmed = text.trim();
  if (!/^-?\d+$/.test(trimmed)) return null;
  const seed = Number(trimmed);
  return Number.isSafeInteger(seed) ? seed : null;
}

/**
 * The Long Game's front door (STO-1155): the device's records, continue or a new run (confirmed
 * over a run in progress), a run from a typed seed, and every pick, discovered or not.
 */
export function LongGameEntry({ records, saved, onContinue, onNewRun, onLeave }: LongGameEntryProps): ReactElement {
  const [seedText, setSeedText] = useState("");
  // The new run waiting on a confirm, while a saved one would be lost: `undefined` asks nothing.
  const [pending, setPending] = useState<{ seed?: number } | undefined>(undefined);
  const typed = parseSeed(seedText);
  const start = (seed?: number) => (saved === null ? onNewRun(seed) : setPending({ seed }));

  if (pending !== undefined && saved !== null) {
    return (
      <LongGameCard kicker="NEW RUN?" line="Start over from table 1" detail={`Your run at table ${saved.run.table} will be lost.`}>
        <GameButton label="START OVER" onPress={() => onNewRun(pending.seed)} testID="long-game-confirm-new-run" variant="gold" />
        <GameButton label="KEEP MY RUN" onPress={() => setPending(undefined)} variant="dark" />
      </LongGameCard>
    );
  }

  const best = records.bestWord === null ? "no best word yet" : `best word ${records.bestWord.word} · ${records.bestWord.score} PTS`;
  return (
    <LongGameCard
      kicker="THE LONG GAME"
      line={records.furthestTable === 0 ? "No runs yet" : `Furthest table ${records.furthestTable}`}
      detail={`${best} · ${records.runWins} ${records.runWins === 1 ? "run win" : "run wins"}`}
    >
      {saved !== null ? (
        <GameButton label={`CONTINUE · TABLE ${saved.run.table}`} onPress={onContinue} testID="long-game-continue-run" variant="gold" />
      ) : null}
      <GameButton label="NEW RUN" onPress={() => start()} testID="long-game-new-run" variant={saved === null ? "gold" : "dark"} />
      <View style={styles.seedRow}>
        <TextInput
          accessibilityLabel="Run seed"
          inputMode="numeric"
          onChangeText={setSeedText}
          placeholder="Seed"
          placeholderTextColor={INPUT_GROUP_COLORS.placeholder}
          style={styles.seedInput}
          testID="long-game-seed-input"
          value={seedText}
        />
        <GameButton disabled={typed === null} label="PLAY SEED" onPress={() => typed !== null && start(typed)} testID="long-game-play-seed" variant="dark" />
      </View>
      <View style={styles.rule} />
      <Text style={styles.heading}>{`PICKS · ${records.discovered.length} OF ${LONG_GAME_PICK_POOL.length} FOUND`}</Text>
      <View style={styles.picks} testID="long-game-picks">
        {LONG_GAME_PICK_POOL.map((id) => {
          const found = records.discovered.includes(id);
          return (
            <Text key={id} style={[styles.pick, !found && styles.undiscovered]} testID={found ? `long-game-pick-${id}` : undefined}>
              {found ? pickTitle(id) : "???"}
            </Text>
          );
        })}
      </View>
      <GameButton label="LEAVE" onPress={onLeave} variant="dark" />
    </LongGameCard>
  );
}

const styles = StyleSheet.create({
  seedRow: { alignItems: "center", flexDirection: "row", gap: 8 },
  seedInput: {
    backgroundColor: INPUT_GROUP_COLORS.fill,
    borderColor: INPUT_GROUP_COLORS.border,
    borderRadius: 12,
    borderWidth: 2,
    color: INPUT_GROUP_COLORS.text,
    flex: 1,
    // Without it the field keeps its intrinsic width and pushes PLAY SEED out of the card.
    minWidth: 0,
    fontFamily: fonts.rubikMedium,
    fontSize: 16,
    minHeight: 44,
    paddingHorizontal: 12,
  },
  rule: { backgroundColor: "rgba(247,231,181,0.14)", height: 2, marginVertical: 4 },
  heading: { color: ledger.goldText, fontFamily: fonts.arcade, fontSize: 12, letterSpacing: 1.2, textAlign: "center" },
  picks: { flexDirection: "row", flexWrap: "wrap", gap: 6, justifyContent: "center" },
  pick: {
    borderColor: "rgba(247,231,181,0.3)",
    borderRadius: 10,
    borderWidth: 1,
    color: ledger.parchment,
    fontFamily: fonts.rubikMedium,
    fontSize: 13,
    overflow: "hidden",
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  undiscovered: { color: ledger.onFeltDim, opacity: 0.6 },
});
