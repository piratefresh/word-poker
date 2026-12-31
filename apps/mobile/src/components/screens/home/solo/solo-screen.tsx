import { LinearGradient } from "expo-linear-gradient";
import { useNavigation, type Href } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { focusLedgerElement } from "@/components/screens/history/ledger/focus-ledger-element";
import { PageInteraction } from "@/components/screens/history/ledger/page-interaction";
import { ParlorNav, type ParlorNavProps } from "@/components/screens/lobby/parlor-nav";
import { offlineOpening } from "@/features/offline/offline-opening";
import { useTablePreference } from "@/features/table/table-preferences";
import { prepareDictionary } from "@/features/table/use-dictionary";
import { webTestID } from "@/lib/ui/web-id";
import { useLoopsEnabled } from "@/motion";

import { MenuRails, MenuSlab } from "../components/menu-slab";
import { OfflineTray, type PracticeOptions } from "../components/offline-tray";
import { useTrayDismiss } from "../components/use-tray-dismiss";
import { SoloScene } from "./solo-scene";
import type { SoloBoard } from "../street-boards";
import { SoloClock, type SoloPhase } from "./solo-clock";
import { soloLayout } from "./solo-layout";
import { useSoloNavigation } from "./use-solo-navigation";

const DICTIONARY_WAIT_MS = 2_000;

const MODES: Record<SoloBoard, { label: string; href?: Href }> = {
  story: { label: "Story", href: "/story" },
  offline: { label: "Offline" },
  "slot-speller": { label: "Slot Speller", href: "/slot-speller" },
  replay: { label: "Tutorial", href: "/tutorial" },
};

interface Props extends Pick<ParlorNavProps, "guest" | "level" | "coins" | "me" | "onBack"> {
  go: (href: Href) => void;
  playOffline: (href: Href) => void;
  onCovered: () => void;
  speller: boolean;
  active: boolean;
  reduced: boolean;
  rackTop: number;
  initialOffline: boolean;
  opening: boolean;
}

/** The club and its controls share one timeline. The camera never owns the buttons or the session. */
export function SoloScreen({
  go,
  opening: entering,
  playOffline,
  onCovered,
  speller,
  active,
  reduced,
  rackTop,
  initialOffline,
  onBack,
  ...player
}: Props) {
  const selectionKeys = useSoloNavigation(onCovered);
  const tabs = useNavigation();
  const { width, height, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const layout = useMemo(
    () => soloLayout({ width, height }, insets, rackTop, speller),
    [width, height, insets, rackTop, speller],
  );
  const [enabled, setEnabled] = useTablePreference("table-3d");
  const [sound, setSound] = useTablePreference("solo-sounds");
  const [dictionarySettled, setDictionarySettled] = useState(false);
  const [opening] = useState(() => offlineOpening());
  const [clock] = useState(() => {
    const next = new SoloClock();
    if (initialOffline) {
      next.sit(true);
      next.settle();
    }
    return next;
  });
  const [phase, setPhase] = useState<SoloPhase>(() => clock.phase);
  const boards = useSharedValue(initialOffline ? 0 : 1);
  const sheet = useSharedValue(initialOffline ? 1 : 0);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const onReady = useCallback(() => setStatus("ready"), []);
  const onFail = useCallback(() => setStatus("failed"), []);
  const awake = useLoopsEnabled() && active;
  const live = enabled && !reduced && status === "ready";
  const soundOn = live && sound;
  // The state seen by the controls is always a destination if there is no live renderer.
  if ((reduced || !enabled) && status === "ready") setStatus("loading");
  if (!live) {
    if (phase === "sitting") setPhase("seated");
    if (phase === "returning") setPhase("menu");
    if (phase === "dealing") setPhase("landed");
  }
  const seated = phase === "seated" || (!live && phase === "landed");
  const menu = phase === "menu";
  const dealing = live && (phase === "dealing" || phase === "landed");
  useLayoutEffect(() => {
    if (!dealing) return;
    tabs.setOptions({ tabBarStyle: { display: "none" } });
    return () => tabs.setOptions({ tabBarStyle: undefined });
  }, [dealing, tabs]);
  const offline = useRef<View>(null);
  const restore = useRef(initialOffline);
  const pending = useRef<PracticeOptions | null>(null);

  useLayoutEffect(() => {
    if (live) return;
    clock.settle();
    boards.set(menu ? 1 : 0);
    sheet.set(seated ? 1 : 0);
  }, [boards, clock, live, menu, seated, sheet]);

  // As on the Regular table, a stalled driver must never hold the player behind a transition.
  useEffect(() => {
    if (!awake || !live || menu || seated || phase === "landed") return;
    const timer = setTimeout(onFail, 5000);
    return () => clearTimeout(timer);
  }, [awake, live, menu, onFail, phase, seated]);

  useEffect(() => {
    if (menu && restore.current && offline.current) {
      restore.current = false;
      focusLedgerElement(offline.current);
    }
  }, [menu]);

  useEffect(() => {
    // Keep the landed tile visible while the list warms up. The table handles a slow load.
    if (phase !== "landed" || dictionarySettled) return;
    const timer = setTimeout(() => setDictionarySettled(true), DICTIONARY_WAIT_MS);
    return () => clearTimeout(timer);
  }, [phase, dictionarySettled]);

  useEffect(() => {
    if (!awake || phase !== "landed" || !dictionarySettled || !pending.current) return;
    const params = pending.current;
    pending.current = null;
    playOffline({ pathname: "/offline", params: { ...params, opening: opening.seed } });
  }, [awake, phase, opening, playOffline, dictionarySettled]);

  useEffect(() => {
    // Preparing the dictionary is CPU work. Keep it out of the gesture and chair movement.
    if (phase !== "seated") return;
    const finish = () => setDictionarySettled(true);
    void prepareDictionary().then(finish, finish);
  }, [phase]);

  function choose(key: SoloBoard) {
    if (clock.phase !== "menu" || !active) return;
    const { href } = MODES[key];
    if (href) {
      go(href);
      return;
    }
    restore.current = true;
    clock.sit(true);
    setPhase(clock.phase);
  }

  const back = useCallback(() => {
    if (clock.phase === "menu") onBack();
    else if (clock.phase === "sitting" || clock.phase === "seated") {
      clock.sit(false);
      setPhase(clock.phase);
    }
  }, [clock, onBack]);
  useTrayDismiss(back, active);

  function deal(options: PracticeOptions) {
    if (!active || !clock.startDeal()) return;
    pending.current = options;
    setPhase(clock.phase);
  }

  const signs = useAnimatedStyle(() => {
    const visible = live ? boards.get() : 1;
    return { opacity: visible, transform: [{ translateX: -width * 0.35 * (1 - visible) }] };
  });
  const panel = useAnimatedStyle(() => {
    const visible = live ? sheet.get() : 1;
    return { opacity: visible, transform: [{ translateY: 58 * (1 - visible) }] };
  });
  const { boards: stack } = layout;
  return (
    <>
      {/* Finish the beam over local artwork before attaching another native surface. */}
      <SoloScene
        enabled={!entering && (active || live) && enabled && !reduced && status !== "failed"}
        live={live}
        layout={layout}
        tile={opening.tile}
        clock={clock}
        phase={phase}
        awake={awake}
        boards={boards}
        sheet={sheet}
        sound={sound}
        onPhase={setPhase}
        onReady={onReady}
        onFail={onFail}
      />
      {!seated && !dealing && (
        <Animated.View
          pointerEvents={menu && active ? "box-none" : "none"}
          aria-hidden={!menu || !active}
          importantForAccessibility={menu && active ? "auto" : "no-hide-descendants"}
          style={[StyleSheet.absoluteFill, signs]}
        >
          <PageInteraction active={menu && active}>
            <MenuRails rails={stack.rails} top={0} width={width} />
            {stack.boards.map((board) => {
              const { label } = MODES[board.key];
              return (
                <MenuSlab
                  key={board.key}
                  board={board}
                  top={0}
                  label={label}
                  letter={label[0]}
                  ref={board.key === "offline" ? offline : undefined}
                  onPress={() => choose(board.key)}
                  testID={`home-slab-${board.key === "replay" ? "tutorial" : board.key}`}
                />
              );
            })}
          </PageInteraction>
        </Animated.View>
      )}
      {(seated || phase === "sitting") && (
        <Pressable
          accessible={false}
          focusable={false}
          onPress={back}
          style={StyleSheet.absoluteFill}
          testID="offline-backdrop"
          id={webTestID("offline-backdrop")}
        />
      )}
      {!dealing && (
        <View
          {...selectionKeys}
          pointerEvents="box-none"
          style={[
            styles.header,
            {
              paddingTop: insets.top + (height < 450 ? 5 : 12),
              paddingLeft: insets.left,
              paddingRight: insets.right,
            },
          ]}
        >
          <LinearGradient
            colors={["#10081fdd", "#10081f00"]}
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { bottom: -40 }]}
          />
          <ParlorNav
            {...player}
            title="SOLO"
            onBack={back}
            sound={
              <Pressable
                accessibilityRole="switch"
                disabled={!live}
                accessibilityState={{ checked: soundOn, disabled: !live }}
                aria-checked={soundOn}
                accessibilityLabel="Solo sound"
                onPress={() => setSound(!sound)}
                style={styles.sound}
                testID="solo-sound"
                id={webTestID("solo-sound")}
              >
                <SymbolView
                  name={
                    soundOn
                      ? { ios: "speaker.wave.2.fill", android: "volume_up", web: "volume_up" }
                      : { ios: "speaker.slash.fill", android: "volume_off", web: "volume_off" }
                  }
                  size={21}
                  tintColor={live ? "#fff3cf" : "#fff3cf66"}
                />
              </Pressable>
            }
          />
        </View>
      )}
      {!menu && (phase !== "landed" || !live) && (
        <Animated.View
          {...selectionKeys}
          style={[styles.panel, layout.panel, panel]}
          pointerEvents={seated ? "auto" : "none"}
          aria-hidden={!seated}
          importantForAccessibility={seated ? "auto" : "no-hide-descendants"}
        >
          <PageInteraction active={seated}>
            <OfflineTray
              columns={
                layout.wide && fontScale <= 1.15 && layout.panel.width >= 410 && layout.panel.height < 390
              }
              height={layout.panel.height}
              onClose={back}
              onDeal={deal}
              active={seated}
              enabled={enabled}
              onEnable={() => setEnabled(true)}
            />
          </PageInteraction>
        </Animated.View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  header: { position: "absolute", top: 0, left: 0, right: 0 },
  sound: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  panel: { position: "absolute" },
});
