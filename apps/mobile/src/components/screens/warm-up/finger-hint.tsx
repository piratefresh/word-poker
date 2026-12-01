import type { JSX } from "react";

import { CoachHand } from "@/components/ui/coach";
import { useWordBuilderScope, type StripGeometry } from "@/components/word-builder";
import { nextWarmUpMove } from "@/features/warm-up/warm-up";

/**
 * The warm-up's pointer, drawn in the strip's own places (STO-1208): the coach's hand taps the
 * next tile the word still needs, then, once every tile is in, drags the first one out of order
 * into place — the gesture shown on the player's own rack, with the player's own word. Gone once
 * it spells.
 */
export function FingerHint({ geometry, word }: { geometry: StripGeometry; word: string }): JSX.Element | null {
  const { strip, held } = useWordBuilderScope();
  const move = nextWarmUpMove(
    strip.map((entry) => ({ letter: entry.tile.letter, held: held.has(entry.tile.id) })),
    word,
  );
  if (move === null) return null;
  const { rack, step } = geometry;
  // The fingertip touches the tile low, so the letter it points at still reads.
  const at = (place: number) => ({ x: place * step + rack.itemWidth / 2, y: rack.itemHeight * 0.78 });
  return move.kind === "tap" ? (
    <CoachHand from={at(move.at)} key={`tap-${move.at}`} />
  ) : (
    <CoachHand from={at(move.from)} key={`drag-${move.from}-${move.to}`} to={at(move.to)} />
  );
}
