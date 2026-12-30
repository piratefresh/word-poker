import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";

import { fonts } from "@/constants/theme";
import { readOfflineSkin, saveOfflineSkin, TABLE_SKINS, useTablePreference } from "@/features/table/table-preferences";
import { readItem, writeItem } from "@/lib/storage/claim-store";
import { formatCoins } from "@/lib/ui/format";
import { webTestID } from "@/lib/ui/web-id";

import { ModeVariants, type ModeVariant } from "./mode-variants";
import { carryChipsOf, StartingChips, startingChipsOf } from "./starting-chips";
import { TrayFrame } from "./tray-frame";

const MODE_KEY = "offline-mode";
const CHIPS_KEY = "offline-starting-chips";
const CARRY_KEY = "offline-chips-between-hands";

function TableSkins() {
  const { width } = useWindowDimensions();
  const [enabled, setEnabled] = useTablePreference("table-3d");
  const [selected, setSelected] = useState(readOfflineSkin);
  if (!enabled) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Enable 3D tables for practice and online games"
        onPress={() => setEnabled(true)}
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
      <Text style={styles.label}>TABLE SKIN</Text>
      <View style={styles.grid}>
        {TABLE_SKINS.map(({ id, name, preview }) => {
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
                width >= 640 && styles.wideSkin,
                checked && styles.chosen,
                pressed && styles.pressed,
              ]}
            >
              <Image source={preview} accessible={false} style={StyleSheet.absoluteFill} />
              <LinearGradient colors={["transparent", "rgba(5, 8, 14, 0.95)"]} style={styles.caption}>
                <Text style={styles.skinName}>{id === "winter-pop-up-book" ? "Winter Book" : name}</Text>
              </LinearGradient>
              {checked ? <Text accessible={false} style={styles.check}>✓</Text> : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Lives inside the Home scene, leaving the header and native tab rack interactive. */
export function OfflineTray<V extends ModeVariant>({ variants, onDeal, onClose, maxHeight }: {
  variants: readonly [V, ...V[]];
  onDeal: (variant: V, startingChips: number, carry: boolean) => void;
  onClose: () => void;
  maxHeight: number;
}) {
  const [selected, setSelected] = useState(() =>
    variants.find((variant) => variant.key === readItem(MODE_KEY)) ?? variants[0],
  );
  const [chips, setChips] = useState(() => startingChipsOf(readItem(CHIPS_KEY)));
  const [carry, setCarry] = useState(() => carryChipsOf(readItem(CARRY_KEY)));

  return (
    <TrayFrame id="offline" title="OFFLINE" subline="Free practice chips · your coins are safe" closeLabel="Close offline modes" onClose={onClose} maxHeight={maxHeight}>
      <ModeVariants variants={variants} selectedKey={selected.key} onSelect={(variant) => {
        setSelected(variant);
        writeItem(MODE_KEY, variant.key);
      }} />
      <TableSkins />
      <StartingChips selected={chips} onSelect={(next) => {
        setChips(next);
        writeItem(CHIPS_KEY, String(next));
      }} carry={carry} onCarry={(next) => {
        setCarry(next);
        writeItem(CARRY_KEY, next ? "carry" : "reset");
      }} />
      <Pressable accessibilityRole="button" accessibilityLabel="Deal. Free practice game, your coins are not used." onPress={() => onDeal(selected, chips, carry)} testID="offline-deal" id={webTestID("offline-deal")} style={({ pressed }) => [styles.deal, pressed && styles.pressed]}>
        <LinearGradient colors={["#ffd877", "#e6a73e"]} style={styles.dealFace}>
          <Text style={styles.dealText}>DEAL</Text>
          <View style={styles.free}><Text style={styles.freeText}>FREE</Text></View>
        </LinearGradient>
      </Pressable>
      <Text style={styles.note} testID="offline-deal-note">{`Everyone gets ${formatCoins(chips)} practice chips${carry ? "" : " every hand"}. Your coins stay in your wallet.`}</Text>
    </TrayFrame>
  );
}

const styles = StyleSheet.create({
  skins: { gap: 6 },
  skinHeading: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 44 },
  label: { fontFamily: fonts.rubikSemiBold, fontSize: 12, color: "#d8ccaf", letterSpacing: 1.4 },
  enable: { color: "#ffd877", fontFamily: fonts.rubikSemiBold, fontSize: 14 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  skin: { flexBasis: "30%", flexGrow: 1, minHeight: 60, borderWidth: 2, borderColor: "#4f574b", borderRadius: 10, overflow: "hidden", justifyContent: "flex-end" },
  wideSkin: { flexBasis: "15%", minWidth: 80, aspectRatio: 1.75 },
  chosen: { borderColor: "#ffd877" },
  caption: { paddingHorizontal: 2, paddingTop: 13, paddingBottom: 3 },
  skinName: { fontFamily: fonts.arcade, fontSize: 13, lineHeight: 15, textAlign: "center", color: "#fff4d6" },
  check: { position: "absolute", right: 3, top: 3, width: 19, height: 19, lineHeight: 19, textAlign: "center", fontSize: 14, borderRadius: 10, backgroundColor: "#ffd877", color: "#253429" },
  deal: { borderRadius: 12, overflow: "hidden", borderBottomWidth: 5, borderBottomColor: "#9a5f1c" },
  dealFace: { minHeight: 56, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, paddingHorizontal: 8 },
  dealText: { fontFamily: fonts.arcade, fontSize: 21, color: "#3a2210", textAlign: "center" },
  free: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 2, backgroundColor: "#1f4a33" },
  freeText: { fontFamily: fonts.arcade, fontSize: 15, color: "#bff0c8" },
  note: { fontFamily: fonts.rubikMedium, fontSize: 13, lineHeight: 18, color: "#d8ccaf", textAlign: "center" },
  pressed: { opacity: 0.85, transform: [{ translateY: 2 }] },
});
