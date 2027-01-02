/**
 * club-layout.ts — where the VIP Club's parts go at a given screen size (STO-1384). Pure, so the
 * six reference sizes are tested without rendering.
 */

export interface ClubLayout {
  /** Both lists side by side, instead of one behind a tab. */
  readonly wide: boolean;
  /** The one-row lid that leaves all seven chips visible on a phone turned sideways. */
  readonly compact: boolean;
  /** All seven chips in one row; otherwise four over three. */
  readonly sevenUp: boolean;
  /** The points sit beside the tier's name instead of under it. */
  readonly pointsBeside: boolean;
  /** Height of the strip of wall the sign hangs over, below the safe area. */
  readonly band: number;
  /** Height of the sign. */
  readonly sign: number;
  /** Too slim for full-size titles: a 320-wide phone. */
  readonly narrow: boolean;
  /** Width of the curtain hanging at each side. It covers a notch's safe area rather than adding to it. */
  readonly drape: number;
  /** Height of the swags along the top. */
  readonly valance: number;
  /** Width of the earning list when `wide`. */
  readonly earnWidth: number;
  /** Width of the chip case's column. */
  readonly caseWidth: number;
  /** Type and piece scale for the case, and for everything else. */
  readonly caseScale: number;
  readonly scale: number;
}

/** Above and below the sign together. */
const SIGN_MARGIN = 12;
const MAX_ROOM = 1500;
/** Leaves each of the five sample keys 44 wide. */
const MIN_EARN = 302;

/** `height` is the space below the top safe area; `inset` the larger of the two side ones. */
export function clubLayout(width: number, height: number, inset = 0): ClubLayout {
  const wide = width > height;
  const compact = wide && height < 500;
  const small = !wide && height < 700;
  const roomy = width >= 700 && height >= 700;
  const drape = Math.max(inset, width > 1100 ? 64 : width > 600 && height > 500 ? 30 : 10);
  const room = Math.min(width - drape * 2, MAX_ROOM);
  const earnWidth = Math.round(Math.max(MIN_EARN, room * (compact ? 0.36 : 0.42)));
  const caseWidth = wide ? room - earnWidth : room;

  const sign = compact ? 42 : roomy ? (wide && height < 800 ? 84 : 100) : small ? 54 : 64;

  return {
    wide,
    compact,
    narrow: room < 310,
    sevenUp: compact || caseWidth > 508,
    pointsBeside: compact || caseWidth >= 610,
    band: sign + SIGN_MARGIN,
    sign,
    drape,
    valance: compact ? 20 : roomy ? 40 : 28,
    earnWidth,
    caseWidth,
    caseScale: !roomy ? 1 : !wide ? 1.5 : width >= 1200 && height >= 800 ? 1.32 : 1.18,
    scale: roomy ? 1.18 : 1,
  };
}
