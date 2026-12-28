import { useFocusEffect } from "expo-router";
import { useCallback } from "react";

export function useTrayDismiss(onClose: () => void, enabled = true): void {
  useFocusEffect(useCallback(() => {
    // Swallowing Escape with nothing open would keep the account menu from closing.
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled, onClose]));
}
