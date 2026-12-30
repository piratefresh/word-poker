/** Equal-width, single-select mode cards in the offline felt tray. */

import { Pressable, StyleSheet, Text, View } from "react-native";

import { fonts } from "@/constants/theme";
import { webTestID } from "@/lib/ui/web-id";

export type ModeVariant = {
  key: string;
  label: string;
  description: string;
  testID?: string;
};

type ModeVariantsProps<V extends ModeVariant> = {
  variants: readonly V[];
  disabled?: boolean;
  onSelect: (variant: V) => void;
  selectedKey: string;
};

const ART_SIZE = 34;

export function ModeVariants<V extends ModeVariant>({
  variants,
  disabled = false,
  onSelect,
  selectedKey,
}: ModeVariantsProps<V>) {
  return (
    <View style={styles.row}>
      {variants.map((variant) => {
        const selected = variant.key === selectedKey;
        return (
          <Pressable
            key={variant.key}
            accessibilityLabel={`${variant.label}: ${variant.description}`}
            accessibilityRole="radio"
            accessibilityState={{ disabled, checked: selected }}
            aria-checked={selected}
            disabled={disabled}
            id={webTestID(variant.testID)}
            onPress={() => onSelect(variant)}
            style={({ pressed }) => [
              styles.tile,
              selected ? styles.selected : styles.plain,
              pressed && styles.pressed,
              disabled && styles.disabled,
            ]}
            testID={variant.testID}
          >
            {selected ? <Text accessible={false} style={styles.check}>✓</Text> : null}
            <View style={styles.heading}>
              <View accessible={false} style={styles.art}>
                {variant.key === "wild" ? (
                  <>
                    <View style={[styles.letterTile, styles.wildTile]}><Text style={styles.letter}>W</Text></View>
                    <View style={styles.coin}><Text style={styles.spark}>✦</Text></View>
                  </>
                ) : (
                  <>
                    <View style={[styles.letterTile, styles.tileA]}><Text style={styles.letter}>A</Text></View>
                    <View style={[styles.letterTile, styles.tileB]}><Text style={styles.letter}>B</Text></View>
                  </>
                )}
              </View>
              <Text style={styles.label}>{variant.label.toUpperCase()}</Text>
            </View>
            <Text style={styles.description}>
              {variant.description}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { alignSelf: "stretch", flexDirection: "row", gap: 10 },
  tile: { alignItems: "center", justifyContent: "center", borderRadius: 12, borderWidth: 2, flex: 1, minWidth: 0, gap: 4, padding: 8 },
  plain: { backgroundColor: "rgba(0,0,0,0.2)", borderColor: "rgba(243,230,196,0.16)" },
  selected: { backgroundColor: "rgba(247,215,122,0.12)", borderColor: "#f7d77a" },
  check: { position: "absolute", top: 4, right: 4, width: 17, height: 17, borderRadius: 9, textAlign: "center", lineHeight: 17, fontSize: 13, color: "#253429", backgroundColor: "#f7d77a" },
  pressed: { opacity: 0.8, transform: [{ scale: 0.98 }] },
  disabled: { opacity: 0.55 },
  heading: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10 },
  art: { height: ART_SIZE, width: ART_SIZE },
  letterTile: { position: "absolute", width: 21, height: 27, borderRadius: 3, backgroundColor: "#f3e6c4", borderBottomWidth: 3, borderBottomColor: "#b87939", alignItems: "center", justifyContent: "center" },
  letter: { fontFamily: fonts.arcade, fontSize: 17, color: "#302b1c" },
  tileA: { left: 1, top: 6, transform: [{ rotate: "-10deg" }] },
  tileB: { left: 14, top: 3, transform: [{ rotate: "8deg" }] },
  wildTile: { left: 4, top: 3, backgroundColor: "#b3c29a", borderBottomColor: "#718361", transform: [{ rotate: "-7deg" }] },
  coin: { position: "absolute", right: 0, bottom: 0, width: 18, height: 18, borderRadius: 9, backgroundColor: "#f6cf67", borderBottomWidth: 2, borderBottomColor: "#a9772b", alignItems: "center", justifyContent: "center" },
  spark: { color: "#56401d", fontSize: 12 },
  label: { color: "#f7e7b5", fontFamily: fonts.arcade, fontSize: 16, flexShrink: 1, textAlign: "center" },
  description: { color: "#d8ccaf", fontFamily: fonts.rubikMedium, fontSize: 12, lineHeight: 16, textAlign: "center" },
});
