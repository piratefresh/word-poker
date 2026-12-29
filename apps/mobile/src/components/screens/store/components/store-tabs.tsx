/**
 * store-tabs.tsx — the COINS / TILES tab list on the vending machine's glass (STO-1357).
 *
 * One tab stop: the arrows, Home and End move between the tabs, and each names the panel below.
 */

import { LinearGradient } from "expo-linear-gradient";
import { useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Ellipse, G, Path, Rect } from "react-native-svg";

import { fonts, ledger } from "@/constants/theme";

import { STORE } from "./store-art";

export type StoreTab = "coins" | "tiles";

export const STORE_PANEL_ID = "store-panel";
export const storeTabId = (tab: StoreTab) => `store-tab-${tab}`;

const TABS: readonly StoreTab[] = ["coins", "tiles"];
const CLEAR = ["transparent", "transparent"] as const;

/** The tab a key moves to from `tab`, or `null` for any other key. */
export function tabForKey(tab: StoreTab, key: string): StoreTab | null {
  const index = TABS.indexOf(tab);
  if (key === "ArrowRight") return TABS[(index + 1) % TABS.length];
  if (key === "ArrowLeft") return TABS[(index + TABS.length - 1) % TABS.length];
  if (key === "Home") return TABS[0];
  if (key === "End") return TABS[TABS.length - 1];
  return null;
}

function TabIcon({ tab, color }: { tab: StoreTab; color: string }) {
  return (
    <Svg height={20} viewBox="0 0 24 24" width={20}>
      {tab === "coins" ? (
        <>
          <G fill="none" stroke={color} strokeWidth={2}>
            <Ellipse cx={9} cy={6} rx={7} ry={3.3} />
            <Path d="M2 6v9c0 2 3.8 3.4 6 3.4M16 6v2.5M2 10.6c0 1.7 3 3.1 6 3.1" />
            <Circle cx={16} cy={15.5} r={5.9} />
          </G>
          <Path d="M16 12.4 18.3 15.5 16 18.5 13.7 15.5Z" fill={color} />
        </>
      ) : (
        <G fill="none" stroke={color} strokeLinejoin="round" strokeWidth={2.2}>
          <Rect height={18.5} rx={3.5} width={17.5} x={3} y={2.7} />
          <Path d="m7.4 16 4.4-9 4.3 9m-7.4-3h6" />
        </G>
      )}
    </Svg>
  );
}

export function StoreTabs({ tab, showIcons, onChange }: { tab: StoreTab; showIcons: boolean; onChange: (tab: StoreTab) => void }) {
  const refs = useRef<Partial<Record<StoreTab, View | null>>>({});
  const [focused, setFocused] = useState<StoreTab | null>(null);

  const onKeyDown = (event: { key: string; preventDefault: () => void }) => {
    const next = tabForKey(tab, event.key);
    // Switching from mouse to keyboard on the same tab fires no new focus event.
    setFocused(next ?? tab);
    if (next === null) return;
    event.preventDefault();
    onChange(next);
    refs.current[next]?.focus();
  };

  return (
    <View accessibilityLabel="Store" accessibilityRole="tablist" style={styles.switch}>
      {TABS.map((key) => {
        const selected = tab === key;
        const color = selected ? STORE.darkInk : STORE.tagEdge;
        // React Native's types leave out what only a browser reads.
        const web = Platform.OS === "web" ? { "aria-controls": STORE_PANEL_ID, onKeyDown, tabIndex: selected ? (0 as const) : (-1 as const) } : null;

        return (
          <Pressable
            {...web}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            aria-selected={selected}
            id={storeTabId(key)}
            key={key}
            onBlur={() => setFocused(null)}
            // A browser also focuses what a pointer presses; only the keyboard needs the ring.
            onFocus={(event) => setFocused(Platform.OS !== "web" || (event.target as unknown as Element).matches(":focus-visible") ? key : null)}
            onPress={() => onChange(key)}
            ref={(node) => {
              refs.current[key] = node;
            }}
            style={styles.cell}
            testID={storeTabId(key)}
          >
            <LinearGradient colors={selected ? ledger.goldButton : CLEAR} style={[styles.tab, selected && styles.tabOn, focused === key && styles.tabFocused]}>
              {showIcons ? <TabIcon color={color} tab={key} /> : null}
              <Text adjustsFontSizeToFit maxFontSizeMultiplier={1.6} numberOfLines={1} style={[styles.label, { color }]}>{key.toUpperCase()}</Text>
            </LinearGradient>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  switch: {
    backgroundColor: "rgba(12, 7, 30, 0.85)",
    borderColor: "rgba(224, 151, 74, 0.6)",
    borderRadius: 14,
    borderWidth: 2,
    flexDirection: "row",
    gap: 4,
    paddingHorizontal: 3,
  },
  // The whole cell takes the touch; the gold face sits 3 inside it.
  cell: { flex: 1, minHeight: 50, paddingVertical: 3, ...Platform.select({ web: { outlineStyle: "none" as "solid" } }) },
  tab: { alignItems: "center", borderColor: "transparent", borderRadius: 10, borderWidth: 2, flex: 1, flexDirection: "row", gap: 7, justifyContent: "center" },
  tabOn: { boxShadow: "0px 2px 0px #9a5f1c" },
  tabFocused: { borderColor: "#ffffff" },
  label: { fontFamily: fonts.arcade, fontSize: 17, letterSpacing: 0.8 },
});
