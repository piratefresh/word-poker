import type { JSX } from "react";
import { StyleSheet, View } from "react-native";

import { CoachHand } from "@/components/ui/coach";
import { useWordBuilderScope, type StripGeometry } from "@/components/word-builder";
import { idsOf, move } from "@/components/word-builder/strip";
import { palette } from "@/constants/theme";
import type { LessonHint } from "@/features/tutorial/use-lesson-hint";
import { nextWarmUpMove } from "@/features/warm-up/warm-up";

/** The two spoken cues shared by sign-up and the tutorial's practice rack. */
export const WARM_UP_VOICE = {
  tap: require("../../../../assets/sounds/coach/warm-up-tap.mp3"),
  order: require("../../../../assets/sounds/coach/warm-up-order.mp3"),
} satisfies Record<string, number>;

/** The hand, spoken hint and tap alternative all use the player's current arrangement. */
export function useRackHint(word: string) {
  const { strip, held, reorder } = useWordBuilderScope();
  const next = nextWarmUpMove(
    strip.map((entry) => ({ letter: entry.tile.letter, held: held.has(entry.tile.id) })),
    word,
  );
  if (!next) return null;
  const entry = strip[next.kind === "tap" ? next.at : next.from];
  const { id, letter } = entry.tile;
  if (next.kind === "tap") {
    return {
      next,
      instruction: held.has(id)
        ? `Tap ${letter} again to take it out.`
        : `Tap the ${letter} in slot ${next.at + 1} to add it.`,
    };
  }
  return {
    next,
    instruction: `Drag ${letter} from slot ${next.from + 1} to slot ${next.to + 1}.`,
    label: `Move ${letter} to slot ${next.to + 1}`,
    arrange: () => reorder(idsOf(move(strip, next.from, next.to))),
  };
}

/**
 * The warm-up's pointer, drawn in the strip's own places (STO-1208): the coach's hand taps the
 * next tile the word still needs, then, once every tile is in, drags the first one out of order
 * into place — the gesture shown on the player's own rack, with the player's own word. Gone once
 * it spells.
 */
export function FingerHint({ geometry, word, level = "demonstrate" }: {
  geometry: StripGeometry;
  word: string;
  level?: LessonHint;
}): JSX.Element | null {
  const move = useRackHint(word)?.next;
  if (!move || level === "prompt") return null;
  const { rack, step } = geometry;
  const index = move.kind === "tap" ? move.at : move.from;
  // The fingertip touches the tile low, so the letter it points at still reads.
  const at = (place: number) => ({ x: place * step + rack.itemWidth / 2, y: rack.itemHeight * 0.78 });
  return (
    <>
      <View
        style={[styles.ring, { left: index * step - 2, width: rack.itemWidth + 4, height: rack.itemHeight + 4 }]}
        testID="tutorial-tile-highlight"
      />
      {level !== "highlight" ? (
        <CoachHand from={at(index)} key={index} to={move.kind === "drag" ? at(move.to) : undefined} />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  ring: {
    position: "absolute",
    top: -2,
    borderWidth: 2,
    borderColor: palette.gold200,
    borderRadius: 9,
    boxShadow: "0 0 10px #ffc640",
  },
});
