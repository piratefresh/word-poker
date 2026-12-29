import { useFocusEffect } from "expo-router";
import { useCallback, useRef, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { zoomStyle } from "@/components/screens/game/screen-scale";
import { webTestID } from "@/lib/ui/web-id";

import { STORE_CLOSE_SPACE, type Rect } from "../store-frame";
import { STORE } from "./store-art";

interface StoreDialogProps {
  children: ReactNode;
  title: string;
  onClose: () => void;
  scale: number;
  /** The cabinet stays in the tab scene. Checkout is centred in its own Modal. */
  bounds?: Rect;
  busy?: boolean;
}

/** Keep the rack and wallet available around the cabinet. The purchase Modal owns
 * its own focus trap, Escape key and focus restoration above this dialog. */
export function StoreDialog({ children, title, onClose, scale, bounds, busy }: StoreDialogProps) {
  const cabinet = bounds !== undefined;
  const id = cabinet ? "store" : "store-sheet";
  const frame = useRef<View>(null);
  useFocusEffect(useCallback(() => {
    if (!cabinet || typeof HTMLElement === "undefined" || !(frame.current instanceof HTMLElement)) return;
    const origin = document.activeElement;
    const dialog = frame.current;
    dialog.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus({ preventScroll: true });
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      // Claim and Equip replace the focused button, returning focus to the page.
      // Leave Escape to other popups, including account settings and checkout.
      if (event.target !== document.body && !(event.target instanceof Node && dialog.contains(event.target))) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      event.preventDefault();
      onClose();
    };
    document.addEventListener("keydown", dismiss);
    return () => {
      document.removeEventListener("keydown", dismiss);
      if (origin instanceof HTMLElement && origin.isConnected && document.activeElement === document.body) {
        origin.focus({ preventScroll: true });
      }
    };
  }, [cabinet, onClose]));

  return (
    <View style={[StyleSheet.absoluteFill, styles.overlay]}>
      {/* A Pressable gets a tabIndex even when hidden. The modal should focus Cancel first. */}
      <View
        {...{ onClick: busy ? undefined : onClose }}
        style={[StyleSheet.absoluteFill, !cabinet && styles.scrim]}
        testID={`${id}-scrim`}
      />
      <View
        accessibilityLabel={cabinet ? title : undefined}
        ref={frame}
        role={cabinet ? "dialog" : undefined}
        style={bounds ? [styles.cabinet, bounds] : [styles.checkout, zoomStyle(scale)]}
        testID={`${id}-dialog`}
      >
        {/* Keep the close control first so the modal's focus loop skips decorative tiles. */}
        <Pressable
          accessibilityLabel={cabinet ? "Close Store" : "Close purchase confirmation"}
          accessibilityRole="button"
          disabled={busy}
          id={webTestID(`${id}-close`)}
          onPress={onClose}
          style={({ pressed }) => [styles.close, cabinet && styles.cabinetClose, (pressed || busy) && styles.pressed]}
          testID={`${id}-close`}
        >
          <Svg height={22} width={22} viewBox="0 0 24 24">
            <Path d="M5 5 19 19M19 5 5 19" stroke={STORE.cream} strokeLinecap="round" strokeWidth={3} />
          </Svg>
        </Pressable>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { alignItems: "center", justifyContent: "center" },
  scrim: { backgroundColor: "rgba(9, 5, 26, 0.72)" },
  // The painted machine is the Store dialog. Only checkout draws a separate frame.
  cabinet: { position: "absolute" },
  cabinetClose: { right: -STORE_CLOSE_SPACE, top: 0 },
  checkout: {
    backgroundColor: "#120b2a",
    borderRadius: 24,
    boxShadow: `0px 0px 0px 2px ${STORE.gold}, 0px 5px 0px 2px ${STORE.lip}, 0px 24px 72px rgba(0,0,0,0.65)`,
    maxHeight: "90%",
    maxWidth: "92%",
    overflow: "hidden",
    width: 480,
  },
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
