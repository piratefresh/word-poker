import { useFocusEffect } from "expo-router";
import { useCallback, useRef } from "react";
import type { View } from "react-native";

import { closeOnEscape } from "../dialog-escape";

/** The ref for the desktop dialog. Focuses the selected tab on opening, closes on Escape, and hands the focus back. */
export function useDialogFocus(onClose: () => void) {
  const dialog = useRef<View>(null);
  useFocusEffect(useCallback(() => {
    if (!(dialog.current instanceof HTMLElement)) return;
    const origin = document.activeElement;
    dialog.current.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus({ preventScroll: true });
    const dismiss = (event: KeyboardEvent) => closeOnEscape(event, document, onClose);
    document.addEventListener("keydown", dismiss);
    return () => {
      document.removeEventListener("keydown", dismiss);
      if (origin instanceof HTMLElement && origin.isConnected && document.activeElement === document.body) {
        origin.focus({ preventScroll: true });
      }
    };
  }, [onClose]));
  return dialog;
}
