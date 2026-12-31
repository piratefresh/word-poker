import { useFocusEffect } from "expo-router";
import { useCallback, type KeyboardEvent } from "react";

// Pressable handles Enter for every role, but only gives buttons Space by default.
// Keep arrow selection inside the current group, including the second row of skins.
function onKeyDown(event: KeyboardEvent) {
  const { target, key } = event;
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
  if (!(target instanceof HTMLElement) || !target.matches('[role="switch"], [role="radio"]')) return;
  if (key === " ") {
    event.preventDefault();
    if (!event.repeat) target.click();
    return;
  }
  const group = target.closest('[role="radiogroup"]');
  if (!group) return;
  const forward = key === "ArrowRight" || key === "ArrowDown";
  if (!forward && key !== "ArrowLeft" && key !== "ArrowUp") return;
  const options = Array.from(
    group.querySelectorAll<HTMLElement>('[role="radio"]:not([aria-disabled="true"])'),
  );
  const index = options.indexOf(target);
  if (index < 0) return;
  event.preventDefault();
  const next = options[(index + (forward ? 1 : -1) + options.length) % options.length];
  next.focus();
  next.click();
}

/** Web swaps pages on blur and has no native stack transition events. */
export function useSoloNavigation(onCovered: () => void) {
  useFocusEffect(useCallback(() => onCovered, [onCovered]));
  return { onKeyDown };
}
