import { useState, type ReactElement } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { POWER_UPS, isPowerUpId, type LongGamePickId } from "@wordpoker/contracts";
import { LONG_GAME_RULES, tableBoss, tableTarget, type LongGameRun } from "@wordpoker/game-rules";

import { PowerEmblem } from "@/components/powers";
import { GameButton } from "@/components/ui/game-button";
import { fonts, ledger } from "@/constants/theme";
import { BOSS_RULES, pickLine, pickTitle } from "@/features/long-game/long-game-picks";
import { rivalName } from "@/features/long-game/use-long-game";

import { LongGameCard } from "./long-game-verdict";

export interface LongGameDraftProps {
  /** A run with its draft open: before table 1, or after a clear. */
  run: LongGameRun;
  onTake: (pick: LongGamePickId, replacing?: LongGamePickId) => void;
  onPass: () => void;
  onLeave: () => void;
}

/**
 * The run's draft (STO-1154, §48): the three offers, each with its name and line, the loadout as
 * it stands, and the table the pick goes into, its boss and rule on a boss table. One is taken or
 * the draft is passed; with the loadout full, taking one first asks which held pick it replaces.
 * The frame and the pick-then-replace step are Story's draft's (`StoryDraft`).
 */
export function LongGameDraft({ run, onTake, onPass, onLeave }: LongGameDraftProps): ReactElement {
  const offers = run.draft ?? [];
  const [chosen, setChosen] = useState<LongGamePickId | null>(offers[0] ?? null);
  const [replacing, setReplacing] = useState<LongGamePickId | null>(null);
  const full = run.loadout.length >= LONG_GAME_RULES.loadoutCap;

  const table = run.status === "drafting" ? run.table + 1 : run.table;
  const boss = run.status === "drafting" ? tableBoss(run.seed, table) : run.boss;
  const rival = rivalName({ boss });
  const swapping = replacing !== null;

  const take = () => {
    if (chosen === null) return;
    if (full && !swapping) {
      setReplacing(run.loadout[0] ?? null);
      return;
    }
    onTake(chosen, replacing ?? undefined);
  };

  return (
    <LongGameCard
      kicker={run.table === 1 && run.status === "playing" ? "THE LONG GAME · DRAFT" : `DRAFT · BEFORE TABLE ${table}`}
      line={swapping && chosen !== null ? `Swap out which for ${pickTitle(chosen)}?` : "Take one pick, or pass"}
      detail={`Table ${table} · reach ${tableTarget(table)} PTS in ${LONG_GAME_RULES.handsPerTable} hands against ${rival}.`}
    >
      {boss === null ? null : (
        <View accessible style={styles.boss} testID="long-game-draft-boss">
          <Text style={styles.label}>{`BOSS TABLE · ${rival.toUpperCase()}`}</Text>
          <Text style={styles.bossRule}>{`${BOSS_RULES[boss.rule].title}: ${BOSS_RULES[boss.rule].line}`}</Text>
        </View>
      )}
      <View style={styles.cards}>
        {(swapping ? run.loadout : offers).map((id) => (
          <PickCard
            id={id}
            key={id}
            on={id === (swapping ? replacing : chosen)}
            onPress={() => (swapping ? setReplacing(id) : setChosen(id))}
          />
        ))}
      </View>
      {swapping ? null : <Loadout loadout={run.loadout} />}
      {chosen === null ? null : (
        <GameButton
          label={swapping ? `SWAP FOR ${pickTitle(chosen).toUpperCase()}` : `TAKE ${pickTitle(chosen).toUpperCase()}`}
          onPress={take}
          testID="long-game-take"
          variant="gold"
        />
      )}
      {swapping ? (
        <GameButton label="BACK" onPress={() => setReplacing(null)} testID="long-game-draft-back" variant="dark" />
      ) : (
        <>
          <GameButton label="PASS" onPress={onPass} testID="long-game-pass" variant="dark" />
          <GameButton label="LEAVE" onPress={onLeave} variant="dark" />
        </>
      )}
    </LongGameCard>
  );
}

function PickCard({ id, on, onPress }: { id: LongGamePickId; on: boolean; onPress: () => void }): ReactElement {
  return (
    <Pressable
      accessibilityLabel={`${pickTitle(id)}. ${pickLine(id)}`}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={[styles.card, on && styles.cardOn]}
      testID={`long-game-draft-${id}`}
    >
      {isPowerUpId(id) ? <PowerEmblem icon={POWER_UPS[id].icon} size={40} /> : <Text style={styles.kind}>RUN</Text>}
      <Text style={styles.name}>{pickTitle(id).toUpperCase()}</Text>
      <Text style={styles.text}>{pickLine(id)}</Text>
    </Pressable>
  );
}

/** The picks held, in the order taken, against the cap. */
function Loadout({ loadout }: { loadout: readonly LongGamePickId[] }): ReactElement {
  return (
    <View style={styles.loadout} testID="long-game-draft-loadout">
      <Text style={styles.label}>{`HOLDING · ${loadout.length} OF ${LONG_GAME_RULES.loadoutCap}`}</Text>
      <Text style={styles.held}>{loadout.length === 0 ? "Nothing yet" : loadout.map(pickTitle).join(" · ")}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  boss: { alignItems: "center", backgroundColor: "rgba(107,52,22,0.35)", borderRadius: 12, gap: 4, padding: 10 },
  bossRule: { color: ledger.parchment, fontFamily: fonts.rubikMedium, fontSize: 13, textAlign: "center" },
  cards: { flexDirection: "row", gap: 8 },
  card: {
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.2)",
    borderColor: "rgba(243,230,196,0.16)",
    borderRadius: 14,
    borderWidth: 3,
    flex: 1,
    gap: 6,
    minHeight: 150,
    paddingHorizontal: 6,
    paddingVertical: 10,
  },
  cardOn: { backgroundColor: "rgba(247,215,122,0.12)", borderColor: "#f7d77a" },
  kind: { color: ledger.goldText, fontFamily: fonts.arcade, fontSize: 11, letterSpacing: 1, paddingVertical: 12 },
  name: { color: ledger.parchment, fontFamily: fonts.arcade, fontSize: 12, textAlign: "center" },
  text: { color: ledger.onFeltDim, fontFamily: fonts.rubikMedium, fontSize: 11.5, lineHeight: 15, textAlign: "center" },
  loadout: { alignItems: "center", gap: 2 },
  label: { color: ledger.goldText, fontFamily: fonts.arcade, fontSize: 11, letterSpacing: 1.2 },
  held: { color: ledger.parchment, fontFamily: fonts.rubikMedium, fontSize: 14, textAlign: "center" },
});
