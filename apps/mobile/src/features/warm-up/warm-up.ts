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
