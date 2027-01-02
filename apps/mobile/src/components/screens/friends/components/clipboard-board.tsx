import { useEffect, useRef, useState, type ReactNode } from "react";
import { RefreshControl, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  Easing, interpolate, useAnimatedReaction, useAnimatedScrollHandler, useAnimatedStyle,
  useSharedValue, withSpring, withTiming,
} from "react-native-reanimated";
import { DropProvider } from "react-native-reanimated-dnd";
import { scheduleOnRN } from "react-native-worklets";

import { HOME_NAV_RACK_OVERLAP, HOME_NAV_TAB_RISE } from "@/components/screens/home/home-nav-rack";
import { webTestID } from "@/lib/ui/web-id";

import { ENTRANCE_MS, type FriendsLayout } from "../friends-layout";
import { ClipboardHandle, MetalClip } from "./clipboard-handle";

export const LOWER_MS = 300;
const BEATS = [0, 0.55, 0.75, 1];
const RISE_DEG = [7, -2.5, -0.4, -1];

/** The sheet resizes in place so the native scroll range always ends just above the navigation rack. */
export function ClipboardBoard({
  layout, lowered, reduced, tabs, tab, adding, refreshing, onRefresh, onCover, children,
}: {
  layout: FriendsLayout;
  lowered: boolean;
  reduced: boolean;
  tabs: ReactNode;
  tab: string;
  adding: boolean;
  refreshing: boolean;
  onRefresh?: () => void;
  onCover: (covered: boolean) => void;
  children: ReactNode;
}) {
  const { rest, raised, signBottom, wide, short, right, columnWidth } = layout;
  // A landscape keyboard can leave only the top 140 points free. Bring the
  // paper first without remounting the input or losing its selection on rotation.
  const formFirst = short && adding;
  const travel = rest - raised;
  const below = useWindowDimensions().height;
  const rise = useSharedValue(reduced ? 1 : 0);
  const drop = useSharedValue(0);
  const lift = useSharedValue(0);
  const manual = useSharedValue(false);
  const [expanded, setExpanded] = useState(false);
  const paper = useRef<Animated.ScrollView>(null);

  useEffect(() => {
    rise.set(reduced ? 1 : withTiming(1, { duration: ENTRANCE_MS, easing: Easing.out(Easing.cubic) }));
  }, [reduced, rise]);

  useEffect(() => {
    if (lowered && !reduced) drop.set(withTiming(1, { duration: LOWER_MS, easing: Easing.bezier(0.23, 1, 0.32, 1) }));
  }, [lowered, reduced, drop]);

  useEffect(() => {
    paper.current?.scrollTo({ y: 0, animated: false });
    if (adding) lift.set(1);
  }, [adding, tab, lift]);

  useAnimatedReaction(() => travel > 0 && lift.get() > 0.5, (up, before) => {
    if (up !== before) scheduleOnRN(setExpanded, up);
  });
  useAnimatedReaction(() => !wide && rest - lift.get() * travel <= signBottom + 8, (covered, before) => {
    if (covered !== before) scheduleOnRN(onCover, covered);
  });

  const onScroll = useAnimatedScrollHandler((event) => {
    if (manual.get() || !travel || adding) return;
    const y = event.contentOffset.y;
    if (y > 12 && lift.get() === 0) {
      lift.set(reduced ? 1 : withSpring(1, { duration: 300, dampingRatio: 1, overshootClamping: true }));
    } else if (y <= 0 && lift.get() === 1 && event.contentSize.height > event.layoutMeasurement.height + 1) {
      // A list that now fits gets a forced offset of zero. It should stay open.
      lift.set(reduced ? 0 : withSpring(0, { duration: 300, dampingRatio: 1, overshootClamping: true }));
    }
  });
  const position = useAnimatedStyle(() => ({ top: rest - lift.get() * travel }));
  const motion = useAnimatedStyle(() => {
    const y = interpolate(rise.get(), BEATS, [below, -14, 4, 0]) + drop.get() * below;
    const deg = interpolate(rise.get(), BEATS, RISE_DEG) + drop.get() * 7;
    return { transform: [{ translateY: y }, { rotate: `${deg}deg` }] };
  });

  return (
    <Animated.View style={[styles.column, position, { width: columnWidth, right }, wide && styles.wide, formFirst && styles.formFirst]}>
      <View style={styles.tabs}>{tabs}</View>
      <Animated.View style={[styles.area, motion]} testID="friends-board" id={webTestID("friends-board")}>
        <View style={[styles.board, formFirst && styles.editing]}>
          <View style={styles.paper}>
            <Animated.ScrollView ref={paper} onScroll={onScroll} scrollEventThrottle={16}
              testID="friends-paper" id={webTestID("friends-paper")}
              contentContainerStyle={[styles.list, short && styles.shortList]} showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
              refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} /> : undefined}>
              {children}
            </Animated.ScrollView>
          </View>
        </View>
        {travel > 0 ? (
          <DropProvider>
            <ClipboardHandle lift={lift} manual={manual} rest={rest} raised={raised} reduced={reduced} expanded={expanded} />
          </DropProvider>
        ) : formFirst ? null : <View pointerEvents="none" style={styles.fixed}><MetalClip /></View>}
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  column: { position: "absolute", bottom: HOME_NAV_RACK_OVERLAP + HOME_NAV_TAB_RISE + 3 },
  wide: { maxHeight: 850, marginVertical: "auto" },
  formFirst: { flexDirection: "column-reverse" },
  editing: { marginTop: 0, paddingTop: 6 },
  tabs: { minHeight: 48, marginHorizontal: 16, marginBottom: -4 },
  area: { flex: 1, transformOrigin: "50% 100%", marginHorizontal: 14, marginTop: 4 },
  board: {
    flex: 1, marginTop: 16, borderRadius: 14, backgroundColor: "#93572e",
    borderTopWidth: 2, borderTopColor: "rgba(255,214,160,0.4)", boxShadow: "0px 14px 30px rgba(0,0,0,0.55)",
    paddingTop: 22, paddingHorizontal: 8, paddingBottom: 8,
  },
  fixed: { position: "absolute", top: 7, alignSelf: "center" },
  paper: { flex: 1, overflow: "hidden", borderRadius: 4, backgroundColor: "#fffdf6", boxShadow: "0px 2px 4px rgba(0,0,0,0.3)" },
  list: { flexGrow: 1, paddingTop: 5, paddingBottom: 16 },
  shortList: { paddingTop: 1 },
});
