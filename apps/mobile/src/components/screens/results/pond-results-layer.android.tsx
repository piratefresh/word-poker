import { type ModalProps, StyleSheet, View } from "react-native";

import { useTrayDismiss } from "@/components/screens/home/components/use-tray-dismiss";

// A separate Android dialog swaps windows after the game has hidden its
// controls, briefly exposing an empty pond. Swap both in the game's window.
export function PondResultsLayer({
  children, onRequestClose, testID,
}: ModalProps & { onRequestClose: () => void }) {
  useTrayDismiss(onRequestClose);
  return (
    <View accessibilityViewIsModal style={styles.layer} testID={testID}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFill, zIndex: 40 },
});
