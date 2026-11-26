import type { ReactElement } from "react";
import { StyleSheet, Text, View } from "react-native";

import type { Dictionary } from "@wordpoker/game-rules";

import { FREE_PLAY, PHASE_LABEL } from "@/components/hud";
import { GameScreen } from "@/components/screens/game/game-screen";
import { WordBuilder, WordCheckButton, WordHand, WordShuffleButton } from "@/components/word-builder";
import { palette, type } from "@/constants/theme";
import { useLongGame } from "@/features/long-game/use-long-game";
import { useDictionary } from "@/features/table/use-dictionary";

import { LongGameHud } from "./components/long-game-hud";
import { LongGameTableStep, LongGameVerdictCard } from "./components/long-game-verdict";

/**
 * The Long Game (STO-1151, §48): a run of heads-up tables against the rival on the offline
 * table, with the run's numbers under the rack and its verdict over the felt after every hand.
 * Every rule is game-rules' `long-game/run.ts`, driven by `useLongGame`. No Wallet: the chips are
 * the run's, and the header reads free play.
 */
export function LongGameScreen({ onLeave }: { onLeave: () => void }): ReactElement {
  const dictionary = useDictionary();
  return (
    <View style={styles.screen}>
      {dictionary === null ? (
        <View style={styles.center}>
          <Text style={type.bodyDim}>Setting the table…</Text>
        </View>
      ) : (
        <LongGameTable dictionary={dictionary} onLeave={onLeave} />
      )}
    </View>
  );
}

function LongGameTable({ dictionary, onLeave }: { dictionary: Dictionary; onLeave: () => void }): ReactElement {
  const { offline, run, handsLeft, verdict, nextHand, toDraft, passDraft, newRun } = useLongGame({ dictionary });
  const { game, words, results } = offline;
  const word = results?.seats.find((seat) => seat.isYou)?.word ?? null;

  return (
    <WordBuilder
      community={game.community}
      wordCheck={offline.wordCheck}
      onCheckWord={offline.checkWord}
      confirmable={words?.confirmable ?? false}
      confirmed={words?.confirmed ?? false}
      onDraft={offline.setDraft}
      open={words?.open ?? false}
      plays={words?.plays ?? []}
      privateTiles={game.privateTiles}
      reason={words?.reason ?? null}
      score={words?.score ?? null}
      word={words?.word ?? ""}
    >
      <View style={styles.table}>
        <GameScreen
          balance={FREE_PLAY}
          lesson={{ stamp: `${PHASE_LABEL[game.phase]} · TABLE ${run.table}` }}
          game={game}
          onBack={onLeave}
          onAllIn={offline.allIn}
          onBet={offline.wager}
          onCheckOrCall={offline.primary}
          onChipFlightEnd={offline.endChipFlight}
          onFold={offline.fold}
          onRaise={offline.wager}
          rack={
            <WordHand
              actions={
                <>
                  <WordShuffleButton />
                  <WordCheckButton />
                </>
              }
              footer={<LongGameHud banked={run.banked} handsLeft={handsLeft} table={run.table} target={run.target} />}
            />
          }
        />
      </View>
      {verdict !== null ? (
        <LongGameVerdictCard
          handsLeft={handsLeft}
          onLeave={onLeave}
          onNewRun={newRun}
          onNextHand={nextHand}
          onToDraft={toDraft}
          run={run}
          verdict={verdict}
          word={word}
        />
      ) : run.draft !== null ? (
        <LongGameTableStep onLeave={onLeave} onPlay={passDraft} run={run} />
      ) : null}
    </WordBuilder>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: palette.felt800, flex: 1 },
  center: { alignItems: "center", flex: 1, justifyContent: "center" },
  table: { flex: 1, overflow: "hidden" },
});
