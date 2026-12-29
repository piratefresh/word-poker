import { useRef } from "react";
import type { View } from "react-native";

/** The ref for the desktop dialog. Only a browser moves focus into it and closes it on Escape. */
export function useDialogFocus(_onClose: () => void) {
  return useRef<View>(null);
}
