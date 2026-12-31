import { useNavigation } from "expo-router";
import { useLayoutEffect } from "react";

type Stack = {
  setOptions: (options: { orientation: "default" | "portrait" }) => void;
  addListener(event: "focus", callback: () => void): () => void;
  addListener(
    event: "transitionEnd",
    callback: (event: { data: { closing: boolean } }) => void,
  ): () => void;
};

/** The street stays portrait. Solo can rotate, including on the way to the table.
 * Blur precedes the native page swap, so leave the landed tile up until the tabs disappear. */
export function useSoloNavigation(onCovered: () => void) {
  const stack = useNavigation<Stack>("/");
  useLayoutEffect(() => {
    stack.setOptions({ orientation: "default" });
    let covered = false;
    const remove = stack.addListener("transitionEnd", ({ data }) => {
      if (data.closing) {
        covered = true;
        onCovered();
      }
    });
    return () => {
      remove();
      // On Android the outgoing screen can still set the activity's orientation
      // after the table takes focus. Restore the street's lock when it returns.
      const lock = () => stack.setOptions({ orientation: "portrait" });
      if (!covered) return lock();
      const unsubscribe = stack.addListener("focus", () => {
        unsubscribe();
        lock();
      });
    };
  }, [stack, onCovered]);
  // Native pressables provide their own selection behavior.
  return {};
}
