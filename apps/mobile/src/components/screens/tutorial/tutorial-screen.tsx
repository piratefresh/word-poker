import { router } from "expo-router";
import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";

import type { Dictionary } from "@wordpoker/game-rules";

import { FREE_PLAY } from "@/components/hud";
import { HELPER_TOUR } from "@/components/onboarding/tours";
import { GameScreen } from "@/components/screens/game/game-screen";
import { SimpleWinResultOverlay } from "@/components/screens/results/simple-win-result-overlay";
import { useSimpleWinCelebration } from "@/components/screens/results/use-simple-win-celebration";
import { CoachProvider, useCoachTour, useCoachVoice } from "@/components/ui/coach";
import {
  WordBuilder,
  WordCheckButton,
  WordHand,
  WordShuffleButton,
} from "@/components/word-builder";
import { colors, type } from "@/constants/theme";
import { useDictionary } from "@/features/table/use-dictionary";
import { useTutorialGame } from "@/features/tutorial/use-tutorial-game";
import { TUTORIAL_DONE, writeItem } from "@/lib/storage/claim-store";

/**
 * The guided first hand (STO-251): the offline table, played to a script, with the coach pointing
 * at the real controls.
 *
 * Nothing here is a copy of the game. The felt is `GameScreen`, the rack and the draft are the
 * shared word builder, the action row is the felt's own, and the payoff is the win celebration —
 * the same pieces `/offline` assembles. Its Continue takes the player home. What the lesson adds is `useTutorialGame`: the scripted
 * deal and opponents, and a clock that stands still while the coach explains. The felt's How to
 * play still opens its tour of the controls, and holds the lesson while it is up.
 *
 * Practice chips only: the lesson touches no wallet and needs no server once the screen is open.
 */
export function TutorialScreen() {
  const dictionary = useDictionary();

  return (
    <View style={styles.screen}>
      {dictionary === null ? (
        <View style={styles.loading}>
          <Text style={styles.loadingText}>Setting the table…</Text>
        </View>
      ) : (
        <TutorialTable dictionary={dictionary} />
      )}
    </View>
  );
}

function TutorialTable({ dictionary }: { dictionary: Dictionary }) {
  const help = useCoachTour("helper", HELPER_TOUR);
  const lesson = useTutorialGame({ dictionary, paused: help.tour !== null });
  const { game, words, results } = lesson;
  const { active: celebratingWin } = useSimpleWinCelebration(results);
  // The lesson's last word, said over the win: what the player just learned, in one line.
  useCoachVoice(celebratingWin ? WIN_VOICE : undefined);
  const finished = game.phase === "payout" && results !== null;
  useEffect(() => {
    if (finished) writeItem(TUTORIAL_DONE, "1");
  }, [finished]);

  return (
    <WordBuilder
      community={game.community}
      wordCheck={lesson.wordCheck}
      onCheckWord={lesson.checkWord}
      confirmable={words?.confirmable ?? false}
      confirmed={words?.confirmed ?? false}
      onDraft={lesson.setDraft}
      open={words?.open ?? false}
      plays={words?.plays ?? []}
      privateTiles={game.privateTiles}
      reason={words?.reason ?? null}
      score={words?.score ?? null}
      word={words?.word ?? ""}
    >
      <CoachProvider
        style={styles.table}
        // Skip leaves without writing `tutorial-done`, so Home's Tutorial slab keeps glowing.
        tour={help.tour ?? (lesson.coach && { ...lesson.coach, onClose: leave })}
      >
        <GameScreen
          liveControl={lesson.liveControl}
          // Free play: the tutorial's chips are part of the lesson, not the player's Wallet.
          balance={FREE_PLAY}
          clockHeld={lesson.held}
          game={game}
          winOverlay={
            // The lesson ends on the win: its Continue goes home, with no results table to read.
            celebratingWin && results !== null ? (
              <SimpleWinResultOverlay key={results.hand} onComplete={leave} snapshot={results} />
            ) : null
          }
          onAllIn={lesson.allIn}
          onBet={lesson.wager}
          onCheckOrCall={lesson.primary}
          onChipFlightEnd={lesson.endChipFlight}
          onFold={lesson.fold}
          onHelp={help.open}
          onRaise={lesson.wager}
          onRaiseAmountChange={lesson.changeRaise}
          onRaiseOpenChange={lesson.changeRaiseOpen}
          rack={
            <>
              <WordHand
                actions={
                  <>
                    <WordShuffleButton />
                    <WordCheckButton />
                  </>
                }
              />
            </>
          }
        />
      </CoachProvider>
    </WordBuilder>
  );
}

/** "You won! Welcome to Word Poker. Best word takes the pot." (Relative: Jest maps `@/` to `src/`.) */
const WIN_VOICE: number = require("../../../../assets/sounds/coach/lesson-win.mp3");

/** A deep link can land here with nothing behind it, so fall back to home. */
function leave() {
  if (router.canGoBack()) router.back();
  else router.replace("/");
}

const styles = StyleSheet.create({
  screen: {
    backgroundColor: colors.bg,
    flex: 1,
  },
  table: { flex: 1, overflow: "hidden" },
  loading: {
    alignItems: "center",
    flex: 1,
    justifyContent: "center",
  },
  loadingText: {
    ...type.label,
  },
});
