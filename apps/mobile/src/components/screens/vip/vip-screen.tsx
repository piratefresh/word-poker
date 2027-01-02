/**
 * vip-screen.tsx — the VIP Club (STO-1170, redesigned on STO-1382): the tiers as chips in a case,
 * and how points are earned. Tabs when one list fits, side by side when both do. This is the
 * still layout (STO-1384); the live 3D room comes on top of it in STO-1383.
 */

import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { vipTierFor } from "@wordpoker/game-rules";

import { fonts } from "@/constants/theme";
import { useQuests } from "@/lib/quests/quests-provider";

import { Brass } from "./brass";
import { ChipCase } from "./chip-case";
import { clubLayout } from "./club-layout";
import { ClubDrapes, ClubRoom } from "./club-room";
import { ClubTabs, type ClubTab } from "./club-tabs";
import { Curtain } from "./curtain";
import { EarnList } from "./earn-list";
import { FIRST_SAMPLE } from "./sample-hand";

const BACK_SIZE = 44;

export function VipScreen() {
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const { vip, refresh } = useQuests();
  const [open, setOpen] = useState(true);
  const [tab, setTab] = useState<ClubTab>("tiers");
  // Held here rather than in the lists, so turning the phone keeps them.
  const [picked, setPicked] = useState<number | null>(null);
  const [hand, setHand] = useState(FIRST_SAMPLE);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const leave = useCallback(() => setOpen(false), []);
  const onClosed = useCallback(() => (router.canGoBack() ? router.back() : router.replace("/")), []);

  const points = vip?.points ?? 0;
  const layout = clubLayout(window.width, window.height - insets.top, Math.max(insets.left, insets.right));
  const top = insets.top + layout.band;
  const padding = { paddingBottom: insets.bottom + 24, paddingHorizontal: layout.compact ? 5 : 12, paddingTop: layout.compact ? 6 : 10 };

  const tiers = <ChipCase layout={layout} onPick={setPicked} picked={picked ?? vipTierFor(points)} points={points} />;
  const earn = <EarnList hand={hand} narrow={layout.narrow} onHand={setHand} playToday={vip?.playToday ?? 0} points={points} scale={layout.scale} />;

  return (
    <View style={styles.screen} testID="vip-screen">
      <ClubRoom height={window.height} layout={layout} top={insets.top} width={window.width} />
      <Text accessibilityRole="header" style={styles.heading}>VIP Club</Text>

      <View style={[styles.lists, { marginHorizontal: layout.drape, marginTop: top }]}>
        {layout.wide ? (
          <View style={styles.sideBySide}>
            <ScrollView accessibilityLabel="Tiers" contentContainerStyle={padding} style={{ flexGrow: 0, width: layout.caseWidth }} testID="vip-panel-tiers">{tiers}</ScrollView>
            <ScrollView accessibilityLabel="How to earn" contentContainerStyle={[padding, styles.earnColumn]} style={{ flexGrow: 0, width: layout.earnWidth }} testID="vip-panel-earn">
              <Brass plaque style={styles.plaque}>
                <Text accessibilityRole="header" maxFontSizeMultiplier={1.3} style={[styles.plaqueText, { fontSize: 19 * layout.scale }]}>HOW TO EARN</Text>
              </Brass>
              {earn}
            </ScrollView>
          </View>
        ) : (
          <>
            <View style={styles.tabs}>
              <ClubTabs onTab={setTab} scale={layout.scale} tab={tab} />
            </View>
            {/* Keyed, so each tab opens at its own top. */}
            <ScrollView accessibilityLabel={tab === "tiers" ? "Tiers" : "How to earn"} contentContainerStyle={padding} key={tab} role="tabpanel" testID={`vip-panel-${tab}`}>
              {tab === "tiers" ? tiers : earn}
            </ScrollView>
          </>
        )}
      </View>

      <ClubDrapes layout={layout} top={insets.top} width={window.width} />
      <Pressable
        accessibilityLabel="Back"
        accessibilityRole="button"
        onPress={leave}
        style={[styles.back, { left: layout.drape + 8, top: insets.top + (layout.band - BACK_SIZE) / 2 }]}
        testID="vip-back"
      >
        <Text allowFontScaling={false} style={styles.backLabel}>‹</Text>
      </Pressable>
      <Curtain onClosed={onClosed} open={open} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: "#2b1344", flex: 1, overflow: "hidden" },
  /** The sign is a picture, so the page's heading is real text no one sees. */
  heading: { height: 1, opacity: 0.01, overflow: "hidden", position: "absolute", width: 1 },
  lists: { flex: 1 },
  sideBySide: { flex: 1, flexDirection: "row", justifyContent: "center" },
  earnColumn: { gap: 12 },
  plaque: { alignItems: "center", paddingVertical: 8 },
  plaqueText: { color: "#fff0d1", fontFamily: fonts.arcade, letterSpacing: 0.6 },
  tabs: { paddingHorizontal: 10, paddingTop: 4 },
  back: {
    alignItems: "center",
    backgroundColor: "rgba(26, 16, 48, 0.9)",
    borderColor: "rgba(255, 255, 255, 0.32)",
    borderRadius: 22,
    borderWidth: 2,
    height: BACK_SIZE,
    justifyContent: "center",
    position: "absolute",
    width: BACK_SIZE,
  },
  backLabel: { color: "#fff0d1", fontFamily: fonts.rubikMedium, fontSize: 28, lineHeight: 32 },
});
