import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { STORE_CLOSE_SPACE, type Rect } from "../store-frame";
import { DialogClose, DialogScrim } from "./dialog-parts";
import { useDialogFocus } from "./use-dialog-focus";

/** The painted machine as the desktop Store dialog. It stays in the tab scene, so the rack and
 * wallet keep working around it. */
export function StoreDialog({ children, bounds, onClose }: { children: ReactNode; bounds: Rect; onClose: () => void }) {
  const frame = useDialogFocus(onClose);

  return (
    <View style={StyleSheet.absoluteFill}>
      <DialogScrim onPress={onClose} testID="store-scrim" />
      <View accessibilityLabel="Store" ref={frame} role="dialog" style={[styles.cabinet, bounds]} testID="store-dialog">
        <DialogClose label="Close Store" onPress={onClose} style={styles.close} testID="store-close" />
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cabinet: { position: "absolute" },
  close: { right: -STORE_CLOSE_SPACE, top: 0 },
});
