/**
 * online-felt.tsx — the live online hand on the shipped felt.
 *
 * The online counterpart of `offline-game-screen`'s felt: the same `GameScreen`, the same word
 * builder, the same action row, driven by `use-online-game` instead of the local engine. The
 * felt never learns it is online — it renders the `GameScreenState` and `WordDraft` the adapter
 * maps off the room, and the check doubles as §19's confirm exactly as it does offline.
 *
 * Before the first deal the felt is already the table: the seats that have sat down, around an
 * empty board, with the action row holding the one thing a seat can do yet — say it is ready.
 * The room deals once every seat has (two at least), and the row turns into the betting controls.
 *
 * Authority is the server's: every control here dispatches to the room and waits for the
 * broadcast to reflect it. At payout the felt presents the same results surface the offline
 * table does, off the room's own reveal (STO-430). Play is continuous (STO-1110): the results
 * show, a countdown runs, and the room deals the next hand with every seat still seated — the
 * primary only deals sooner, once every seat has put its results away. What a seat can say
 * between hands is "Sit out next hand"; a seat sitting out sees it on the felt. So does a seat out of
 * chips — never an all-in one — which is offered coins if its Wallet cannot cover another buy-in.
 * Leaving goes through the session so the seat is released,
 * then back to the lobby.
 *
 * At a Wild table (§44) the felt carries the same power surfaces as the offline table — the Power
 * Draw over the felt, the held chip beside the hero, the confirm, the "power used" card and the
 * rack's flip — fed by the adapter's `PowerView`, so none of them learns which table it is at.
 */

import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { GAME_MESSAGES, isHostedCpu } from "@wordpoker/contracts";
import type { Dictionary } from "@wordpoker/game-rules";

import {
  PowerDrawReveal,
  PowerHeldChip,
  PowerUsePrompt,
  PowerUsedCard,
  swapFlipOf,
  usePowerTargeting,
} from "@/components/powers";
import { authClient } from "@/auth/client/auth-client";
import { HELPER_TOUR } from "@/components/onboarding/tours";
import { GameScreen } from "@/components/screens/game/game-screen";
import { reviewOf } from "@/components/screens/results/river-review";
import { ResultsScreen } from "@/components/screens/results/results-screen";
import { SimpleWinResultOverlay } from "@/components/screens/results/simple-win-result-overlay";
import { useSimpleWinCelebration } from "@/components/screens/results/use-simple-win-celebration";
import { useXpResultOverlay } from "@/components/screens/results/use-xp-result-overlay";
import { XpResultOverlay } from "@/components/screens/results/xp-result-overlay";
import { CoachProvider, useCoachTour } from "@/components/ui/coach";
import { GameButton } from "@/components/ui/game-button";
import {
  OutOfChips,
  SitOutBanner,
  SitOutToggle,
  countdownLabel,
  useNextHandCountdown,
} from "@/components/screens/game/continuous-play";
import {
  WordBuilder,
  WordCheckButton,
  WordHand,
  WordShuffleButton,
} from "@/components/word-builder";
import {
  colors,
  fonts,
  fontSize,
  palette,
  radius,
  spacing,
} from "@/constants/theme";
import { useOnlineGame, type GameRoomLike } from "@/features/online/use-online-game";
import {
  useRoomConnection,
  type RoomConnectionLike,
} from "@/features/online/use-room-connection";
import { useBalanceView } from "@/lib/wallet/use-balance-view";
import { useQuests } from "@/lib/quests/quests-provider";
import { posthog } from "@/lib/analytics/posthog";

import { InviteSheet } from "./invite-sheet";
import { SaveProgressSheet } from "./save-progress-sheet";
import { SeatFriendSheet } from "./seat-friend-sheet";
import type { GamePlayer } from "@/components/screens/game/game-types";

export function OnlineFelt({
  room,
  roomId,
  dictionary,
  onLeave,
}: {
  room: GameRoomLike & RoomConnectionLike;
  /** The table's id, for the waiting room's invite (STO-581). */
  roomId?: string;
  dictionary: Dictionary;
  /** Release the seat and leave the table — the felt's own way out (§3). */
  onLeave: () => void;
}) {
  const { data: session } = authClient.useSession();
  const { applyVipAward } = useQuests();
  const {
    game,
    reconnects,
    results,
    replay,
    words,
    wordCheck,
    waiting,
    setReady,
    nextHandAt,
    sitOutNext,
    sittingOut,
    outOfChips,
    buyIn,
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
  } = useOnlineGame({ room, dictionary, displayName: session?.user.name, onVipAward: applyVipAward });
  // The header's chip is the signed-in player's Wallet (STO-562) — the one economy a real
  // online table touches. The read follows the hand: dealt, and again when it reaches payout
  // and the pot posts. STO-444's payouts replace the re-read with the real grant event.
  // Coming back to the table reads it again: the Coin Store may have filled it.
  const [returns, setReturns] = useState(0);
  const left = useRef(false);
  useFocusEffect(useCallback(() => {
    if (left.current) setReturns((count) => count + 1);
    return () => {
      left.current = true;
    };
  }, []));
  const balance = useBalanceView(
    game === null ? null : `${game.handId}:${game.phase === "payout" ? "paid" : "live"}:${returns}`,
  );
  // Only a balance actually read can be short: a loading or failed read never says "get coins".
  const needsCoins = outOfChips && balance.state === "ready" && buyIn !== null && balance.amount < buyIn;
  // The signed-out chip is the one balance control, and its tap is the way in.
  const goToSignIn = useCallback(() => router.push("/sign-in"), []);
  // §44's held power, from the chip to the confirm: the rack waits for a tile while choosing.
  const power = usePowerTargeting({ held: powers?.held, onUse: usePower });
    const flip = swapFlipOf(powers?.swap, power.discarded);
  const ownCardShowing = powers?.used.some((notice) => notice.mine) ?? false;
  const { active: celebratingWin, complete: finishWinCelebration } =
    useSimpleWinCelebration(results);
  // The HUD's "How to play". The hand runs on under it: its shade takes no touches, so the seat can
  // act, or close it, the moment its turn comes.
  const help = useCoachTour("helper", HELPER_TOUR);
  const connection = useRoomConnection(room);
  const [inviting, setInviting] = useState(false);
  // A guest is asked once, at the first results screen, whether to keep what they played.
  const [saveDismissed, setSaveDismissed] = useState(false);
  const [friendSeat, setFriendSeat] = useState<GamePlayer | null>(null);

  // One quest claim per hand (STO-525), and the XP overlay a lost showdown opens on it (STO-573):
  // `powers` is non-null only at a Wild table (`use-online-game.ts`), so it doubles as the
  // wild-table flag without a room message of its own. A mounted felt is one session.
  const xp = useXpResultOverlay(results, 0, {
    wildTable: powers !== null,
    heroUsedPower: powers?.held?.used === true,
  });

  const reconnecting = connection === "reconnecting";
  const showingResults = waiting === null && results !== null && !celebratingWin && !xp.holding;
  // Between hands (the hero has put the results away), the felt waits on the room's own deal.
  const countdown = countdownLabel(useNextHandCountdown(nextHandAt));
  const betweenHands = nextHandAt !== null;
  const submitWord = useCallback(() => {
    if (game?.wordSubmission !== null && game?.wordSubmission !== undefined) {
      posthog?.capture("word_submitted", {
        game_mode: "online",
        power_ups_enabled: powers !== null,
      });
    }
    primary();
  }, [game?.wordSubmission, powers, primary]);

  // The table has no hand to draw yet — a seat sat down but the deal is still waiting on the room.
  const body =
    game === null ? (
      <View style={styles.table} testID="online-felt-waiting" />
    ) : waiting !== null ? (
      <View style={styles.table} testID="online-felt-waiting">
        <GameScreen
          balance={balance}
          game={game}
          onPickCommunityTile={power.tablePick}
          onBack={onLeave}
          onBalancePress={goToSignIn}
          onHelp={help.open}
          onSeatPress={session?.user.isAnonymous ? undefined : (player) => {
            if (!player.isHero && !isHostedCpu(player.id)) setFriendSeat(player);
          }}
          waiting={betweenHands ? {
            stamp: countdown ?? "NEXT HAND SOON",
            controls: outOfChips ? <OutOfChips needsCoins={needsCoins} />
              : <SitOutToggle onChange={setSitOut} sitOutNext={sitOutNext} />,
          } : {
            stamp: "WAITING FOR PLAYERS",
            controls: outOfChips ? <OutOfChips needsCoins={needsCoins} /> : waiting.hosted ? (
              <HostedWaiting closesAt={waiting.hosted.closesAt} sitOutNext={sitOutNext} onSitOut={setSitOut} />
            ) : (
              <ReadyControls
                {...waiting}
                onInvite={roomId === undefined ? undefined : () => setInviting(true)}
                onReady={setReady}
              />
            ),
          }}
        />
      </View>
    ) : (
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
        <View style={styles.table}>
          <GameScreen
            tableScene={{
              sittingOut: sittingOut || sitOutNext,
              reconnecting,
              reconnects,
              won: celebratingWin,
              renderResults: showingResults ? (skin) => (
                <ResultsScreen
                  onDeal={() => room.send(GAME_MESSAGES.resultsSeen)}
                  onExit={onLeave}
                  nextHand={{ at: nextHandAt, sitOutNext, onSitOut: setSitOut }}
                  replay={replay ?? undefined}
                  report={xp.report}
                  review={reviewOf(powers?.review, game)}
                  skin={skin}
                  snapshot={results}
                />
              ) : undefined,
            }}
            winOverlay={
              xp.hero !== null ? (
                <XpResultOverlay hero={xp.hero} key={results?.hand} onComplete={xp.complete} report={xp.report} />
              ) : celebratingWin && results !== null ? (
                <SimpleWinResultOverlay
                  key={results.hand}
                  onComplete={finishWinCelebration}
                  snapshot={results}
                />
              ) : null
            }
            hidePot={powers?.draw != null}
            modal={
              powers === null ? null : (
                <PowerDrawReveal draw={powers.draw} held={powers.held?.id ?? null} onPick={pickPower} />
              )
            }
            overFelt={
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
            game={game}
            balance={balance}
            heroSideAccessory={
              powers === null ? null : (
                <PowerHeldChip
                  active={power.targeting.stage !== "idle"}
                  held={powers.held}
                  onPress={power.toggle}
                />
              )
            }
            onAllIn={allIn}
            onBack={onLeave}
            onBalancePress={goToSignIn}
            onBet={wager}
            onCheckOrCall={submitWord}
            onFold={fold}
            onHelp={help.open}
            onRaise={wager}
            rack={
              // A seat out of chips holds no tiles to play: its rack's place says why.
              outOfChips ? <OutOfChips needsCoins={needsCoins} /> : (
                <WordHand
                  actions={
                    <>
                      <WordShuffleButton />
                      <WordCheckButton />
                    </>
                  }
                />
              )
            }
          />
        </View>
      </WordBuilder>
    );

  return (
    <View style={styles.root}>
      <CoachProvider tour={help.tour}>{body}</CoachProvider>
      <SaveProgressSheet
        onClose={() => setSaveDismissed(true)}
        visible={!saveDismissed && showingResults && !!session?.user.isAnonymous}
      />
      {reconnecting || showingResults || waiting !== null || outOfChips ? null : (
        <SitOutBanner onSitOut={setSitOut} sitOutNext={sitOutNext} sittingOut={sittingOut} />
      )}
      {reconnecting ? <ReconnectingBanner /> : null}
      {friendSeat && waiting !== null ? (
        <SeatFriendSheet key={friendSeat.id} player={friendSeat} room={room} onClose={() => setFriendSeat(null)} />
      ) : null}
      {roomId === undefined ? null : (
        <InviteSheet onClose={() => setInviting(false)} roomId={roomId} visible={inviting} />
      )}
    </View>
  );
}

/** Hosted seats are already ready. Ordinary room links cannot offer private or prepaid seats. */
function HostedWaiting({ closesAt, sitOutNext, onSitOut }: {
  closesAt: number | null; sitOutNext: boolean; onSitOut: (value: boolean) => void;
}) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (closesAt === null) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [closesAt]);
  const remaining = closesAt === null ? null : Math.max(0, Math.ceil((closesAt - now) / 1000));
  return (
    <View style={styles.ready}>
      <Text style={styles.readyStatus} testID="hosted-waiting">
        {remaining === null ? "Play starts automatically when everyone is ready."
          : `Waiting for an opponent. Table closes in ${remaining}s.`}
      </Text>
      {sitOutNext && <SitOutToggle onChange={onSitOut} sitOutNext />}
    </View>
  );
}

/**
 * The waiting room's action row: how many seats are ready, and the hero's own toggle. A seat that
 * said ready can take it back until the deal — the button reads as the thing a tap will do. The
 * invite lives here too: the server seats nobody mid-hand, so the waiting room is when it works.
 */
function ReadyControls({
  ready,
  seated,
  heroReady,
  onReady,
  onInvite,
}: {
  ready: number;
  seated: number;
  heroReady: boolean;
  onReady: (ready: boolean) => void;
  onInvite?: () => void;
}) {
  const status =
    seated < 2
      ? "Waiting for another player to sit down"
      : `${ready} of ${seated} ready — the hand deals when everyone is`;
  return (
    <View style={styles.ready}>
      <Text style={styles.readyStatus} testID="online-ready-status">
        {status}
      </Text>
      <View style={styles.readyRow}>
        <GameButton
          label={heroReady ? "NOT READY" : "I'M READY"}
          onPress={() => onReady(!heroReady)}
          style={styles.readyButton}
          testID="action-ready"
          variant={heroReady ? "dark" : "gold"}
        />
        {onInvite === undefined ? null : (
          <GameButton
            label="INVITE A FRIEND"
            onPress={onInvite}
            style={styles.readyButton}
            testID="action-invite"
            variant="dark"
          />
        )}
      </View>
    </View>
  );
}

/**
 * The line went quiet: the SDK is retrying against the server's hold (§29, STO-397), and the seat,
 * the rack and the draft come back with it. Non-blocking — it sits over the felt and swallows no
 * taps, so the moment the socket returns the hand is right where it was left.
 */
function ReconnectingBanner() {
  return (
    <View
      pointerEvents="none"
      style={styles.banner}
      testID="online-reconnecting"
    >
      <Text style={styles.bannerText}>Reconnecting…</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  table: { backgroundColor: palette.felt800, flex: 1, overflow: "hidden" },
  banner: {
    alignItems: "center",
    alignSelf: "center",
    backgroundColor: colors.surfaceStrong,
    borderColor: colors.goldDeep,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    position: "absolute",
    top: spacing.xxxl,
  },
  ready: { gap: spacing.xs, paddingTop: spacing.xs },
  readyStatus: {
    color: colors.textDim,
    fontFamily: fonts.mono,
    fontSize: fontSize.caption,
    letterSpacing: 1,
    textAlign: "center",
  },
  readyRow: { flexDirection: "row", gap: spacing.xs },
  readyButton: { flex: 1 },
  bannerText: {
    color: colors.goldHi,
    fontFamily: fonts.monoBold,
    fontSize: fontSize.small,
    letterSpacing: 1.4,
  },
});
