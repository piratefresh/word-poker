import { router } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import type { Dictionary } from "@wordpoker/game-rules";

import { FREE_PLAY, PHASE_LABEL } from "@/components/hud";
import { HELPER_TOUR } from "@/components/onboarding/tours";
import { GameScreen } from "@/components/screens/game/game-screen";
import { useScreenScale } from "@/components/screens/game/screen-scale";
import { FingerHint, useRackHint } from "@/components/screens/warm-up/finger-hint";
import { CoachProvider, useCoachTour } from "@/components/ui/coach";
import {
  WordBuilder,
  WordCheckButton,
  WordHand,
  WordShuffleButton,
} from "@/components/word-builder";
import { RackPill } from "@/components/word-builder/rack-pill";
import { colors, type } from "@/constants/theme";
import { useDictionary } from "@/features/table/use-dictionary";
import { useLessonHint, type LessonHint } from "@/features/tutorial/use-lesson-hint";
import { useTutorialGame } from "@/features/tutorial/use-tutorial-game";
import { useLoopsEnabled } from "@/motion";

import { DealerPortrait } from "./dealer";
import { TutorialResult } from "./tutorial-result";
import { TutorialWarmUp } from "./tutorial-warm-up";

export function TutorialScreen({ startAtHand = false }: { startAtHand?: boolean }) {
  const dictionary = useDictionary();

  return (
    <View style={styles.screen}>
      {dictionary === null ? (
        <View style={styles.loading}>
          <Text style={type.label}>Setting the table…</Text>
        </View>
      ) : (
        <TutorialTable dictionary={dictionary} startAtHand={startAtHand} />
      )}
    </View>
  );
}

/** Keep the Regular table mounted through the warm-up, scripted hand and reveal. */
function TutorialTable({ dictionary, startAtHand }: { dictionary: Dictionary; startAtHand: boolean }) {
  const [warmUp, setWarmUp] = useState(!startAtHand);
  const awake = useLoopsEnabled();
  const help = useCoachTour("helper", HELPER_TOUR);
  const paused = warmUp || help.tour !== null || !awake;
  const lesson = useTutorialGame({ dictionary, paused });
  const { game, words, results } = lesson;
  const coach = paused ? null : lesson.coach;
  const hint = useLessonHint(coach?.steps[coach.index]?.id, awake);
  const live = paused ? null : lesson.liveControl;
  const stage = warmUp ? (
    <TutorialWarmUp
      dictionary={dictionary}
      onHand={(word) => {
        lesson.restart(word);
        setWarmUp(false);
      }}
      onLeave={leave}
    />
  ) : game.phase === "payout" && results !== null ? (
    <TutorialResult
      awake={awake}
      snapshot={results}
      onHome={leave}
      onReplay={() => {
        lesson.restart();
        setWarmUp(true);
      }}
    />
  ) : null;

  return (
    <View
      style={styles.table}
      onPointerDown={coach ? hint.reset : undefined}
      onTouchStart={coach ? hint.reset : undefined}
    >
      <CoachProvider
        tour={help.tour ?? (coach && {
          ...coach,
          portrait: <DealerPortrait size={38} />,
          hint: hint.level,
          onClose: leave,
        })}
      >
        <GameScreen
          lesson={{ stamp: game.wordSubmission ? "FINAL STAGE" : PHASE_LABEL[game.phase], stage }}
          liveControl={live}
          balance={FREE_PLAY}
          clockHeld={lesson.held}
          game={game}
          tableScene={{ skin: "regular", sittingOut: false, won: false }}
          onBack={leave}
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
            <WordBuilder
              community={game.community}
              wordCheck={lesson.wordCheck}
              onCheckWord={lesson.checkWord}
              confirmable={words?.confirmable ?? false}
              confirmed={live !== "rack" || !!words?.confirmed}
              onDraft={lesson.setDraft}
              open={live === "rack" && !!words?.open}
              plays={words?.plays ?? []}
              privateTiles={game.privateTiles}
              reason={words?.reason ?? null}
              score={words?.score ?? null}
              word={words?.word ?? ""}
            >
              <LessonRack word={lesson.target} level={hint.level} live={live === "rack"} />
            </WordBuilder>
          }
        />
      </CoachProvider>
    </View>
  );
}

function LessonRack({ word, level, live }: { word: string; level: LessonHint; live: boolean }) {
  const hint = useRackHint(word);
  const scale = useScreenScale();
  return (
    <WordHand
      hint={(geometry) => live && <FingerHint geometry={geometry} word={word} level={level} />}
      actions={
        <>
          {live && hint?.arrange ? (
            <RackPill
              label={hint.label}
              accessibilityLabel={hint.label}
              onPress={hint.arrange}
              testID="tutorial-move"
              scale={scale}
              disabled={false}
            />
          ) : <WordShuffleButton />}
          <WordCheckButton />
        </>
      }
    />
  );
}

/** A deep link can land here with nothing behind it. */
function leave() {
  if (router.canGoBack()) router.back();
  else router.replace("/");
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.bg, flex: 1 },
  table: { flex: 1, overflow: "hidden" },
  loading: { alignItems: "center", flex: 1, justifyContent: "center" },
});
