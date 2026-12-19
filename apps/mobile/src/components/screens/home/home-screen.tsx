/**
 * home-screen.tsx — the street menu (STO-595, STO-597): a dusk street with a lit club door, the
 * tile logo, and the mode slabs stacked on the wall to the left of the door.
 *
 * Online play rises into the sky. A beam opens the Solo menu.
 * The street door leads straight into the guided hand.
 *
 * ponytail: the zoom runs on the one flat background, so the door doesn't swing and the sky
 * doesn't parallax. Swap in STO-596's layers (door rotated about its hinge, sky slower than the
 * wall, light spill) and STO-598's 2.4s beat timing once the art lands.
 */

import { Host } from "@expo/ui";
import { isAccountEligible } from "@wordpoker/contracts";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useNetworkState } from "expo-network";
import { router, useFocusEffect, useLocalSearchParams, usePathname, type Href } from "expo-router";
import { useCallback, useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from "react-native";
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { authClient } from "@/auth/client/auth-client";
import { useFlagEnabled } from "@/lib/analytics/posthog";
import {
  MenuSlab,
  type MenuSlabProps,
} from "@/components/screens/home/components/menu-slab";
import type { ModeVariant } from "@/components/screens/home/components/mode-variants";
import { OfflineTray } from "@/components/screens/home/components/offline-tray";
import { useTrayDismiss } from "@/components/screens/home/components/use-tray-dismiss";
import { HomeHeader, homeHeaderTop } from "@/components/screens/home/home-header";
import { artPoint, SAUCERS, STREETS } from "@/components/screens/home/street-art";
import { LEDGER_CLOSE_MS } from "@/components/screens/history/ledger/ledger-stage";
import { StreetLogo } from "@/components/screens/home/street-logo";
import { NightLobbyButton } from "@/components/screens/lobby/night-lobby-button";
import { HOME_NAV_RACK_HEIGHT, homeNavBottomInset, homeNavScale } from "./home-nav-rack";
import { SoloBeam } from "./components/solo-beam";
import { screenScale, zoomStyle } from "@/components/screens/game/screen-scale";
import { ParlorNav } from "@/components/screens/lobby/parlor-nav";
import { ParlorBackground } from "@/components/screens/lobby/parlor-background";
import { VerifyEmailCard } from "@/components/ui/verify-email-card";
import { colors, fonts, fontSize, nightLobby, radius, spacing } from "@/constants/theme";
import { forceReset } from "@/motion";
import { readItem, TUTORIAL_DONE } from "@/lib/storage/claim-store";
import { formatCoins } from "@/lib/ui/format";
import { useQuests } from "@/lib/quests/quests-provider";

const WALL_PAD = 12;
/**
 * The interior's warm wood, which fills the screen at the threshold.
 * ponytail: eyeballed from the door's light; STO-596 picks the real one from the table art.
 */
const INTERIOR = "#c98a4b";
const ENTER_MS = 900;
const ENTER_ZOOM = 3.4;
const SKY_RISE_MS = 1_100;
const LOGO_MAX_WIDTH = 280;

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

type Slab = Pick<
  MenuSlabProps,
  "label" | "letter" | "tone" | "tag" | "width" | "tilt"
> & {
  key: string;
  /** Omitted for buttons that change the menu in place. */
  href?: Href;
  /** Needs the server, so it greys out when the device is offline. */
  online?: true;
};

/** Widest first, and each stays left of the doorway on a 375-point phone. */
const MAIN_SLABS: readonly Slab[] = [
  {
    key: "online",
    label: "Play Online",
    letter: "O",
    tone: "gold",
    width: 204,
    tilt: -0.8,
    href: "/online",
    online: true,
  },
  // The lobby opens its create sheet; the dealt table carries the invite (STO-581).
  {
    key: "friend",
    label: "Play a Friend",
    letter: "P",
    width: 190,
    tilt: 0.8,
    href: { pathname: "/online", params: { create: "1" } },
    online: true,
  },
  { key: "solo", label: "Play Solo", letter: "S", width: 176, tilt: -0.8 },
];
const TUTORIAL: Slab = {
  key: "tutorial", label: "Tutorial", letter: "T", width: 164, tilt: 0.8, href: "/tutorial",
};
const SLAB_MAX_WIDTH = Math.max(...MAIN_SLABS.map((slab) => slab.width));

export function HomeScreen() {
  const { data: session } = authClient.useSession();
  const slotSpeller = useFlagEnabled("slot-speller");
  const { coins, state, streakBanner, dismissStreakBanner, levelUp, dismissLevelUp } =
    useQuests();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const [box, setBox] = useState({ width: windowWidth, height: windowHeight });
  const { offline: requestedOffline } = useLocalSearchParams<{ offline?: string }>();
  const [soloOpen, setSoloOpen] = useState(false);
  const [offlineOpen, setOfflineOpen] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(48);
  const closeOffline = useCallback(() => setOfflineOpen(false), []);
  // First launch: the Tutorial slab stands out until the guided hand has been played through.
  const [tutorialDone, setTutorialDone] = useState(
    () => readItem(TUTORIAL_DONE) !== null,
  );
  const slabs = tutorialDone ? MAIN_SLABS : [...MAIN_SLABS, { ...TUTORIAL, tag: "+100" }];
  // Unknown until the first read, so the slabs start enabled.
  const offline = useNetworkState().isConnected === false;
  const contentWidth = windowWidth - spacing.gutter * 2;
  // A desktop window grows the header, logo and slabs with it, as the table does.
  const uiScale = screenScale({ width: windowWidth, height: windowHeight });

  /** 0 on the street, 1 through the door. */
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
  /** The push waiting for the door zoom or sky rise to finish. */
  const pendingPush = useRef<ReturnType<typeof setTimeout>>(undefined);

  useFocusEffect(
    useCallback(() => {
      leaving.current = false;
      forceReset(enter);
      forceReset(skyRise);
      setTutorialDone(readItem(TUTORIAL_DONE) !== null);
      return () => {
        forceReset(solo);
        setSoloOpen(false);
        setOfflineOpen(false);
        // Left mid-zoom (another tab, a link): the slab's push is dropped, so Store doesn't
        // open Story a beat later, and the street is put back behind whatever is now on top.
        if (pendingPush.current === undefined) return;
        clearTimeout(pendingPush.current);
        pendingPush.current = undefined;
        forceReset(enter);
        forceReset(skyRise);
      };
    }, [enter, skyRise, solo]),
  );

  useTrayDismiss(useCallback(() => showSolo(false), [showSolo]), soloOpen && !offlineOpen);

  // Reveal the tray after the book finishes closing over the street.
  useFocusEffect(useCallback(() => {
    if (requestedOffline !== "1") return;
    const timer = setTimeout(() => {
      setOfflineOpen(true);
      router.setParams({ offline: undefined });
    }, reduceMotion ? 0 : LEDGER_CLOSE_MS);
    return () => clearTimeout(timer);
  }, [requestedOffline, reduceMotion]));

  const go = (href: Href, riseToSky = false) => {
    if (leaving.current) return;
    setOfflineOpen(false);
    if (reduceMotion) {
      router.push(href);
      return;
    }
    leaving.current = true;
    const pushAfter = (ms: number) => {
      pendingPush.current = setTimeout(() => {
        pendingPush.current = undefined;
        router.push(href);
      }, ms);
    };
    if (riseToSky) {
      skyRise.set(withTiming(1, { duration: SKY_RISE_MS, easing: Easing.inOut(Easing.cubic) }));
      pushAfter(SKY_RISE_MS);
      return;
    }
    enter.set(
      withTiming(1, { duration: ENTER_MS, easing: Easing.in(Easing.cubic) }),
    );
    pushAfter(ENTER_MS);
  };

  const street = box.width > box.height ? STREETS.landscape : STREETS.portrait;
  // Continue the art behind the rack so its doorway keeps the full-screen proportions.
  const artBox = {
    width: box.width,
    height: Math.max(box.height, windowHeight - insets.top),
  };
  const door = artPoint(street, artBox, street.door);
  const wallY = artPoint(street, artBox, { x: 0, y: street.wallTop }).y;
  // A wide wall centres the stack left of the door; a phone's is too narrow, so it stays on the edge.
  const doorLeft = artPoint(street, artBox, { x: street.doorLeft, y: 0 }).x;
  const slabsX =
    box.width > box.height ? Math.max(0, (doorLeft - SLAB_MAX_WIDTH * uiScale) / 2) : 0;
  const zoom = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(enter.get(), [0, 1], [1, ENTER_ZOOM]) }],
  }));
  const soloMenu = useAnimatedStyle(() => ({
    display: !soloOpen && solo.get() === 0 ? "none" : "flex",
    opacity: interpolate(solo.get(), [0.46, 0.7], [0, 1], "clamp") *
      interpolate(enter.get(), [0, 0.5], [1, 0], "clamp"),
    transform: [{ scale: 1 + (1 - solo.get()) ** 2 * 0.35 + enter.get() * 0.2 }],
  }));
  const skyStreet = useAnimatedStyle(() => ({
    opacity: interpolate(solo.get(), [0.33, 0.56], [1, 0], "clamp"),
    transform: [
      { translateY: interpolate(skyRise.get(), [0, 1], [0, box.height * 0.78]) + artBox.height * interpolate(solo.get(), [0.14, 0.29, 0.58], [0, 0.055, 0.92], "clamp") },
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
  const warm = useAnimatedStyle(() => ({
    opacity: interpolate(enter.get(), [0.5, 1], [0, 1], "clamp"),
  }));

  const soloHeight = windowHeight - HOME_NAV_RACK_HEIGHT * homeNavScale({ width: windowWidth, height: windowHeight }) - homeNavBottomInset(insets.bottom);
  const soloBox = { width: windowWidth, height: soloHeight };
  const saucer = soloBox.width > soloBox.height ? SAUCERS.landscape : SAUCERS.portrait;
  /** Where the landing pad's near rim starts, in the Solo menu: the button column ends there. */
  const padTop = artPoint(saucer, soloBox, { x: 0, y: saucer.padTop }).y;
  const onLayout = ({ nativeEvent }: LayoutChangeEvent) =>
    setBox({
      width: nativeEvent.layout.width,
      height: nativeEvent.layout.height,
    });

  // The window, not the street's box: the store tab places the same HUD from it, so the two line up.
  const headerTop = homeHeaderTop(insets.top, windowHeight);
  const compactStreet = windowWidth > windowHeight && windowHeight < 530;
  const storeOpen = usePathname() === "/store";

  return (
    <View onLayout={onLayout} style={styles.root}>
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          { bottom: undefined, height: artBox.height },
          { transformOrigin: [door.x, door.y, 0] },
          zoom,
        ]}
      >
        <Animated.View style={[StyleSheet.absoluteFill, skyStreet]}>
          <Image contentFit="cover" source={street.source} style={StyleSheet.absoluteFill} />
        </Animated.View>
      </Animated.View>

      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, skyReveal]}>
        <ParlorBackground />
      </Animated.View>

      <Animated.View
        pointerEvents={soloOpen || offlineOpen ? "none" : "auto"}
        aria-hidden={soloOpen || offlineOpen}
        importantForAccessibility={soloOpen || offlineOpen ? "no-hide-descendants" : "auto"}
        style={[styles.fill, uiFade]}
      >
        <ScrollView contentContainerStyle={styles.content}>
          <View
            style={[
              styles.menuTop,
              {
                minHeight: compactStreet ? 0 : wallY + WALL_PAD,
                paddingTop: headerTop,
              },
            ]}
          >
            <View style={{ height: headerHeight }} />

            {/* The store tab dims the street and draws over it, so the logo and menu step aside (STO-1045). */}
            <View style={[styles.gutter, styles.logo, compactStreet && styles.compactLogo, storeOpen && styles.underStore]}>
              <StreetLogo width={compactStreet ? 142 : Math.min(contentWidth, LOGO_MAX_WIDTH * uiScale)} />
            </View>

            {/* A guest's placeholder address can't be verified; they make an account to claim one. A
              Game Center account is already eligible and its placeholder is never shown. */}
            {session?.user &&
            !isAccountEligible(session.user) &&
            !session.user.isAnonymous ? (
              <View style={styles.gutter}>
                <Host
                  colorScheme="dark"
                  matchContents={{ vertical: true }}
                  seedColor={colors.gold}
                  style={{ width: contentWidth }}
                >
                  <VerifyEmailCard
                    email={session.user.email}
                    testID="home-verify"
                  />
                </Host>
              </View>
            ) : null}

            {streakBanner ? (
              <Banner
                onPress={dismissStreakBanner}
                testID="quest-streak-banner"
                text={`DAY ${streakBanner.day} STREAK · +${formatCoins(streakBanner.reward)} COINS`}
              />
            ) : null}

            {levelUp ? (
              <Banner
                onPress={dismissLevelUp}
                testID="level-up-banner"
                text={`LEVEL ${levelUp.level} REACHED · +${formatCoins(levelUp.reward)} COINS`}
              />
            ) : null}
          </View>

          {/* A short phone (375×667) closes the stack up so the menu clears the rack. */}
          <View style={[styles.slabs, { marginLeft: slabsX / uiScale, gap: box.height < 700 ? 8 : 14 }, zoomStyle(uiScale), storeOpen && styles.underStore]}>
            {slabs.map(({ key, href, online, ...slab }) => (
              <MenuSlab
                key={key}
                {...slab}
                attached={slabsX === 0}
                disabled={online && offline ? "Offline" : undefined}
                highlight={key === "tutorial" && !tutorialDone}
                onPress={() => href ? go(href, online === true) : showSolo(true)}
                testID={soloOpen ? undefined : `home-slab-${key}`}
              />
            ))}
          </View>
        </ScrollView>
      </Animated.View>

      <Animated.View
        pointerEvents={soloOpen && !offlineOpen ? "auto" : "none"}
        aria-hidden={!soloOpen || offlineOpen}
        importantForAccessibility={!soloOpen || offlineOpen ? "no-hide-descendants" : "auto"}
        style={[styles.solo, { height: soloHeight, paddingTop: insets.top + spacing.md }, soloMenu]}
      >
        <Image contentFit="cover" source={saucer.source} style={StyleSheet.absoluteFill} />
        <LinearGradient colors={HEADER_SHADE} pointerEvents="none" style={[styles.soloShade, { height: insets.top + 110 }]} />
        <ParlorNav
          title="SOLO"
          coins={coins}
          level={state?.level}
          guest={session?.user.isAnonymous === true}
          me={session?.user.isAnonymous ? "Guest" : session?.user.name?.trim() || session?.user.email || "Player"}
          onBack={() => showSolo(false)}
        />
        <ScrollView contentContainerStyle={[styles.soloContent, { paddingBottom: soloHeight - padTop }]}>
          <View style={[styles.soloButtons, zoomStyle(uiScale)]}>
            <NightLobbyButton label="STORY" accessibilityLabel="Story" onPress={() => go("/story")} testID="home-slab-story" />
            <NightLobbyButton label="OFFLINE" accessibilityLabel="Offline" tone="cream" onPress={() => setOfflineOpen(true)} testID="home-slab-offline" />
            {slotSpeller && (
              <NightLobbyButton label="SLOT SPELLER" accessibilityLabel="Slot Speller" tone="cream" onPress={() => go("/slot-speller")} testID="home-slab-slot-speller" />
            )}
            <NightLobbyButton label="TUTORIAL" accessibilityLabel="Tutorial" tone="cream" onPress={() => go("/tutorial")} testID="home-slab-tutorial" />
          </View>
        </ScrollView>
      </Animated.View>
      {!reduceMotion && <SoloBeam progress={solo} width={artBox.width} height={artBox.height} />}

      {offlineOpen ? (
        <OfflineTray
          variants={OFFLINE_VARIANTS}
          onClose={closeOffline}
          onDeal={(variant, chips, carry) =>
            go({ pathname: "/offline", params: { ...variant.params, chips, ...(carry ? { carry: "1" } : {}) } })
          }
          maxHeight={Math.max(180, box.height - headerTop - headerHeight - 88)}
        />
      ) : null}

      <Animated.View
        pointerEvents={soloOpen ? "none" : "auto"}
        aria-hidden={soloOpen}
        onLayout={(event) => setHeaderHeight(event.nativeEvent.layout.height * uiScale)}
        style={[styles.header, { top: headerTop / uiScale, left: spacing.gutter / uiScale, right: spacing.gutter / uiScale }, zoomStyle(uiScale), uiFade]}
      >
        <HomeHeader width={contentWidth / uiScale} />
      </Animated.View>

      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, styles.interior, warm]}
      />
    </View>
  );
}

function Banner({
  text,
  onPress,
  testID,
}: {
  text: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={styles.banner}
      testID={testID}
    >
      <Text style={styles.bannerText}>{text}</Text>
    </Pressable>
  );
}

/** Keeps the Solo header readable over the saucer art. */
const HEADER_SHADE = ["rgba(6,9,26,0.75)", "rgba(6,9,26,0)"] as const;

const styles = StyleSheet.create({
  // Visible so the street art (sized to the window) runs on behind the nav rack.
  root: { flex: 1, backgroundColor: colors.bg },
  fill: { flex: 1 },
  solo: { position: "absolute", top: 0, left: 0, right: 0, backgroundColor: nightLobby.sky[2] },
  soloShade: { position: "absolute", top: 0, left: 0, right: 0 },
  // The column ends just above the landing pad: the bottom padding is set from the art.
  soloContent: { flexGrow: 1, justifyContent: "flex-end", alignItems: "center", paddingHorizontal: spacing.gutter },
  soloButtons: { width: "64%", minWidth: 210, maxWidth: 360, gap: spacing.md },
  content: { paddingBottom: spacing.lg },
  menuTop: { gap: spacing.md, paddingBottom: spacing.md },
  gutter: { paddingHorizontal: spacing.gutter },
  logo: { alignItems: "center" },
  compactLogo: { position: "absolute", top: 2, left: 0, right: 0 },
  underStore: { opacity: 0 },
  slabs: { alignItems: "flex-start" },
  header: { position: "absolute", left: spacing.gutter, right: spacing.gutter },
  banner: {
    marginHorizontal: spacing.gutter,
    backgroundColor: colors.goldDeep,
    borderRadius: radius.card,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  bannerText: {
    color: colors.goldHi,
    fontFamily: fonts.monoBold,
    fontSize: fontSize.small,
    letterSpacing: 1.2,
  },
  interior: { backgroundColor: INTERIOR },
});
