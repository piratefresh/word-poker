/**
 * home-screen.tsx — the street menu (STO-595, STO-597, STO-1348): a night street with a lit club
 * door, the game's name on the rooftop sign, and the mode boards on rails to the left of the door.
 *
 * Online play rises into the sky. A beam opens the Solo menu.
 * Tutorial walks through the street door while the live street is up, and opens at once when it isn't.
 */

import { isAccountEligible } from "@wordpoker/contracts";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useNetworkState } from "expo-network";
import { router, useFocusEffect, useLocalSearchParams, usePathname, type Href } from "expo-router";
import { useCallback, useRef, useState } from "react";
import {
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from "react-native";
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { authClient } from "@/auth/client/auth-client";
import { useReduceMotion } from "@/components/hud/use-reduce-motion";
import { useFlagEnabled } from "@/lib/analytics/posthog";
import { MenuRails, MenuSlab } from "@/components/screens/home/components/menu-slab";
import type { ModeVariant } from "@/components/screens/home/components/mode-variants";
import { OfflineTray } from "@/components/screens/home/components/offline-tray";
import { useTrayDismiss } from "@/components/screens/home/components/use-tray-dismiss";
import { useHomeFrame } from "@/components/screens/home/home-frame";
import { HomeHeader } from "@/components/screens/home/home-header";
import { artPoint, ENTER_MS, noticeSlot, SAUCERS, SKY } from "@/components/screens/home/street-art";
import { homeBoards, type BoardKey } from "@/components/screens/home/street-boards";
import { StreetScene } from "@/components/screens/home/street-scene";
import { LEDGER_CLOSE_MS } from "@/components/screens/history/ledger/ledger-stage";
import { PageInteraction } from "@/components/screens/history/ledger/page-interaction";
import { NightLobbyButton } from "@/components/screens/lobby/night-lobby-button";
import { RewardNotice, VerifyNotice } from "./components/home-notice";
import { SoloBeam } from "./components/solo-beam";
import { zoomStyle } from "@/components/screens/game/screen-scale";
import { ParlorNav } from "@/components/screens/lobby/parlor-nav";
import { ParlorBackground } from "@/components/screens/lobby/parlor-background";
import { colors, nightLobby, spacing } from "@/constants/theme";
import { forceReset } from "@/motion";
import { readItem, TUTORIAL_DONE } from "@/lib/storage/claim-store";
import { formatCoins } from "@/lib/ui/format";
import { useQuests } from "@/lib/quests/quests-provider";

/**
 * The interior's warm wood, which fills the screen on the way to a Solo mode.
 * ponytail: eyeballed from the door's light; STO-596 picks the real one from the table art.
 */
const INTERIOR = "#c98a4b";
const SKY_RISE_MS = 1_100;
/** A notice's widest, at a scale of one. */
const NOTICE_WIDTH = 420;
/** A one-line notice's height, and the header's avatar, at a scale of one. */
const NOTICE_HEIGHT = 44;
const AVATAR = 44;

type Variant = ModeVariant & { params?: { powers: "wild" } };

const OFFLINE_VARIANTS: readonly [Variant, ...Variant[]] = [
  {
    key: "normal",
    label: "Normal",
    description: "Standard rules",
    testID: "offline-normal",
  },
  {
    key: "wild",
    // The table's power-ups switch (STO-484): the offline adapter reads it off the route.
    params: { powers: "wild" },
    label: "Wild Power",
    description: "Pick a power each hand",
    testID: "offline-wild",
  },
];

interface Slab {
  label: string;
  /** The letter on the leading tile. */
  letter: string;
  /** Omitted for buttons that change the menu in place. */
  href?: Href;
  /** The server modes rise into the sky and grey out when the device is offline. */
  via?: "sky" | "door";
}

const SLABS: Record<BoardKey, Slab> = {
  online: { label: "Play Online", letter: "O", href: "/online", via: "sky" },
  // The lobby opens its create sheet; the dealt table carries the invite (STO-581).
  friend: {
    label: "Play a Friend",
    letter: "F",
    href: { pathname: "/online", params: { create: "1" } },
    via: "sky",
  },
  solo: { label: "Play Solo", letter: "S" },
  tutorial: { label: "Tutorial", letter: "T", href: "/tutorial", via: "door" },
};

export function HomeScreen() {
  const { data: session } = authClient.useSession();
  const slotSpeller = useFlagEnabled("slot-speller");
  const { coins, state, streakBanner, dismissStreakBanner, levelUp, dismissLevelUp } =
    useQuests();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const [box, setBox] = useState({ width: windowWidth, height: windowHeight });
  const { offline: requestedOffline } = useLocalSearchParams<{ offline?: string }>();
  const [soloOpen, setSoloOpen] = useState(false);
  const [offlineOpen, setOfflineOpen] = useState(false);
  const closeOffline = useCallback(() => setOfflineOpen(false), []);
  // First launch: Tutorial hangs on the wall until the guided hand has been played through. After
  // that its replay lives in the Solo menu.
  const [tutorialDone, setTutorialDone] = useState(
    () => readItem(TUTORIAL_DONE) !== null,
  );
  // Unknown until the first read, so the slabs start enabled.
  const offline = useNetworkState().isConnected === false;
  // `scale` grows the header, notices and Solo menu with a desktop window, as the table does. The
  // street is cropped to the window, not this screen's box: it runs on behind the rack.
  const { scale: uiScale, left, right, rackTop, street, headerBottom, avatarBottom, headerStyle, headerWidth, pillsWidth, onHeaderLayout } =
    useHomeFrame();

  /** 0 on Home, 1 at the end of the way in to Tutorial or a Solo mode. */
  const enter = useSharedValue(0);
  const solo = useSharedValue(0);
  const showSolo = useCallback((open: boolean) => {
    setSoloOpen(open);
    const target = open ? 1 : 0;
    solo.set(reduceMotion ? target : withTiming(target, {
      duration: open ? 1400 : 850,
      easing: Easing.linear,
    }));
  }, [reduceMotion, solo]);
  /** 0 on the street, 1 in the night sky lobby. */
  const skyRise = useSharedValue(0);
  const leaving = useRef(false);
  /** The push waiting for the way in or the sky rise to finish. */
  const pendingPush = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** The way out being played, until Home is back in front. */
  const [trip, setTrip] = useState<"sky" | "door" | "fade" | null>(null);
  const streetLive = useRef(false);
  const onStreetLive = useCallback((live: boolean) => {
    streetLive.current = live;
  }, []);

  /** Puts the street back, and drops the push if it hasn't gone yet. */
  const resetTrip = useCallback(() => {
    clearTimeout(pendingPush.current);
    pendingPush.current = undefined;
    leaving.current = false;
    forceReset(enter);
    forceReset(skyRise);
    setTrip(null);
  }, [enter, skyRise]);

  useFocusEffect(
    useCallback(() => {
      resetTrip();
      setTutorialDone(readItem(TUTORIAL_DONE) !== null);
      return () => {
        forceReset(solo);
        setSoloOpen(false);
        setOfflineOpen(false);
        // Left midway (another tab, a link): the slab's push is dropped, so Store doesn't
        // open Story a beat later, and the street is put back behind whatever is now on top.
        if (pendingPush.current !== undefined) resetTrip();
      };
    }, [resetTrip, solo]),
  );

  const closeSolo = useCallback(() => showSolo(false), [showSolo]);
  useTrayDismiss(closeSolo, soloOpen && !offlineOpen && !trip);
  // Back or Escape on the way out stays on Home.
  useTrayDismiss(resetTrip, trip !== null);

  // Reveal the tray after the book finishes closing over the street.
  useFocusEffect(useCallback(() => {
    if (requestedOffline !== "1") return;
    const timer = setTimeout(() => {
      setOfflineOpen(true);
      router.setParams({ offline: undefined });
    }, reduceMotion ? 0 : LEDGER_CLOSE_MS);
    return () => clearTimeout(timer);
  }, [requestedOffline, reduceMotion]));

  const go = (href: Href, via: NonNullable<typeof trip> = "fade") => {
    if (leaving.current) return;
    leaving.current = true;
    setOfflineOpen(false);
    // Decided here, once: a street that loads or fails later changes nothing about this trip.
    if (reduceMotion || (via === "door" && !streetLive.current)) {
      router.push(href);
      return;
    }
    setTrip(via);
    const pushAfter = (ms: number) => {
      pendingPush.current = setTimeout(() => {
        pendingPush.current = undefined;
        router.push(href);
      }, ms);
    };
    if (via === "sky") {
      skyRise.set(withTiming(1, { duration: SKY_RISE_MS, easing: Easing.inOut(Easing.cubic) }));
      pushAfter(SKY_RISE_MS);
      return;
    }
    enter.set(
      withTiming(1, { duration: ENTER_MS, easing: via === "door" ? Easing.linear : Easing.in(Easing.cubic) }),
    );
    pushAfter(ENTER_MS);
  };

  const stack = homeBoards(street, rackTop, tutorialDone);
  const slot = noticeSlot(street, {
    avatar: { right: left + AVATAR * uiScale, bottom: avatarBottom },
    boardsTop: stack.top,
    minHeight: NOTICE_HEIGHT * uiScale,
    left,
    right,
    width: NOTICE_WIDTH * uiScale,
  });
  // One at a time: the gap has no room for more. Verifying waits for the ones a tap clears.
  const notice = streakBanner ? (
    <RewardNotice
      key="streak"
      onPress={dismissStreakBanner}
      testID="quest-streak-banner"
      text={`DAY ${streakBanner.day} STREAK · +${formatCoins(streakBanner.reward)} COINS`}
    />
  ) : levelUp ? (
    <RewardNotice
      key="level"
      onPress={dismissLevelUp}
      testID="level-up-banner"
      text={`LEVEL ${levelUp.level} REACHED · +${formatCoins(levelUp.reward)} COINS`}
    />
  ) : session?.user && !isAccountEligible(session.user) && !session.user.isAnonymous ? (
    // A guest's placeholder address can't be verified; they make an account to claim one. A Game
    // Center account is already eligible and its placeholder is never shown.
    <VerifyNotice email={session.user.email} testID="home-verify" />
  ) : null;
  const soloMenu = useAnimatedStyle(() => ({
    display: !soloOpen && solo.get() === 0 ? "none" : "flex",
    opacity: interpolate(solo.get(), [0.46, 0.7], [0, 1], "clamp") *
      interpolate(enter.get(), [0, 0.5], [1, 0], "clamp"),
    transform: [{ scale: 1 + (1 - solo.get()) ** 2 * 0.35 + enter.get() * 0.2 }],
  }));
  const skyStreet = useAnimatedStyle(() => ({
    opacity: interpolate(solo.get(), [0.33, 0.56], [1, 0], "clamp"),
    transform: [
      { translateY: interpolate(skyRise.get(), [0, 1], [0, box.height * 0.78]) + windowHeight * interpolate(solo.get(), [0.14, 0.29, 0.58], [0, 0.055, 0.92], "clamp") },
      { scale: interpolate(skyRise.get(), [0, 1], [1, 1.38]) },
    ],
  }));
  const skyReveal = useAnimatedStyle(() => ({
    opacity: interpolate(skyRise.get(), [0, 0.25, 1], [0, 0.2, 1], "clamp"),
    transform: [{ scale: interpolate(skyRise.get(), [0, 1], [1.04, 1]) }],
  }));
  const uiFade = useAnimatedStyle(() => ({
    opacity:
      interpolate(solo.get(), [0, 0.3], [1, 0], "clamp") *
      interpolate(enter.get(), [0, 0.3], [1, 0], "clamp") *
      interpolate(skyRise.get(), [0, 0.5, 1], [1, 0.25, 0], "clamp"),
    transform: [{ translateY: interpolate(skyRise.get(), [0, 1], [0, 28]) }],
  }));
  const throughDoor = trip === "door";
  // Through the door, the table shows before it fades into the colour Tutorial opens on.
  const threshold = useAnimatedStyle(() => ({
    opacity: interpolate(enter.get(), throughDoor ? [0.67, 0.97] : [0.5, 1], [0, 1], "clamp"),
  }));

  const soloBox = { width: windowWidth, height: rackTop };
  const saucer = soloBox.width > soloBox.height ? SAUCERS.landscape : SAUCERS.portrait;
  /** Where the landing pad's near rim starts, in the Solo menu: the button column ends there. */
  const padTop = artPoint(saucer, soloBox, { x: 0, y: saucer.padTop }).y;
  const onLayout = ({ nativeEvent }: LayoutChangeEvent) =>
    setBox({
      width: nativeEvent.layout.width,
      height: nativeEvent.layout.height,
    });

  const storeOpen = usePathname() === "/store";

  return (
    <View onLayout={onLayout} style={styles.root}>
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          { bottom: undefined, height: windowHeight },
          skyStreet,
        ]}
      >
        <StreetScene
          covered={soloOpen}
          storeOpen={storeOpen}
          entering={throughDoor}
          onLive={onStreetLive}
          street={street}
          width={windowWidth}
          height={windowHeight}
        />
      </Animated.View>

      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, skyReveal]}>
        <ParlorBackground />
      </Animated.View>

      <PageInteraction active={!soloOpen && !offlineOpen && !trip}>
        {/* First, so focus reaches it before the boards; its zIndex keeps it over them. */}
        <Animated.View
          pointerEvents={soloOpen || trip ? "none" : "box-none"}
          aria-hidden={soloOpen}
          importantForAccessibility={soloOpen ? "no-hide-descendants" : "auto"}
          onLayout={onHeaderLayout}
          style={[styles.header, headerStyle, uiFade]}
        >
          {/* The store draws its own copy in the same place. */}
          <View pointerEvents="box-none" style={storeOpen && styles.underStore}>
            <HomeHeader width={headerWidth} pillsWidth={pillsWidth} />
          </View>
        </Animated.View>

        <Animated.View
          pointerEvents={soloOpen || offlineOpen || trip ? "none" : "auto"}
          aria-hidden={soloOpen || offlineOpen}
          importantForAccessibility={soloOpen || offlineOpen ? "no-hide-descendants" : "auto"}
          style={[styles.fill, uiFade]}
        >
          <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            <View style={{ height: stack.top }}>
              {/* The sign is painted on the street, so this names it for screen readers. */}
              <View
                accessible
                accessibilityLabel="Word Poker"
                accessibilityRole="header"
                pointerEvents="none"
                style={[styles.sign, street.sign]}
                testID="street-logo"
              />
              {storeOpen ? null : (
                <View pointerEvents="box-none" style={[styles.notice, { top: slot.top, left: slot.left, width: slot.width, height: slot.height }]}>
                  <View style={zoomStyle(uiScale)}>{notice}</View>
                </View>
              )}
            </View>

            {/* Clear the menu before the cut to the bouncer, keeping the street in place. */}
            <Animated.View style={[
              { height: stack.height },
              storeOpen && styles.underStore,
              storeOpen && !reduceMotion && EXIT_MENU,
            ]}>
              <MenuRails rails={stack.rails} top={stack.top} width={windowWidth} />
              {stack.boards.map((board) => {
                const { label, letter, href, via } = SLABS[board.key];
                return (
                  <MenuSlab
                    key={board.key}
                    board={board}
                    top={stack.top}
                    label={label}
                    letter={letter}
                    disabled={via === "sky" && offline ? "Offline" : undefined}
                    onPress={() => {
                      if (href) go(href, via);
                      else if (!leaving.current) showSolo(true);
                    }}
                    testID={soloOpen ? undefined : `home-slab-${board.key}`}
                  />
                );
              })}
            </Animated.View>
          </ScrollView>
        </Animated.View>
      </PageInteraction>

      <PageInteraction active={soloOpen && !offlineOpen}>
        <Animated.View
          pointerEvents={soloOpen && !offlineOpen ? "auto" : "none"}
          aria-hidden={!soloOpen || offlineOpen}
          importantForAccessibility={!soloOpen || offlineOpen ? "no-hide-descendants" : "auto"}
          style={[styles.solo, { height: rackTop, paddingTop: insets.top + spacing.md }, soloMenu]}
        >
          <Image contentFit="cover" source={saucer.source} style={StyleSheet.absoluteFill} />
          <LinearGradient colors={HEADER_SHADE} pointerEvents="none" style={[styles.soloShade, { height: insets.top + 110 }]} />
          <ParlorNav
            title="SOLO"
            coins={coins}
            level={state?.level}
            guest={session?.user.isAnonymous === true}
            me={session?.user.isAnonymous ? "Guest" : session?.user.name?.trim() || session?.user.email || "Player"}
            onBack={trip ? resetTrip : closeSolo}
          />
          <ScrollView contentContainerStyle={[styles.soloContent, { paddingBottom: rackTop - padTop }]}>
            <View style={[styles.soloButtons, zoomStyle(uiScale)]}>
              <NightLobbyButton label="STORY" accessibilityLabel="Story" onPress={() => go("/story")} testID="home-slab-story" />
              <NightLobbyButton label="OFFLINE" accessibilityLabel="Offline" tone="cream" onPress={() => { if (!leaving.current) setOfflineOpen(true); }} testID="home-slab-offline" />
              {slotSpeller && (
                <NightLobbyButton label="SLOT SPELLER" accessibilityLabel="Slot Speller" tone="cream" onPress={() => go("/slot-speller")} testID="home-slab-slot-speller" />
              )}
              <NightLobbyButton label="TUTORIAL" accessibilityLabel="Tutorial" tone="cream" onPress={() => go("/tutorial")} testID="home-slab-tutorial" />
            </View>
          </ScrollView>
        </Animated.View>
      </PageInteraction>
      {!reduceMotion && <SoloBeam progress={solo} width={windowWidth} height={windowHeight} />}

      {offlineOpen ? (
        <OfflineTray
          variants={OFFLINE_VARIANTS}
          onClose={closeOffline}
          onDeal={(variant, chips, carry) =>
            go({ pathname: "/offline", params: { ...variant.params, chips, ...(carry ? { carry: "1" } : {}) } })
          }
          maxHeight={Math.max(180, box.height - headerBottom - 88)}
        />
      ) : null}

      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: throughDoor ? colors.bg : INTERIOR }, threshold]}
      />
    </View>
  );
}

/** Keeps the Solo header readable over the saucer art. */
const HEADER_SHADE = ["rgba(6,9,26,0.75)", "rgba(6,9,26,0)"] as const;

const EXIT_MENU = {
  animationName: { from: { opacity: 1 }, to: { opacity: 0 } },
  animationDuration: "120ms",
  animationTimingFunction: "ease-out",
} as const;

const styles = StyleSheet.create({
  // Visible so the street (sized to the window) runs on behind the nav rack.
  root: { flex: 1, backgroundColor: SKY },
  fill: { flex: 1 },
  solo: { position: "absolute", top: 0, left: 0, right: 0, backgroundColor: nightLobby.sky[2] },
  soloShade: { position: "absolute", top: 0, left: 0, right: 0 },
  // The column ends just above the landing pad: the bottom padding is set from the art.
  soloContent: { flexGrow: 1, justifyContent: "flex-end", alignItems: "center", paddingHorizontal: spacing.gutter },
  soloButtons: { width: "64%", minWidth: 210, maxWidth: 360, gap: spacing.md },
  content: { paddingBottom: spacing.lg },
  sign: { position: "absolute" },
  underStore: { opacity: 0 },
  notice: { position: "absolute", justifyContent: "center" },
  header: { zIndex: 1 },
});
