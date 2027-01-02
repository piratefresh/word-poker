import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, View } from "react-native";

import { DEFAULT_STAKES, type Dictionary } from "@wordpoker/game-rules";

import { MODAL_ORIENTATIONS } from "@/lib/ui/modal-orientations";
import { authClient } from "@/auth/client/auth-client";
import {
  PowerDrawReveal,
  PowerHeldChip,
  PowerUsePrompt,
  PowerUsedCard,
  swapFlipOf,
  usePowerTargeting,
} from "@/components/powers";
import { FREE_PLAY } from "@/components/hud";
import { HELPER_TOUR } from "@/components/onboarding/tours";
import { GameScreen } from "@/components/screens/game/game-screen";
import { reviewOf } from "@/components/screens/results/river-review";
import { ResultsScreen } from "@/components/screens/results/results-screen";
import { SitOutBanner } from "@/components/screens/game/continuous-play";
import { SimpleWinResultOverlay } from "@/components/screens/results/simple-win-result-overlay";
import { useSimpleWinCelebration } from "@/components/screens/results/use-simple-win-celebration";
import { useXpResultOverlay } from "@/components/screens/results/use-xp-result-overlay";
import { XpResultOverlay } from "@/components/screens/results/xp-result-overlay";
import { CoachProvider, useCoachTour } from "@/components/ui/coach";
import { GameButton } from "@/components/ui/game-button";
import {
  WordBuilder,
  WordCheckButton,
  WordHand,
  WordShuffleButton,
} from "@/components/word-builder";
import {
  border,
  colors,
  fonts,
  palette,
  radius,
  spacing,
  type,
} from "@/constants/theme";
import { pinnedCarry, pinnedPowerUps, pinnedSeed, pinnedStartingChips, pinnedTurnMs, randomSeed } from "@/features/offline/offline-seed";
import { useDictionary } from "@/features/table/use-dictionary";
import { readOfflineSkin, useTablePreference } from "@/features/table/table-preferences";
import { useOfflineGame } from "@/features/offline/use-offline-game";
import { useHistory } from "@/lib/history/history-provider";
import { posthog } from "@/lib/analytics/posthog";

/**
 * The offline table: a whole session played on the device with the server stopped.
 *
 * The screen is a shell around `GameScreen` — the felt, the seats, the HUD, the tiles, and
 * the countdown are the shipped hand rather than a copy of it — plus the word builder. The
 * felt's own rack is the strip the seat sorts from the first street on, with the draft read
 * above it as one line of text, so a seat can arrange its tiles while it waits.
 *
 * The felt's action row is the whole control surface: fold, check/call, the bet/raise slider
 * with the builder's shuffle at its head, and all-in with its own confirmation. The check
 * doubles as §19's confirm once the window opens — the word as it stands is locked in — so
 * there is no second row of word buttons to keep in step with it.
 *
 * The hand's payoff is the results surface, presented over the felt the moment the table
 * reaches `payout`: the hand's number, the pot, every seat that reached the reveal, and the
 * two ways out — from there the results' own primary is the only deal on the table.
 *
 * A session ends: a busted hero, or fewer than two seats that can still pay (ADR 0002), gets
 * the end-of-session sheet — every seat's final stack and a New game that resets the table.
 *
 * The table holds off until the dictionary is in hand: the hand is judged against it, so a
 * table without one is not a table yet.
 *
 * The seed is the table's own: pinned by the URL when one names it (`/offline?seed=…` — how
 * the E2E flow and a bug report sit down at the hand they mean) and drawn fresh otherwise,
 * so every visit to offline play deals a hand nobody has played instead of replaying one
 * rehearsal. It is drawn once per table, because the whole session replays from it: every
 * hand after the first derives its seed from this one, and a render that drew again would
 * deal the table a second time mid-session.
 */
export function OfflineGameScreen({
  turnDurationMs,
}: {
  /** Overrides how long a seat has to act. Only the tuning route passes one. */
  turnDurationMs?: number;
} = {}) {
  const dictionary = useDictionary();

  return (
    <View style={styles.screen}>
      {dictionary === null ? (
        <LoadingTable />
      ) : (
        <OfflineTable dictionary={dictionary} turnDurationMs={turnDurationMs} />
      )}
    </View>
  );
}

/** The felt's own colours while the word list loads: the table is coming, not missing. */
function LoadingTable() {
  return (
    <View style={styles.loading}>
      <Text style={styles.loadingText}>Setting the table…</Text>
    </View>
  );
}

function OfflineTable({
  dictionary,
  turnDurationMs,
}: {
  dictionary: Dictionary;
  turnDurationMs?: number;
}) {
  const { data: authSession } = authClient.useSession();
  const history = useHistory();
  const params = useLocalSearchParams<{
    seed?: string;
    opening?: string;
    powers?: string;
    turn?: string;
    chips?: string;
    carry?: string;
  }>();
  // A replay link stays pinned. Solo only names the opening deal for this visit.
  const [seed] = useState(() => pinnedSeed(params.seed) ?? pinnedSeed(params.opening) ?? randomSeed());
  useEffect(() => {
    if (params.opening !== undefined) router.setParams({ opening: undefined });
  }, [params.opening]);
  // The table's power-up mode rides the URL too (`?powers=wild`), and is the table's for the whole
  // session: read once, on the way in, like the seed.
  const [powerUps] = useState(() => pinnedPowerUps(params.powers));
  // The tray's STARTING CHIPS (`?chips=2500`): every seat sits down with it, and a new session
  // deals it again.
  const [startingStack] = useState(() => pinnedStartingChips(params.chips) ?? DEFAULT_STAKES.startingStack);
  // And whether the stacks carry between hands (`?carry=1`), or every hand deals that stack again.
  const [carryStacks] = useState(() => pinnedCarry(params.carry));
  const [enabled] = useTablePreference("table-3d");
  const [skin] = useState(() => enabled ? readOfflineSkin() : undefined);
  const pinball = skin === "pinball-orbit";
  const {
    game,
    words,
    wordCheck,
    results,
    deal,
    nextHandAt,
    armNextHand,
    sitOutNext,
    sittingOut,
    setSitOut,
    fold,
    primary,
    allIn,
    wager,
    setDraft,
    checkWord,
    powers,
    pickPower,
    usePower,
    endPowerUsed,
    endChipFlight,
    sessionOver,
    newGame,
    historyError,
    retryHistory,
  } = useOfflineGame({
    seed,
    dictionary,
    displayName: authSession?.user.name,
    turnDurationMs: turnDurationMs ?? pinnedTurnMs(params.turn),
    powerUps,
    startingStack,
    carryStacks,
    history: history.ownerId ? { ownerId: history.ownerId, capture: history.capture } : undefined,
  });
  const payout = game.phase === "payout";
  const { active: celebratingWin, complete: finishWinCelebration } =
    useSimpleWinCelebration(results, !pinball);
  // §44's held power, from the chip to the confirm: the rack waits for a tile while choosing.
  const power = usePowerTargeting({ held: powers?.held, onUse: usePower });
  const targetingPower = power.targeting.stage !== "idle";
    const flip = swapFlipOf(powers?.swap, power.discarded);
  const ownCardShowing = powers?.used.some((notice) => notice.mine) ?? false;
  // The HUD's "How to play": a tour of the felt's own controls, over the hand in progress.
  const help = useCoachTour("helper", HELPER_TOUR);

  // One quest claim per hand (STO-525), the moment its results land, and the XP overlay a lost
  // showdown opens on it (STO-573). A new session deals hand 1 again, so it counts as its own.
  const [session, setSession] = useState(0);
  const xp = useXpResultOverlay(results, session, {
    wildTable: powerUps === "choose3",
    heroUsedPower: powers?.held?.used === true,
  });
  const showingResults = payout && results !== null && !celebratingWin && !xp.holding;
  const restart = useCallback(() => {
    setSession((current) => current + 1);
    newGame();
  }, [newGame]);

  // Leaving the table is the app's own exit, not the results' invention: back the way the
  // felt's own back control goes, and home when there is nothing behind this screen.
  const leaveTable = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }, []);
  const submitWord = useCallback(() => {
    if (game.wordSubmission !== null && game.wordSubmission !== undefined) {
      posthog?.capture("word_submitted", {
        game_mode: "offline",
        power_ups_enabled: powerUps === "choose3",
      });
    }
    primary();
  }, [game.wordSubmission, powerUps, primary]);

  return (
    // §19's window is the felt's rack made playable: the hand the seat is dealt is the hand it
    // sorts, so the felt draws the builder's strip in the rack's own place and the band under
    // it keeps the draft. One hand, one row.
    <WordBuilder
      community={game.community}
      wordCheck={wordCheck}
      onCheckWord={checkWord}
      confirmable={words?.confirmable ?? false}
      confirmed={words?.confirmed ?? false}
      onDraft={setDraft}
      open={words?.open ?? false}
      plays={words?.plays ?? []}
      privateTiles={game.privateTiles}
      reason={words?.reason ?? null}
      score={words?.score ?? null}
      word={words?.word ?? ""}
      onPickTile={power.ownPick}
      // The new letter turns over once the felt's "power used" card for the hero's own use has
      // cleared (§44, Visibility): the table sees the use first, and only the hero the result.
      swapFlip={flip === null ? null : { ...flip, revealed: !ownCardShowing }}
    >
      <CoachProvider style={styles.table} tour={showingResults ? null : help.tour}>
        <GameScreen
          // Free play (ADR 0002): the offline table's chips are local, so no Wallet is read.
          balance={FREE_PLAY}
          game={game}
          tableScene={{
            skin,
            sittingOut: sittingOut || sitOutNext,
            won: celebratingWin,
            renderResults: showingResults ? (activeSkin) => (
              <ResultsScreen
                // A session's last hand deals a fresh stack and seed (ADR 0002).
                onDeal={sessionOver ? restart : deal}
                onExit={leaveTable}
                nextHand={sessionOver ? undefined : { at: nextHandAt, sitOutNext, onSitOut: setSitOut }}
                onShown={armNextHand}
                report={xp.report}
                review={reviewOf(powers?.review, game)}
                skin={activeSkin}
                snapshot={results}
              />
            ) : undefined,
          }}
          communityPickAim={power.tableAim}
          onPickCommunityTile={power.tablePick}
          targetingPower={targetingPower}
          heroSideAccessory={
            powers === null ? null : (
              <PowerHeldChip
                active={targetingPower}
                held={powers.held}
                onPress={power.toggle}
              />
            )
          }
          winOverlay={
            xp.hero !== null ? (
              <XpResultOverlay hero={xp.hero} key={results?.hand} onComplete={xp.complete} report={xp.report} />
            ) : celebratingWin && results !== null ? (
              <SimpleWinResultOverlay
                key={results.hand}
                onComplete={finishWinCelebration}
                pinball={pinball}
                snapshot={results}
              />
            ) : null
          }
          onAllIn={allIn}
          // The wager slider names its own action, and `wager` dispatches the one it names: BET
          // opens the round, RAISE answers it (§22).
          onBet={wager}
          onCheckOrCall={submitWord}
          onChipFlightEnd={endChipFlight}
          onFold={fold}
          onHelp={help.open}
          onRaise={wager}
          hidePot={powers?.draw != null}
          modal={
            powers === null ? null : (
              <PowerDrawReveal draw={powers.draw} held={powers.held?.id ?? null} onPick={pickPower} />
            )
          }
          overFelt={
            // §44's Power Draw, at a Wild table: the offers land over the felt, above the rack
            // the seat picks with in view. A Classic table has no powers and draws nothing here.
            powers === null ? null : (
              <>
                <PowerUsePrompt
                  onCancel={power.cancel}
                  onConfirm={power.confirm}
                  power={powers.held?.id ?? null}
                  targeting={power.targeting}
                />
                <PowerUsedCard notices={powers.used} onDone={endPowerUsed} />
              </>
            )
          }
          rack={
            // The draft reads above the rack it is built from: one line of text over the
            // strip, drawn by the builder and placed by the felt's own rack slot.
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
      {showingResults ? null : (
        <SitOutBanner onSitOut={setSitOut} sitOutNext={sitOutNext} sittingOut={sittingOut} />
      )}
      {historyError ? (
        <Modal supportedOrientations={MODAL_ORIENTATIONS} transparent visible>
          <ScrollView contentContainerStyle={styles.overlayBackdrop}>
            <View style={styles.overlay}>
              <Text style={styles.overlaySeat}>{historyError}</Text>
              <GameButton label="RETRY SAVE" onPress={retryHistory} testID="retry-history-save" />
            </View>
          </ScrollView>
        </Modal>
      ) : null}
    </WordBuilder>
  );
}

const styles = StyleSheet.create({
  // The felt's gradient lands on `felt800`, so the felt's own backdrop paints that same
  // colour and the two surfaces read as one table.
  screen: { backgroundColor: palette.felt800, flex: 1 },
  loading: { alignItems: "center", flex: 1, justifyContent: "center" },
  loadingText: { ...type.bodyDim },
  table: { flex: 1, overflow: "hidden" },
  // The session's end-state is the felt's own sheet, not an OS alert: the final stacks are
  // the table's last word, and they stay on the table.
  overlayBackdrop: {
    alignItems: "center",
    backgroundColor: "rgba(2,12,9,0.78)",
    flexGrow: 1,
    justifyContent: "center",
    padding: spacing.lg,
  },
  overlay: {
    alignItems: "stretch",
    backgroundColor: palette.felt800,
    borderColor: colors.goldDeep,
    borderRadius: radius.card,
    borderWidth: border.hairline,
    gap: spacing.sm,
    maxWidth: 320,
    padding: spacing.md,
    width: "100%",
  },
  overlaySeat: {
    color: colors.textBright,
    fontFamily: fonts.mono,
    fontSize: 12,
    textAlign: "center",
  },
});
