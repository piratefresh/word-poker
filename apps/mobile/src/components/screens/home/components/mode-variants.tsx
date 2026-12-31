/** Equal-width, single-select mode cards in the Offline setup. */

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
  compact?: boolean;
};

export function ModeVariants<V extends ModeVariant>({
  variants,
  disabled = false,
  onSelect,
  selectedKey,
  compact,
}: ModeVariantsProps<V>) {
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel="Game mode"
      style={[styles.row, compact && styles.compact]}
    >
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
            <Text style={[styles.label, compact && styles.small, selected && styles.accent]}>
              {variant.label.toUpperCase()}
            </Text>
            <Text style={styles.description}>{variant.description}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 8 },
  compact: { flex: 1, gap: 4 },
  small: { fontSize: 15 },
  tile: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 11,
    borderWidth: 2,
    flex: 1,
    minWidth: 0,
    minHeight: 56,
    gap: 2,
    padding: 4,
  },
  selected: { backgroundColor: "#34202b", borderColor: "#f0bd5a" },
  plain: { backgroundColor: "#241637", borderColor: "#3a294c" },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.8, transform: [{ scale: 0.98 }] },
  accent: { color: "#ffd877" },
  label: { color: "#fff3cf", fontFamily: fonts.arcade, fontSize: 17, textAlign: "center" },
  description: { fontFamily: fonts.rubikMedium, fontSize: 12, color: "#ded1ed", textAlign: "center" },
});
