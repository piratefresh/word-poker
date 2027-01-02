/**
 * quests-screen.tsx — Quests (STO-525, STO-1373): the login streak and the whole catalog on the
 * club's TVs, each quest a screen of its own (design "Quests TV wall" A).
 *
 * A large browser window shows the 3D wall, with the live screens laid over it (`quests-wall.ts`);
 * everywhere else the TVs hang in a tall cabinet that scrolls (`quests-layout.ts`). In-progress quests
 * come first, then untouched ones, then the paid ones with their screens dimmed. `useQuests()` already
 * holds the state — this screen only draws it, and pulls a fresh read on mount so a day's streak
 * credit from an earlier launch is not stuck showing yesterday's. The artwork is a still whose
 * sign flickers (`use-neon-dip.ts`), and a quest the last hand completed switches its TV off once.
 * Every word and control is native.
 */

import { isAccountEligible } from "@wordpoker/contracts";
import { QUEST_CATALOG } from "@wordpoker/game-rules";
import { router } from "expo-router";
import { useEffect, useState, type ReactElement } from "react";
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";

import { authClient } from "@/auth/client/auth-client";
import { fonts, ledger, opacity } from "@/constants/theme";
import { useQuests } from "@/lib/quests/quests-provider";
import { formatCoins } from "@/lib/ui/format";
import { webTestID } from "@/lib/ui/web-id";

import { QuestCabinet } from "./components/quest-cabinet";
import { QuestCoin } from "./components/quest-coin";
import { QuestWall } from "./components/quest-wall";
import { QuestsBackdrop } from "./components/quests-backdrop";
import { StreakBar } from "./components/streak-bar";
import { LoadingMessage, TableMessage, UnverifiedMessage } from "./components/table-message";
import { dealQuests } from "./quest-tvs";
import { BACK_SIZE, HEADER_TEXT_SCALE, HUD_EDGE, questsLayout } from "./quests-layout";
import { questsWall, WALL_TVS } from "./quests-wall";

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace("/");
}

export function QuestsScreen(): ReactElement {
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const { data: session } = authClient.useSession();
  const { coins, state, readFailed, refresh, lastCompletions } = useQuests();
  const [walletWidth, setWalletWidth] = useState(0);

  // A guest's session has no account behind it to save quests to.
  const user = session?.user.isAnonymous ? undefined : session?.user;
  const eligible = isAccountEligible(user);
  // One pull on the way in: the provider's own read ran at launch, and a day may have turned
  // since then.
  useEffect(() => {
    if (eligible) refresh("mount");
  }, [eligible, refresh]);

  const layout = questsLayout({ window, insets, walletWidth: eligible ? walletWidth : 0 });
  const { sign, deck } = layout;
  // The wall has a fixed number of screens; a catalog of any other size takes the cabinet.
  const wall = Platform.OS === "web" && QUEST_CATALOG.length === WALL_TVS ? questsWall(window) : undefined;
  const current = eligible && state ? state.streak.current : null;

  function screens(): ReactElement {
    // Use the largest straight-on glass for a message instead of covering the frame joins.
    const tv = wall?.tvs[1];
    if (!user) {
      return (
        <TableMessage
          action={{ label: "Sign in", onPress: () => router.push("/sign-in") }}
          body="Save your quests and streak."
          testID="quests-signed-out"
          title="Sign in to earn coins"
          tv={tv}
        />
      );
    }
    if (!eligible) return <UnverifiedMessage email={user.email} tv={tv} />;
    if (!state) return <LoadingMessage failed={readFailed} onRetry={refresh} tv={tv} />;
    const quests = dealQuests(QUEST_CATALOG, state.quests);
    return wall ? <QuestWall justPaid={lastCompletions} quests={quests} wall={wall} /> : <QuestCabinet justPaid={lastCompletions} layout={layout.tvs} quests={quests} />;
  }

  return (
    <View style={styles.screen}>
      <QuestsBackdrop height={window.height} layout={layout} wall={wall} width={window.width} />

      <View style={[styles.hud, { top: wall ? 8 : layout.hudTop, left: insets.left + HUD_EDGE, right: insets.right + HUD_EDGE }]}>
        <Pressable
          accessibilityLabel="Back"
          accessibilityRole="button"
          id={webTestID("quests-back")}
          onPress={goBack}
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}
          testID="quests-back"
        >
          <Svg aria-hidden fill="none" height={24} viewBox="0 0 24 24" width={24}>
            <Path d="m15 5-7 7 7 7" stroke="#fff0d1" strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} />
          </Svg>
        </Pressable>
        {eligible ? (
          <View
            accessibilityLabel={coins === null ? "Coins loading" : `${formatCoins(coins)} coins`}
            accessible
            id={webTestID("quest-wallet")}
            onLayout={({ nativeEvent }) => setWalletWidth(Math.ceil(nativeEvent.layout.width))}
            role="group"
            style={styles.wallet}
            testID="quest-wallet"
          >
            <QuestCoin size={18} />
            <Text adjustsFontSizeToFit aria-hidden maxFontSizeMultiplier={HEADER_TEXT_SCALE} numberOfLines={1} style={styles.coins}>
              {coins === null ? "—" : formatCoins(coins)}
            </Text>
          </View>
        ) : null}
      </View>

      {/* The sign is painted, so this names the screen for screen readers. */}
      <View accessibilityLabel="Quests" accessibilityRole="header" accessible style={[styles.sign, sign]} testID="quests-heading" />
      {wall ? (
        <StreakBar box={wall.streak} current={current} inline text={22 * wall.scale} />
      ) : (
        <StreakBar box={layout.streak} current={current} text={layout.streakText} />
      )}

      <View style={wall ? styles.over : [styles.deck, deck]}>
        {eligible && state && readFailed ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => refresh()}
            style={({ pressed }) => [styles.retry, wall && styles.wallRetry, pressed && styles.pressed]}
          >
            <Text accessibilityLiveRegion="polite" style={styles.retryText}>Refresh failed. Try again</Text>
          </Pressable>
        ) : null}
        {screens()}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, overflow: "hidden", backgroundColor: "#170d2b" },
  hud: {
    position: "absolute",
    zIndex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    pointerEvents: "box-none",
  },
  back: {
    width: BACK_SIZE,
    height: BACK_SIZE,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: BACK_SIZE / 2,
    borderWidth: 2,
    outlineColor: "#fff0d1",
    outlineOffset: 3,
    borderColor: ledger.goldEdge,
    backgroundColor: "#1a1030",
  },
  pressed: { opacity: opacity.pressed },
  wallet: {
    flexShrink: 1,
    minHeight: 36,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingLeft: 6,
    paddingRight: 9,
    borderRadius: 99,
    borderWidth: 1.5,
    borderColor: ledger.goldEdge,
    backgroundColor: "#1a1030",
  },
  coins: { flexShrink: 1, fontFamily: fonts.arcade, fontSize: 16, color: "#ffd25c", fontVariant: ["tabular-nums"] },
  sign: { position: "absolute", pointerEvents: "none" },
  over: { ...StyleSheet.absoluteFill, pointerEvents: "box-none" },
  deck: { position: "absolute", overflow: "hidden" },
  retry: { minHeight: 44, justifyContent: "center", alignItems: "center", outlineColor: "#fff0d1", outlineOffset: -3 },
  wallRetry: { position: "absolute", left: HUD_EDGE + BACK_SIZE + 12, top: 8 },
  retryText: { fontFamily: fonts.rubikSemiBold, fontSize: 16, color: "#ffd25c", textDecorationLine: "underline", textAlign: "center" },
});
