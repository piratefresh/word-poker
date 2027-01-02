/** club-tabs.tsx — "Tiers / How to earn", pinned under the sign when only one list fits (STO-1384). */

import { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { fonts } from "@/constants/theme";

import { Brass, KeyFace } from "./brass";

export type ClubTab = "tiers" | "earn";

const TABS = [
  ["tiers", "TIERS"],
  ["earn", "HOW TO EARN"],
] as const;

export function ClubTabs({ onTab, scale, tab }: { onTab: (tab: ClubTab) => void; scale: number; tab: ClubTab }) {
  const buttons = useRef<Partial<Record<ClubTab, View | null>>>({});
  const [focused, setFocused] = useState<ClubTab | null>(null);

  /** Web's tablist keys. Native never sends them. */
  const onKeyDown = (event: { nativeEvent: { key: string }; preventDefault?: () => void }) => {
    if (event.nativeEvent.key !== "ArrowLeft" && event.nativeEvent.key !== "ArrowRight") return;
    event.preventDefault?.();
    const other = tab === "tiers" ? "earn" : "tiers";
    onTab(other);
    buttons.current[other]?.focus();
  };

  return (
    <Brass plaque style={styles.tabs}>
      <View accessibilityLabel="VIP Club" accessibilityRole="tablist" style={styles.row}>
        {TABS.map(([key, label]) => (
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === key }}
            aria-selected={tab === key}
            key={key}
            onBlur={() => setFocused(null)}
            onFocus={() => setFocused(key)}
            onPress={() => onTab(key)}
            ref={(node) => {
              buttons.current[key] = node;
            }}
            style={[styles.tab, focused === key && styles.focused]}
            testID={`vip-tab-${key}`}
            {...{ onKeyDown }}
          >
            {tab === key ? <KeyFace chosen /> : null}
            <Text maxFontSizeMultiplier={1.3} style={[styles.label, { fontSize: 16 * scale }, tab === key && styles.labelOn]}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </Brass>
  );
}

const styles = StyleSheet.create({
  tabs: { padding: 1 },
  row: { flexDirection: "row", gap: 4 },
  tab: { alignItems: "center", borderRadius: 10, flex: 1, justifyContent: "center", minHeight: 44 },
  focused: { outlineColor: "#8fd0ff", outlineOffset: -2, outlineStyle: "solid", outlineWidth: 3 },
  label: { color: "#ffd77a", fontFamily: fonts.arcade, letterSpacing: 0.6 },
  labelOn: { color: "#3a2210" },
});
