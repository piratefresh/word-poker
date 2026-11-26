import { useMemo, useState, type ReactElement } from "react";
import { StyleSheet, Text, View } from "react-native";

import { startRun, type Dictionary } from "@wordpoker/game-rules";

import { FREE_PLAY, PHASE_LABEL } from "@/components/hud";
import { PowerDrawReveal, PowerHeldChip, PowerUsePrompt, PowerUsedCard, swapFlipOf, usePowerTargeting } from "@/components/powers";
import { GameScreen } from "@/components/screens/game/game-screen";
import { BossTell } from "@/components/screens/story/components/story-hand/boss-tell";
import { WordBuilder, WordCheckButton, WordHand, WordShuffleButton } from "@/components/word-builder";
import { palette, type } from "@/constants/theme";
import { freshLongGame, loadLongGame, useLongGameRecords, type SavedLongGame } from "@/features/long-game/long-game-save";
import { rivalName, useLongGame } from "@/features/long-game/use-long-game";
import { randomSeed } from "@/features/offline/offline-seed";
import { useDictionary } from "@/features/table/use-dictionary";

import { LongGameDraft } from "./components/long-game-draft";
import { LongGameEntry } from "./components/long-game-entry";
import { LongGameHud } from "./components/long-game-hud";
import { LongGameMarks } from "./components/long-game-marks";
import { LongGamePauseCard, LongGameResultsCard, LongGameVerdictCard } from "./components/long-game-verdict";

/**
 * The Long Game (STO-1151, §48): a run of heads-up tables against the rival on the offline
 * table, with the run's numbers under the rack and its verdict over the felt after every hand.
 * Every rule is game-rules' `long-game/run.ts`, driven by `useLongGame`. No Wallet: the chips are
 * the run's, and the header reads free play.
 *
 * It opens on the entry (STO-1155): the device's records, and continue or a new run. The run is
 * saved on the device as it goes, so leaving and coming back picks it up where it stood.
 *
 * The build side (STO-1154): the draft over a held table, the loadout and boss rule under the
 * rack, held powers through Story's Power Draw, the picks that act at the table marked on the
 * felt as they do, and the banked points step by step in the verdict.
 */
export function LongGameScreen({ onLeave }: { onLeave: () => void }): ReactElement {
  const dictionary = useDictionary();
  const records = useLongGameRecords();
  // The run the table plays, once the entry has chosen one; `null` shows the entry.
  const [start, setStart] = useState<SavedLongGame | null>(null);
  const [saved] = useState(loadLongGame);
  return (
    <View style={styles.screen}>
      {start === null ? (
        <LongGameEntry
          onContinue={() => setStart(saved)}
          onLeave={onLeave}
          onNewRun={(seed) => setStart(freshLongGame(startRun(seed ?? randomSeed())))}
          records={records}
          saved={saved}
        />
      ) : dictionary === null ? (
        <View style={styles.center}>
          <Text style={type.bodyDim}>Setting the table…</Text>
        </View>
      ) : (
        <LongGameTable dictionary={dictionary} onLeave={onLeave} start={start} />
      )}
    </View>
  );
}

function LongGameTable({ dictionary, onLeave, start }: { dictionary: Dictionary; onLeave: () => void; start: SavedLongGame }): ReactElement {
  const { offline, run, handsLeft, hooked, verdict, nextHand, toDraft, takePick, passDraft, newRun, results: ending, endRun, paused, setPaused } =
    useLongGame({ dictionary, resume: start });
  const { game, words, results, powers, bossTells, runPicks } = offline;
  const word = results?.seats.find((seat) => seat.isYou)?.word ?? null;
  const rival = rivalName(run);
  const tell = bossTells[0];

  // Held powers play as in Story: the Power Draw on every deal, then chip → tile → confirm.
  const opponents = useMemo(
    () => game.players.flatMap((player) =>
      player === null || player.isHero || player.status === "fold" || player.status === "busted" ? [] : [{ id: player.id, name: player.name }]),
    [game.players],
  );
  const power = usePowerTargeting({ held: powers?.held, onUse: offline.usePower, opponents });
  const flip = swapFlipOf(powers?.swap, power.discarded);
  const ownCardShowing = powers?.used.some((notice) => notice.mine) ?? false;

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
      onPickTile={power.ownPick}
      swapFlip={flip === null ? null : { ...flip, revealed: !ownCardShowing }}
    >
      <View style={styles.table}>
        <GameScreen
          balance={FREE_PLAY}
          lesson={{ stamp: `${PHASE_LABEL[game.phase]} · TABLE ${run.table}` }}
          game={game}
          communityPickAim={power.tableAim}
          onPickCommunityTile={power.tablePick}
          heroSideAccessory={
            powers === null ? null : <PowerHeldChip active={power.targeting.stage !== "idle"} held={powers.held} onPress={power.toggle} />
          }
          hidePot={powers?.draw != null}
          modal={powers === null ? null : <PowerDrawReveal draw={powers.draw} held={powers.held?.id ?? null} onPick={offline.pickPower} />}
          overFelt={
            <>
              {game.phase === "payout" ? null : (
                <View pointerEvents="box-none" style={styles.marks}>
                  {tell === undefined ? null : <BossTell tell={tell} />}
                  <LongGameMarks
                    canStone={!(words?.confirmed ?? false)}
                    hooked={hooked}
                    onStone={offline.stoneTile}
                    picks={runPicks}
                    privateTiles={game.privateTiles}
                    rival={rival}
                    riverDealt={game.phase === "river"}
                  />
                </View>
              )}
              {powers === null ? null : (
                <>
                  <PowerUsePrompt onAim={power.aim} onCancel={power.cancel} onConfirm={power.confirm} opponents={opponents} power={powers.held?.id ?? null} targeting={power.targeting} />
                  <PowerUsedCard notices={powers.used} onDone={offline.endPowerUsed} />
                </>
              )}
            </>
          }
          onBack={() => setPaused(true)}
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
              footer={
                <LongGameHud
                  banked={run.banked}
                  boss={run.boss === null ? null : { name: rival, rule: run.boss.rule }}
                  handsLeft={handsLeft}
                  loadout={run.loadout}
                  table={run.table}
                  target={run.target}
                />
              }
            />
          }
        />
      </View>
      {ending !== null ? (
        <LongGameResultsCard onLeave={onLeave} onNewRun={() => newRun()} results={ending} />
      ) : paused ? (
        <LongGamePauseCard
          // The table stays paused under the results, so the hand in play never settles into an ended run.
          onEndRun={endRun}
          onLeave={onLeave}
          onNewRun={() => newRun()}
          onResume={() => setPaused(false)}
          run={run}
        />
      ) : verdict !== null ? (
        <LongGameVerdictCard
          handsLeft={handsLeft}
          onEndRun={endRun}
          onNextHand={nextHand}
          onToDraft={toDraft}
          run={run}
          verdict={verdict}
          word={word}
        />
      ) : run.draft !== null ? (
        <LongGameDraft key={`${run.table}-${run.status}`} onLeave={onLeave} onPass={passDraft} onTake={takePick} run={run} />
      ) : null}
    </WordBuilder>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: palette.felt800, flex: 1 },
  center: { alignItems: "center", flex: 1, justifyContent: "center" },
  table: { flex: 1, overflow: "hidden" },
  // Under the rival's seat, clear of its avatar and its blind badges, where Story's coach sits.
  marks: { gap: 6, left: 24, position: "absolute", right: 24, top: 115 },
});
