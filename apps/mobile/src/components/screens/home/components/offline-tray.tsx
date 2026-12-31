import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";

import { focusLedgerElement } from "@/components/screens/history/ledger/focus-ledger-element";
import { fonts } from "@/constants/theme";
import { readOfflineSkin, saveOfflineSkin, TABLE_SKINS, type TableSkin } from "@/features/table/table-preferences";
import { readItem, writeItem } from "@/lib/storage/claim-store";
import { formatCoins } from "@/lib/ui/format";
import { webTestID } from "@/lib/ui/web-id";

import { ModeVariants, type ModeVariant } from "./mode-variants";
import { BetweenHands, carryChipsOf, StartingChips, startingChipsOf } from "./starting-chips";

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

const MODE_KEY = "offline-mode";
const CHIPS_KEY = "offline-starting-chips";
const CARRY_KEY = "offline-chips-between-hands";

interface SkinProps {
  enabled: boolean;
  onEnable: () => void;
}

const SKIN_ROWS = [TABLE_SKINS.slice(0, 3), TABLE_SKINS.slice(3)];
const SHORT_NAMES: Partial<Record<TableSkin, string>> = {
  "winter-pop-up-book": "Winter Book",
  "lily-pad-lounge": "Lily Pad",
};

function TableSkins({ enabled, onEnable, compact }: SkinProps & { compact: boolean }) {
  const [selected, setSelected] = useState(readOfflineSkin);
  if (!enabled) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Enable 3D tables for practice and online games"
        onPress={onEnable}
        style={styles.skinHeading}
        testID="offline-enable-3d"
      >
        <Text style={styles.label}>TABLE SKIN</Text>
        <Text style={styles.enable}>Enable 3D tables</Text>
      </Pressable>
    );
  }
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Table skin" style={styles.skins}>
      {!compact && <Text style={styles.label}>TABLE SKIN</Text>}
      {(compact ? [TABLE_SKINS] : SKIN_ROWS).map((row) => (
        <View key={row[0].id} style={[styles.grid, compact && styles.compactGrid]}>
          {row.map(({ id, name, preview }) => {
            const checked = selected === id;
            return (
              <Pressable
                key={id}
                accessibilityLabel={name}
                accessibilityRole="radio"
                accessibilityState={{ checked }}
                aria-checked={checked}
                id={webTestID(`offline-skin-${id}`)}
                testID={`offline-skin-${id}`}
                onPress={() => {
                  setSelected(id);
                  saveOfflineSkin(id);
                }}
                style={({ pressed }) => [
                  styles.skin,
                  compact && styles.smallSkin,
                  checked && styles.chosen,
                  pressed && styles.pressed,
                ]}
              >
                <Image source={preview} accessible={false} style={StyleSheet.absoluteFill} />
                <LinearGradient
                  colors={["transparent", "rgba(5, 8, 14, 0.95)"]}
                  style={[styles.caption, compact && styles.smallCaption]}
                >
                  <Text style={[styles.skinName, compact && styles.smallLabel]}>
                    {SHORT_NAMES[id] ?? name}
                  </Text>
                </LinearGradient>
                {checked ? (
                  <Text accessible={false} allowFontScaling={false} style={styles.check}>
                    ✓
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

export type PracticeOptions = { powers?: "wild"; chips: number; carry?: "1" };

interface Props extends SkinProps {
  onDeal: (options: PracticeOptions) => void;
  onClose: () => void;
  height: number;
  columns: boolean;
  active: boolean;
}

/** The title, free practice message and Deal stay in reach while the settings scroll. */
export function OfflineTray({ onDeal, onClose, height, columns, enabled, onEnable, active }: Props) {
  const variants = OFFLINE_VARIANTS;
  const [selected, setSelected] = useState(
    () => variants.find((variant) => variant.key === readItem(MODE_KEY)) ?? variants[0],
  );
  const [chips, setChips] = useState(() => startingChipsOf(readItem(CHIPS_KEY)));
  const [carry, setCarry] = useState(() => carryChipsOf(readItem(CARRY_KEY)));

  const { fontScale } = useWindowDimensions();
  const short = height < 452 || fontScale > 1.15;
  const inline = height < 275 && fontScale > 1.15;
  const note = (
    <Text
      style={styles.note}
      testID="offline-deal-note"
    >{`Everyone gets ${formatCoins(chips)} practice chips${carry ? "" : " every hand"}. Your coins stay in your wallet.`}</Text>
  );
  const betweenHands = (
    <BetweenHands
      carry={carry}
      onCarry={(next) => {
        setCarry(next);
        writeItem(CARRY_KEY, next ? "carry" : "reset");
      }}
    />
  );
  return (
    <View style={[styles.tray, short && styles.short, columns && styles.landscape]} testID="offline-tray">
      <View style={styles.heading}>
        <View style={[styles.copy, inline && styles.row]}>
          <Text accessibilityRole="header" style={styles.title}>
            OFFLINE
          </Text>
          <Text style={styles.subline}>
            {inline ? "Free practice chips" : "Free practice chips · your coins are safe"}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close offline modes"
          onPress={onClose}
          testID="offline-close"
          id={webTestID("offline-close")}
          style={styles.close}
          ref={active ? focusClose : undefined}
        >
          <Text allowFontScaling={false} style={styles.closeText}>
            ×
          </Text>
        </Pressable>
      </View>
      <ScrollView
        bounces={false}
        persistentScrollbar
        indicatorStyle="white"
        contentContainerStyle={[styles.options, columns && styles.compactOptions]}
      >
        <View style={columns ? styles.row : styles.stack}>
          <View style={columns && styles.column}>
            <ModeVariants
              compact={columns}
              variants={variants}
              selectedKey={selected.key}
              onSelect={(variant) => {
                setSelected(variant);
                writeItem(MODE_KEY, variant.key);
              }}
            />
          </View>
          <View style={columns && styles.wideColumn}>
            <StartingChips
              compact={columns}
              selected={chips}
              onSelect={(next) => {
                setChips(next);
                writeItem(CHIPS_KEY, String(next));
              }}
            />
          </View>
        </View>
        {!columns && betweenHands}
        <TableSkins compact={columns} enabled={enabled} onEnable={onEnable} />
        {short ? note : null}
      </ScrollView>
      <View style={columns && styles.row}>
        {columns && <View style={styles.column}>{betweenHands}</View>}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Deal. Free practice game, your coins are not used."
          onPress={() => onDeal({ ...selected.params, chips, ...(carry ? { carry: "1" } : {}) })}
          testID="offline-deal"
          id={webTestID("offline-deal")}
          style={({ pressed }) => [styles.deal, columns && styles.wideColumn, pressed && styles.pressed]}
        >
          <View style={[styles.dealFace, columns && styles.tightDeal]}>
            <Text style={styles.dealText}>DEAL</Text>
            <View style={styles.free}>
              <Text style={styles.freeText}>FREE</Text>
            </View>
          </View>
        </Pressable>
      </View>
      {short ? null : note}
    </View>
  );
}

function focusClose(button: View | null) {
  if (button) focusLedgerElement(button);
}

const styles = StyleSheet.create({
  tray: {
    flex: 1,
    gap: 6,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: "#D99A3C",
    backgroundColor: "#170D2B",
    paddingHorizontal: 14,
    paddingVertical: 9,
    boxShadow: "0 6px 0 #100820, 0 12px 24px #10042088",
  },
  short: { paddingVertical: 6, gap: 4 },
  landscape: { paddingHorizontal: 8, paddingVertical: 3, gap: 3 },
  stack: { gap: 7 },
  row: { flexDirection: "row", alignItems: "stretch", gap: 8 },
  column: { flex: 1, justifyContent: "center" },
  wideColumn: { flex: 1.08, justifyContent: "center" },
  compactOptions: { gap: 4, paddingVertical: 1 },
  heading: { flexDirection: "row", alignItems: "center", gap: 4 },
  copy: { flex: 1 },
  title: { fontFamily: fonts.arcade, fontSize: 24, color: "#fff3cf" },
  subline: {
    flexShrink: 1,
    alignSelf: "flex-start",
    fontFamily: fonts.rubikMedium,
    fontSize: 12,
    lineHeight: 16,
    color: "#ded1ed",
  },
  close: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#8768a1",
    borderRadius: 22,
  },
  closeText: { color: "#fff3cf", fontSize: 27, lineHeight: 31 },
  options: { gap: 7, paddingVertical: 3, paddingHorizontal: 2, flexGrow: 1, justifyContent: "space-evenly" },

  skins: { gap: 6 },
  skinHeading: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 44 },
  label: { fontFamily: fonts.rubikSemiBold, fontSize: 12, color: "#f0bd5a", letterSpacing: 1.4 },
  enable: { color: "#ffd877", fontFamily: fonts.rubikSemiBold, fontSize: 14 },
  grid: { flexDirection: "row", gap: 6 },
  compactGrid: { gap: 4 },
  smallSkin: { minHeight: 44 },
  smallLabel: { fontSize: 12, lineHeight: 13, letterSpacing: -0.3 },
  skin: {
    flex: 1,
    minWidth: 0,
    minHeight: 49,
    borderWidth: 2,
    borderColor: "#483558",
    borderRadius: 10,
    overflow: "hidden",
    justifyContent: "flex-end",
  },
  chosen: { borderColor: "#ffd877" },
  smallCaption: { paddingHorizontal: 0, paddingTop: 11, paddingBottom: 2 },
  caption: { paddingHorizontal: 2, paddingTop: 13, paddingBottom: 3 },
  skinName: { fontFamily: fonts.arcade, fontSize: 13, lineHeight: 15, textAlign: "center", color: "#fff4d6" },
  check: {
    position: "absolute",
    right: 3,
    top: 3,
    width: 19,
    height: 19,
    lineHeight: 19,
    textAlign: "center",
    fontSize: 14,
    borderRadius: 10,
    backgroundColor: "#ffd877",
    color: "#253429",
  },
  deal: { borderRadius: 12, overflow: "hidden", borderBottomWidth: 5, borderBottomColor: "#9a5f1c" },
  dealFace: {
    backgroundColor: "#F0BD5A",
    minHeight: 47,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: 8,
  },
  tightDeal: { minHeight: 40 },
  dealText: { fontFamily: fonts.arcade, fontSize: 21, color: "#3a2210", textAlign: "center" },
  free: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 2, backgroundColor: "#170D2B" },
  freeText: { fontFamily: fonts.arcade, fontSize: 15, color: "#fff3cf" },
  note: {
    fontFamily: fonts.rubikMedium,
    fontSize: 12,
    lineHeight: 16,
    color: "#ded1ed",
    textAlign: "center",
  },
  pressed: { opacity: 0.85, transform: [{ translateY: 2 }] },
});
