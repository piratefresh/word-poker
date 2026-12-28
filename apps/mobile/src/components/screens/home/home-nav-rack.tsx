import { LinearGradient } from "expo-linear-gradient";
import { Fragment, useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";

import { screenScale, zoomStyle } from "@/components/screens/game/screen-scale";
import { useReduceMotion } from "@/components/hud/use-reduce-motion";
import { fonts } from "@/constants/theme";
import { coinStoreEnabled } from "@/lib/wallet/coin-store";
import { webTestID } from "@/lib/ui/web-id";

export const HOME_NAV_RACK_HEIGHT = 80;
// Labels may sit inside most of iOS's home-indicator inset; keep only a sliver of it. Android's
// inset is its system nav bar (three buttons or the gesture pill), which draws over the labels.
export const homeNavBottomInset = (bottom: number) =>
  Platform.OS === "android" ? bottom : Math.round(bottom / 3);
export const HOME_NAV_RACK_OVERLAP = 14;
/** The rack's top edge, above the tabs. */
const RIM = 4;
/** How much taller the selected tab is than the others. */
const LIFT = 13;
/** How far the selected tab stands above the rack; a large window's rack scale grows it. */
export const HOME_NAV_TAB_RISE = LIFT - RIM;
export const HOME_NAV_SHORT_HEIGHT = 700;
export const HOME_NAV_SHORT_SCALE = 0.8;
/** The rack's size factor: tighter on a short window, the screen scale on a large one. */
export const homeNavScale = (window: { width: number; height: number }) =>
  window.height < HOME_NAV_SHORT_HEIGHT ? HOME_NAV_SHORT_SCALE : screenScale(window);
const INK = "#180d26";
const CREAM = "#fff2cc";
const GOLD = "#ffd43f";
const IDLE = { face: "#592668", shine: "#612b70", top: "#85428b", foot: "#43204c", lip: "#240c31" };
const SELECTED = { face: "#ffd442", shine: "#ffdc51", top: "#ffec91", foot: "#ffbf30", lip: "#f58c31" };
/** Room beside a tab for its slanted corners. */
const BLEED = 10;

export type HomeNavDestination = "home" | "friends" | "history" | "store";

/** The tab artwork's glyphs (STO-1352), on a 24 grid: solid shapes, then lines drawn over them. */
const TABS: Record<HomeNavDestination, { label: string; shapes: string[]; lines?: { d: string; width: number; tone: "edge" | "fill" | "detail" }[] }> = {
  home: { label: "Home", shapes: ["M2 11.7 12 3l10 8.7-2.7.1v8.8h-5v-6H9.7v6h-5v-8.8Z"] },
  friends: {
    label: "Friends",
    shapes: [
      "M13.5 8a3.2 3.2 0 1 0 6.4 0a3.2 3.2 0 1 0-6.4 0Z",
      "M12.7 20c.2-7.7 9.5-7.5 10 0Z",
      "M4.2 8a4 4 0 1 0 8 0a4 4 0 1 0-8 0Z",
      "M1 20c.2-8.5 13.9-8.5 14.2 0Z",
    ],
  },
  history: {
    label: "History",
    shapes: ["M2 4q5-1 10 1 5-2 10-1v15q-5-1-10 1-5-2-10-1Z"],
    lines: [{ d: "M12 5v15M5 9l4 .5M5 13l4 .5M19 9l-4 .5M19 13l-4 .5", width: 1.7, tone: "detail" }],
  },
  store: {
    label: "Store",
    shapes: ["M4.3 8h15.4L21 21H3z"],
    lines: [
      { d: "M8 10V7a4 4 0 0 1 8 0v3", width: 4.6, tone: "edge" },
      { d: "M8 10V7a4 4 0 0 1 8 0v3", width: 2, tone: "fill" },
    ],
  },
};

const ORDER: readonly HomeNavDestination[] = ["home", "friends", "history", "store"];

export interface HomeNavRackProps {
  active?: HomeNavDestination | null;
  friendsBadge?: number | string;
  onNavigate: (destination: HomeNavDestination) => void;
  onLongPress?: (destination: HomeNavDestination) => void;
}

/** Each stroke goes under its own fill: react-native-svg has no `paint-order`. */
function TabIcon({ destination, selected, size }: { destination: HomeNavDestination; selected: boolean; size: number }) {
  const { shapes, lines = [] } = TABS[destination];
  const tones = selected ? { fill: INK, edge: "#ffeb9c", detail: GOLD } : { fill: CREAM, edge: INK, detail: INK };
  return (
    <Svg width={size} height={size} viewBox="-1 -1 26 26">
      {shapes.map((d) => (
        <Fragment key={d}>
          <Path d={d} fill={tones.edge} stroke={tones.edge} strokeWidth={3.4} strokeLinejoin="round" />
          <Path d={d} fill={tones.fill} />
        </Fragment>
      ))}
      {lines.map(({ d, width, tone }) => (
        <Path key={tone} d={d} fill="none" stroke={tones[tone]} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </Svg>
  );
}

/** A slanted tab `width` by `height` standing on its lip, with its top edge `lift` above the row. */
function Plate({ width, height, lift = 0, tone, focused }: {
  width: number;
  height: number;
  lift?: number;
  tone: typeof IDLE;
  focused: boolean;
}) {
  const top = 1 - lift;
  const foot = height - 8;
  const lean = (y: number) => (height / 2 - y) * Math.tan(Math.PI / 20);
  const slab = (from: number, to: number, inset: number) =>
    `M${inset + lean(from)} ${from}H${width - inset + lean(from)}L${width - inset + lean(to)} ${to}H${inset + lean(to)}Z`;
  const [faceTop, faceFoot] = [top + 4, foot - 4];
  const shine = (y: number) => width * 0.66 + (height / 2 - y) * 0.47;
  return (
    <Svg width={width + BLEED * 2} height={height + lift} viewBox={`${-BLEED} ${-lift} ${width + BLEED * 2} ${height + lift}`}>
      <Path d={slab(top + 2, foot + 5, 2)} fill={INK} stroke={INK} strokeWidth={4} strokeLinejoin="round" />
      <Path d={slab(foot, foot + 2, 2)} fill={tone.lip} stroke={tone.lip} strokeWidth={4} strokeLinejoin="round" />
      <Path d={slab(top + 2, foot - 2, 2)} fill={INK} stroke={INK} strokeWidth={4} strokeLinejoin="round" />
      <Path d={slab(faceTop, faceFoot, 4)} fill={tone.face} />
      <Path
        d={`M${shine(faceTop)} ${faceTop}H${width - 4 + lean(faceTop)}L${width - 4 + lean(faceFoot)} ${faceFoot}H${shine(faceFoot)}Z`}
        fill={tone.shine}
      />
      <Path d={slab(faceTop, faceTop + 3, 4)} fill={tone.top} />
      <Path d={slab(faceFoot - 3, faceFoot, 4)} fill={tone.foot} />
      {focused ? <Path d={slab(top + 3, foot - 3, 3)} fill="none" stroke="#ffffff" strokeWidth={3} strokeLinejoin="round" /> : null}
    </Svg>
  );
}

interface TabProps {
  destination: HomeNavDestination;
  selected: boolean;
  disabled: boolean;
  badge?: number | string;
  width: number;
  height: number;
  onPress: () => void;
  onLongPress: () => void;
}

function Tab({ destination, selected, disabled, badge, width, height, onPress, onLongPress }: TabProps) {
  const [focused, setFocused] = useState(false);
  const reduced = useReduceMotion();
  const rise = useSharedValue(selected ? 1 : 0);
  useEffect(() => {
    rise.value = withTiming(selected ? 1 : 0, { duration: reduced ? 0 : 170, easing: Easing.bezier(0.2, 0.85, 0.25, 1.18) });
  }, [selected, reduced, rise]);
  // The gold tab grows from its foot, starting at an idle tab's height.
  const idle = (height - 9) / (height - 9 + LIFT);
  const gold = useAnimatedStyle(() => ({ opacity: rise.value, transform: [{ scaleY: idle + (1 - idle) * rise.value }] }));
  const lifted = useAnimatedStyle(() => ({ transform: [{ translateY: -5 * rise.value }] }));
  const { label } = TABS[destination];
  const wide = width > 120;
  const short = height < 68;
  const testID = `tab-${destination}`;
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={disabled ? `${label}, coming soon` : label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      testID={testID}
      id={webTestID(testID)}
      onPress={onPress}
      onLongPress={onLongPress}
      // A browser also focuses what a pointer presses; only the keyboard needs the ring.
      onFocus={(event) => setFocused(Platform.OS !== "web" || (event.target as unknown as Element).matches(":focus-visible"))}
      onBlur={() => setFocused(false)}
      style={({ pressed }) => [styles.tab, { width, height }, selected && styles.selected, pressed && styles.pressed]}
    >
      <View pointerEvents="none" style={styles.plate}>
        <Plate width={width} height={height} tone={IDLE} focused={focused && !selected} />
      </View>
      <Animated.View pointerEvents="none" style={[styles.plate, { top: -LIFT, transformOrigin: [width / 2 + BLEED, height - 8 + LIFT, 0] }, gold]}>
        <Plate width={width} height={height} lift={LIFT} tone={SELECTED} focused={focused && selected} />
      </Animated.View>
      <Animated.View pointerEvents="none" style={[styles.content, wide && styles.contentWide, short && styles.contentShort, disabled && styles.disabled, lifted]}>
        <View>
          <TabIcon destination={destination} selected={selected} size={wide ? 30 : short ? 21 : 25} />
          {badge == null ? null : <View style={[styles.badge, wide && styles.badgeWide]}><Text style={styles.badgeText}>{badge}</Text></View>}
        </View>
        <Text
          maxFontSizeMultiplier={1.2}
          numberOfLines={1}
          style={[styles.label, { fontSize: wide ? (short ? 15 : 17) : short ? 11 : 12 }, selected ? styles.selectedLabel : styles.idleLabel]}
        >
          {label.toUpperCase()}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

export function HomeNavRack({ active = null, friendsBadge, onNavigate, onLongPress }: HomeNavRackProps) {
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const storeEnabled = coinStoreEnabled();
  const k = homeNavScale(window);
  // A short window has shorter tabs; a large one zooms the whole row, on the web.
  const zoom = Platform.OS === "web" ? Math.max(k, 1) : 1;
  const left = Math.max(16, insets.left);
  const right = Math.max(16, insets.right);
  // A desktop's rack would spread four tabs over the whole width; they gather in the middle.
  const width = Math.min(180, (window.width - left - right) / zoom / ORDER.length);
  const height = (HOME_NAV_RACK_HEIGHT * k) / zoom - RIM;

  return (
    <View style={[styles.rack, { height: HOME_NAV_RACK_HEIGHT * k + homeNavBottomInset(insets.bottom) }]} testID="home-nav-rack">
      <LinearGradient colors={["#4c2458", "#24102f"]} locations={[0, 0.88]} style={[StyleSheet.absoluteFill, styles.tray]} />
      <View style={[StyleSheet.absoluteFill, styles.tray, styles.rim]} />
      <View style={[styles.tabs, { left: left / zoom, right: right / zoom }, zoomStyle(zoom)]}>
        {ORDER.map((destination) => (
          <Tab
            key={destination}
            destination={destination}
            selected={active === destination}
            disabled={destination === "store" && !storeEnabled}
            badge={destination === "friends" ? friendsBadge : undefined}
            width={width}
            height={height}
            onPress={() => onNavigate(destination)}
            onLongPress={() => onLongPress?.(destination)}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  rack: { position: "absolute", bottom: 0, left: 0, right: 0, zIndex: 2 },
  tray: { borderTopLeftRadius: 14, borderTopRightRadius: 14 },
  rim: { borderTopWidth: RIM, borderColor: INK, boxShadow: "inset 0px 2px 0px #9951a6, inset 0px 6px 0px #351940" },
  tabs: { position: "absolute", top: RIM, flexDirection: "row", justifyContent: "center" },
  tab: { alignItems: "center", justifyContent: "center", ...Platform.select({ web: { outlineStyle: "none" as "solid" } }) },
  selected: { zIndex: 1 },
  pressed: { transform: [{ translateY: 4 }], opacity: 0.8 },
  plate: { position: "absolute", top: 0, left: -BLEED },
  content: { alignItems: "center", gap: 5, marginBottom: 6 },
  contentShort: { gap: 3 },
  contentWide: { flexDirection: "row", gap: 10 },
  disabled: { opacity: 0.5 },
  label: { fontFamily: fonts.arcade, letterSpacing: 0.24 },
  idleLabel: { color: CREAM, textShadowColor: INK, textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 1 },
  selectedLabel: { color: INK },
  badge: { position: "absolute", top: -8, right: -12, minWidth: 20, height: 20, paddingHorizontal: 4, borderRadius: 10, backgroundColor: "#f4c75d", borderWidth: 1, borderColor: "#704015", alignItems: "center", justifyContent: "center" },
  // Off the icon's other side, since the label sits beside it.
  badgeWide: { right: 20 },
  badgeText: { fontFamily: fonts.arcade, fontSize: 12, color: "#302315" },
});
