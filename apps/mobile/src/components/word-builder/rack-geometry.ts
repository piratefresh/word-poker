import { COMMUNITY_TILE_COUNT, PRIVATE_TILES_PER_PLAYER } from "@wordpoker/game-rules";

import { scaleTileMetrics, type TileSize } from "@/components/game/word-tile";
import { isCompactWindow, screenScale } from "@/components/screens/game/screen-scale";
import { layout, spacing } from "@/constants/theme";

/** The widest gap the places take between them: a short hand sits at this and stays tight. */
const MAX_GAP = 10;
export const WORD_PLACES = PRIVATE_TILES_PER_PLAYER + COMMUNITY_TILE_COUNT;
const LANDSCAPE_TILE_GAP = 5;

/** The bite taken at either end of the rack, so the hand does not run into the edge of the table. */
export const RACK_INSET = 8;

/** A choice tile's chips, under it: the caption they print and the padding they wear it in. */
const FACE_HEIGHT = 46;

/**
 * A tile in the strip stays where the seat left it: the word is the tiles it has selected, read
 * left to right, so a tap toggles a tile in or out of the word without moving it and a drag is
 * only ever an order. The strip's grid is taken from the tile it draws — a place is one tile
 * plus the gap that separates it from the next, laid out from the strip's start — so the tile's
 * own metrics are what the places and the drag are measured in.
 */
export interface RackGeometry {
  /** The tile the rack draws: `medium`, grown by `scale` on a tablet or desktop window. */
  readonly size: TileSize;
  /** The screen scale the tile is grown by; 1 on a phone. */
  readonly scale: number;
  readonly itemWidth: number;
  /** The tile's own height, without the choice faces under it. */
  readonly itemHeight: number;
  /** How far apart two places sit on a rack with room to spare: the tile and `MAX_GAP`. */
  readonly maxStep: number;
  /**
   * The closest two places may come. A narrow phone gives up the gap first and then some of the
   * tile itself, so the end tiles overlap the way a hand held in one does — the hand stays on
   * screen and stays tappable rather than running off the edge of the table.
   */
  readonly minStep: number;
  /**
   * The strip's row height: a tile and, under a choice tile, its two faces. Every tile is laid
   * out absolutely inside the row, so the row is the one place the height is set.
   */
  readonly height: number;
}

function rackGeometry(size: TileSize, scale = 1): RackGeometry {
  const tile = scaleTileMetrics(size, scale);
  return {
    size,
    scale,
    itemWidth: tile.width,
    itemHeight: tile.height,
    maxStep: tile.width + MAX_GAP,
    minStep: Math.round(tile.width * 0.72),
    height: tile.height + spacing.xs + FACE_HEIGHT * scale,
  };
}

/** The rack for a phone: the medium tile, drawn as it always was. */
export const RACK = {
  phone: rackGeometry("medium"),
  /** An iPhone SE-class window: the small tile, which frees height for the table. */
  compact: rackGeometry("small"),
  /** A phone on its side: the medium tile, matching the felt's own community tiles; the step
   *  tightens on its own (`stepFor`) if seven of them outrun the tray's width. */
  landscape: rackGeometry("medium"),
  /** An SE on its side: seven tiles, the shuffle, the check and the betting row share 627
   *  points, so the tile gives up four to fit the row (mock 3a). */
  landscapeCompact: rackGeometry("medium", 40 / 44),
  /** An 11 / XR-class width on its side: 48 (mock 4b). */
  landscapeWide: rackGeometry("medium", 48 / 44),
  /** A Pro Max-class width on its side: the tile grows to 50. */
  landscapeLarge: rackGeometry("medium", 50 / 44),
} as const;

/** A phone on its side picks its tile by width, the row's scarce side: below each, the next. */
const LANDSCAPE_TILE_WIDTHS = [
  [700, RACK.landscapeCompact],
  [860, RACK.landscape],
  [920, RACK.landscapeWide],
] as const;

/**
 * The rack for a window: the medium tile grown by the window's screen scale, so the tiles keep
 * pace with the banner, the seats and the action row. Its shorter side decides, so a phone —
 * upright or on its side — gets the phone rack itself.
 */
export function rackFor(window: { width: number; height: number }): RackGeometry {
  const scale = screenScale(window);
  if (scale !== 1) return rackGeometry("medium", scale);
  if (window.width > window.height && window.height < layout.wideShortSide) {
    const step = LANDSCAPE_TILE_WIDTHS.find(([below]) => window.width < below);
    return step?.[1] ?? RACK.landscapeLarge;
  }
  return isCompactWindow(window) ? RACK.compact : RACK.phone;
}

/**
 * How far apart two places sit, given the room the rack was drawn in: the hand spreads into the
 * room it has — up to the tile and `MAX_GAP` — and closes back up when the room runs short,
 * giving up the gap first and then some of the tile itself. Nothing measured yet, or a lone
 * tile, lays out at the full step.
 */
export function stepFor(count: number, room: number, rack: RackGeometry): number {
  if (count < 2 || room <= 0) return rack.maxStep;
  const spread = (room - RACK_INSET * 2 - rack.itemWidth) / (count - 1);
  return Math.max(rack.minStep, Math.min(rack.maxStep, spread));
}

/** The width the places span: one tile, and a step for each of the rest. */
export const rowWidth = (count: number, step: number, rack: RackGeometry): number =>
  count === 0 ? 0 : rack.itemWidth + (count - 1) * step;

/** Both the first frame of the playable hand and the dealer's landing use this row.
 * Once the strip has measured its actual parent it still adapts to that width. */
export function handRow(
  { width, height }: { width: number; height: number },
  rack = rackFor({ width, height }),
) {
  const step =
    width > height
      ? rack.itemWidth + LANDSCAPE_TILE_GAP
      : stepFor(WORD_PLACES, Math.round(width - 2 * spacing.xxl), rack);
  const span = rowWidth(WORD_PLACES, step, rack);
  return { rack, step, span, x: (width - span) / 2 };
}
