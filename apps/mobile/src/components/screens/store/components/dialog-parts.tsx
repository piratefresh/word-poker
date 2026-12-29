/** dialog-parts.tsx — what the desktop Store and its checkout dialog share. */

import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";

import { webTestID } from "@/lib/ui/web-id";

import { STORE } from "./store-art";

interface DialogScrimProps {
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  testID: string;
}

/** A Pressable gets a tabIndex even when hidden, and checkout should focus Cancel first. */
export function DialogScrim({ onPress, style, testID }: DialogScrimProps) {
  // React Native's types leave out what only a browser reads.
  return <View {...{ onClick: onPress }} style={[StyleSheet.absoluteFill, style]} testID={testID} />;
}

interface DialogCloseProps {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID: string;
}

/** Goes first in its dialog, so checkout's focus loop skips the decorative tiles. */
export function DialogClose({ label, onPress, disabled, style, testID }: DialogCloseProps) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      disabled={disabled}
      id={webTestID(testID)}
      onPress={onPress}
      style={({ pressed }) => [styles.close, style, (pressed || disabled) && styles.pressed]}
      testID={testID}
    >
      <Svg height={22} width={22} viewBox="0 0 24 24">
        <Path d="M5 5 19 19M19 5 5 19" stroke={STORE.cream} strokeLinecap="round" strokeWidth={3} />
      </Svg>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  close: {
    alignItems: "center",
    backgroundColor: STORE.navy,
    borderColor: STORE.gold,
    borderRadius: 24,
    borderWidth: 2,
    height: 48,
    justifyContent: "center",
    position: "absolute",
    right: 14,
    top: 14,
    width: 48,
    zIndex: 1,
  },
  pressed: { opacity: 0.65 },
});
