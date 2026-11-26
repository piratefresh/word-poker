/**
 * Words on the wire: what a seat submits, what the engine resolves it to, and the reasons a
 * submission can be refused (docs/rules/tiles.md §10–§12, docs/rules/scoring.md §7).
 *
 * A submission names **tiles, never letters**. The tiles were dealt by the authority, so a
 * play that says "the A/E tile, as E" is something both sides can check against the same
 * deck, while a play that says "E" is a client's claim about a tile nobody can see. That is
 * also why a submission carries no seat: who is acting comes from the session or the state,
 * never from the payload.
 *
 * The rule functions here are shape checks and nothing more. Whether a well-formed
 * submission is *legal* — in the dictionary, spelled from the tiles' letters, inside the
 * clock — is the engine's answer, and it arrives as a {@link WordEvaluation}.
 */

import type { DictionaryId } from "./dictionaries";
import type { LetterMultiplier } from "./tiles";

/** One physical tile as a word plays it, sitting where its letter(s) appear in the word. */
export interface TilePlay {
  /** The id of the dealt tile; the engine looks the tile up rather than trusting a letter. */
  tileId: string;
  /**
   * Which printed face the tile plays — `E` for A/E (§10). Required on a choice tile, and
   * absent on a single letter, which plays itself and has no other face to name.
   */
  chosenFace?: string;
}

/**
 * A word as a seat submits it: the tiles in word order, one letter per tile. `plays: []` is
 * well formed — an empty submission is a word the engine gets to refuse, not a payload it
 * gets to throw away.
 */
export interface WordSubmission {
  readonly plays: readonly TilePlay[];
}

/** Whether one untrusted entry of `plays` has the shape of a tile play. */
function isTilePlay(value: unknown): value is TilePlay {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  if (!("tileId" in value) || typeof value.tileId !== "string" || value.tileId.length === 0) {
    return false;
  }
  if ("chosenFace" in value && value.chosenFace !== undefined && typeof value.chosenFace !== "string") {
    return false;
  }
  return true;
}

/**
 * Whether an untrusted value is a structurally valid submission — what a socket handler
 * checks before the payload reaches the engine, and all it needs to check.
 */
export function isWordSubmission(value: unknown): value is WordSubmission {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  if (!("plays" in value) || !Array.isArray(value.plays)) {
    return false;
  }
  return value.plays.every(isTilePlay);
}

/**
 * Every way a submission can be refused, from §11's list of invalid submissions.
 *
 * A string union rather than numbers, because these cross the wire and end up in logs and
 * UI copy: `not-in-dictionary` says what happened, and reordering the list can never
 * renumber a reason a client already understands.
 */
export const WORD_REJECTION_REASONS = [
  /** Nothing was played — no tiles at all. */
  "empty-submission",
  /** Fewer than the two letters of §12. */
  "too-short",
  /** More than §12's ceiling of seven letters. */
  "too-long",
  /** A played tile is not one this seat holds, or is asked for a face it does not print. */
  "uses-unavailable-letters",
  /** The same physical tile was played twice. */
  "tile-reused",
  /** Not in the configured list (§11). */
  "not-in-dictionary",
  /** Submitted after the reveal timer expired. */
  "timer-expired",
] as const;

/** Why a submission was refused. */
export type WordRejectionReason = (typeof WORD_REJECTION_REASONS)[number];

/** One letter a played tile contributes, with the value printed beside it (§6). */
export interface TileLetter {
  readonly letter: string;
  readonly points: number;
}

/** What one played tile resolved to, once the engine accepted the play. */
export interface TilePlayResolution {
  readonly tileId: string;
  /**
   * The letters this tile contributes to the word — exactly one, the face it played, with
   * that face's printed value (§6, §10). A run rather than a single value so the whole word
   * reads as tile by tile, and scoring carries a letter's multiplier beside it (§7).
   */
  readonly letters: readonly TileLetter[];
  /** The tile's printed multiplier, when it has one (§7, §9). */
  readonly multiplier?: LetterMultiplier;
}

/** One letter's contribution to a word's score (docs/rules/scoring.md §7). */
export interface WordLetterScore {
  readonly letter: string;
  /** The letter's printed value before any multiplier (§6). */
  readonly baseValue: number;
  /** The multiplier this letter's tile applied, when it has one (§7.2, §9); never stacked. */
  readonly multiplier?: LetterMultiplier;
  /** What the letter adds: `baseValue`, doubled or tripled when a multiplier applies. */
  readonly value: number;
}

/**
 * A word's score (docs/rules/scoring.md §7): `total = letterScore + fullRackBonus`.
 *
 * The breakdown is per letter and in word order, so it lines up with the evaluation's
 * `tiles` flattened: those already resolve each letter to the physical tile that printed
 * it, and one copy of that is enough for the UI, the server, and the scoring step to agree
 * on. What the letters do not carry — the rack bonus, and the totals — is what is here.
 */
export interface WordScore {
  /** Every letter of the word, with its multiplier already applied to its value. */
  readonly letters: readonly WordLetterScore[];
  /** §7 steps 1–2: the letters' values after any tile multipliers, before the rack bonus. */
  readonly letterScore: number;
  /** §7 step 3: `+10` when all seven physical tiles were used; never multiplied. */
  readonly fullRackBonus: number;
  /** The Long Game's Stone (§48): flat points a stone tile adds to a valid word; absent elsewhere. */
  readonly stoneBonus?: number;
  /** The Long Game's Glass (§48): what tripling the glass tile's letter added; already in `letterScore`. */
  readonly glassBonus?: number;
  /** What the hand is ranked by. */
  readonly total: number;
}

/** The number of explicit dictionary checks a seat gets for one hand. */
export const WORD_CHECKS_PER_HAND = 5;

/** One private, player-requested lookup against the hand's showdown dictionary. */
export interface WordCheckResult {
  /** The exact tile arrangement that was checked, so a changed draft cannot reuse its result. */
  readonly submission: WordSubmission;
  /** The letters the checked tiles spelled. */
  readonly word: string;
  readonly valid: boolean;
  /** The §7 score for a valid word; invalid words do not score. */
  readonly points: number | null;
}

/** A seat's private per-hand quota and latest result. This never belongs in broadcast state. */
export interface PrivateWordCheckState {
  readonly checksRemaining: number;
  readonly result: WordCheckResult | null;
}

/** What the engine made of one submission. */
export type WordEvaluation =
  | {
      readonly valid: true;
      /** The word as resolved from the played tiles, uppercase. */
      readonly word: string;
      /** The list it was checked against, so a result cannot be read against another (§11). */
      readonly dictionary: DictionaryId;
      /** The played tiles in word order, each with the letter(s) it contributed. */
      readonly tiles: readonly TilePlayResolution[];
      /** §7 breakdown; present once the scoring step has run on this evaluation. */
      readonly score?: WordScore;
    }
  | {
      readonly valid: false;
      readonly reason: WordRejectionReason;
    };
