import { useNavigation } from "expo-router";
import { useLayoutEffect } from "react";

type Stack = {
  setOptions: (options: { orientation: "default" | "portrait" }) => void;
  addListener: (
    event: "transitionEnd",
    callback: (event: { data: { closing: boolean } }) => void,
  ) => () => void;
};

/** The street stays portrait. Solo can rotate, including on the way to the table.
 * Blur precedes the native page swap, so leave the landed tile up until the tabs disappear. */
export function useSoloNavigation(onCovered: () => void) {
  const stack = useNavigation<Stack>("/");
  useLayoutEffect(() => {
    stack.setOptions({ orientation: "default" });
    const remove = stack.addListener("transitionEnd", ({ data }) => {
      if (data.closing) onCovered();
    });
    return () => {
      remove();
      stack.setOptions({ orientation: "portrait" });
    };
  }, [stack, onCovered]);
  // Native pressables provide their own selection behavior.
  return {};
}
