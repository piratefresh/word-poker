/**
 * warm-up.ts — the word builder warm-up a new player meets before the tutorial (STO-1208).
 *
 * The player types a word they like, then spells it from its own letters, shuffled, on the real
 * `WordBuilder`. Two of the letters are dealt as the seat's own tiles and the rest as the table's,
 * the way a hand splits them, so private and community tiles are met before the first hand.
 */

import type { Tile } from "@wordpoker/contracts";
import {
  COMMUNITY_TILE_COUNT,
  LETTER_VALUES,
  PRIVATE_TILES_PER_PLAYER,
  shuffle,
  type Dictionary,
  type Letter,
} from "@wordpoker/game-rules";

export const WARM_UP_MIN_LETTERS = 3;
/** A word the table can hold: two in hand and five on the board. */
export const WARM_UP_MAX_LETTERS = PRIVATE_TILES_PER_PLAYER + COMMUNITY_TILE_COUNT;

/** Shuffles to try before settling for one that still reads as the word (a word like "AAA"). */
const SHUFFLE_TRIES = 20;

/** Only the letters a tile can carry, upper-cased: what the word field keeps of a keystroke. */
export function warmUpLetters(typed: string): string {
  return typed.toUpperCase().replace(/[^A-Z]/g, "").slice(0, WARM_UP_MAX_LETTERS);
}

/** Why the word cannot be the warm-up's, or `null` when it can. */
export function warmUpWordError(word: string, dictionary: Dictionary): string | null {
  if (word.length < WARM_UP_MIN_LETTERS || word.length > WARM_UP_MAX_LETTERS) {
    return `Use ${WARM_UP_MIN_LETTERS} to ${WARM_UP_MAX_LETTERS} letters.`;
  }
  return dictionary.isWord(word) ? null : "Not in our dictionary, try another";
}

export interface WarmUpDeal {
  readonly privateTiles: readonly Tile[];
  readonly community: readonly Tile[];
}

/** The word's letters as tiles, shuffled out of order, split into the seat's two and the table's rest. */
export function dealWarmUp(word: string, rng: () => number): WarmUpDeal {
  const tiles: Tile[] = [...word].map((letter, index) => ({
    id: `warm-up-${index}`,
    letter,
    points: LETTER_VALUES[letter as Letter],
  }));
  let dealt = shuffle(tiles, rng);
  for (let tries = 1; tries < SHUFFLE_TRIES && spell(dealt) === word; tries += 1) {
    dealt = shuffle(tiles, rng);
  }
  return {
    privateTiles: dealt.slice(0, PRIVATE_TILES_PER_PLAYER),
    community: dealt.slice(PRIVATE_TILES_PER_PLAYER),
  };
}

function spell(tiles: readonly Tile[]): string {
  return tiles.map((tile) => tile.letter).join("");
}

/** What the warm-up's pointer shows next, by place in the strip: a tile to tap, or one to drag. */
export type WarmUpMove =
  | { readonly kind: "tap"; readonly at: number }
  | { readonly kind: "drag"; readonly from: number; readonly to: number };

/**
 * The practice rack holds just the word. The real hand may have spare letters in any position.
 * Spend one occurrence per selected tile, undo extras first, then order only the selected tiles.
 * All returned positions refer to the full physical strip, even when there are gaps.
 */
export function nextWarmUpMove(
  strip: readonly { readonly letter: string; readonly held: boolean }[],
  word: string,
): WarmUpMove | null {
  const missing = [...word];
  const selected: number[] = [];
  for (const [at, tile] of strip.entries()) {
    if (!tile.held) continue;
    const match = missing.indexOf(tile.letter);
    if (match < 0) return { kind: "tap", at };
    missing.splice(match, 1);
    selected.push(at);
  }
  if (missing.length > 0) {
    const at = strip.findIndex((tile) => !tile.held && missing.includes(tile.letter));
    return at < 0 ? null : { kind: "tap", at };
  }

  const letters = selected.map((at) => strip[at].letter);
  const first = letters.findIndex((letter, index) => letter !== word[index]);
  if (first < 0) return null;
  // Prefer a single finishing drag (e.g. RPOKE → POKER) over nudging four letters left.
  for (let end = first + 1; end < letters.length; end++) {
    const ordered = [...letters];
    ordered.splice(end, 0, ...ordered.splice(first, 1));
    if (ordered.join("") === word) return { kind: "drag", from: selected[first], to: selected[end] };
  }
  const from = letters.indexOf(word[first], first + 1);
  return { kind: "drag", from: selected[from], to: selected[first] };
}
