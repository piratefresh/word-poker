/**
 * screen-scale.ts — the one factor a large window grows the game screen by.
 *
 * A phone renders at its own size, so the factor is exactly 1 below `layout.wideShortSide`. Above
 * it the screen grows with the window's shorter side — on a desktop that is its height, which is
 * what the column (HUD, community, felt, rack, actions) has to share — and stops at `MAX_SCALE`.
 * Every piece that grows with the window (banner, controls, tiles, seats, the action row) reads
 * this factor instead of keeping a threshold of its own, so they move together.
 */

import { Platform, useWindowDimensions, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { layout } from "@/constants/theme";

/** The short side at which the screen is drawn at its phone size times one. */
const REFERENCE_SHORT_SIDE = 720;
const MAX_SCALE = 1.6;
/** The play column's widest reach at a scale of one, before the width factor below. */
const STAGE_BASE_WIDTH = 520;
const STAGE_WIDTH_FACTOR = 1.6;

interface Window {
  width: number;
  height: number;
}

const shortSide = (window: Window): number =>
  Math.min(window.width, window.height);

/** The factor for a window: 1 on a phone, growing with the shorter side up to `MAX_SCALE`. */
export function screenScale(window: Window): number {
  const short = shortSide(window);
  if (short < layout.wideShortSide) return 1;
  return Math.min(MAX_SCALE, Math.max(1, short / REFERENCE_SHORT_SIDE));
}

/**
 * The widest the play column may get, or `undefined` for a phone-sized window, which the column
 * fills as it always has. The backdrop and HUD stay full-bleed; only the table, rack and controls
 * are bounded.
 */
export function stageMaxWidth(window: Window): number | undefined {
  if (shortSide(window) < layout.wideShortSide) return undefined;
  return STAGE_BASE_WIDTH * screenScale(window) * STAGE_WIDTH_FACTOR;
}

/** The window's screen scale, read where it is drawn. */
export function useScreenScale(): number {
  return screenScale(useWindowDimensions());
}

/**
 * Grows a tap-only piece of UI by `scale` on the web, with CSS zoom: its flex layout and the
 * browser's hit-testing carry on as at 1. Nothing that pans goes inside, since pointer deltas
 * stay in window pixels, and nothing inside may size itself from the window (divide by `scale`).
 * Native windows are phone-sized, so the factor there is always 1.
 */
export function zoomStyle(scale: number): ViewStyle | undefined {
  return Platform.OS === "web" && scale !== 1 ? ({ zoom: scale } as ViewStyle) : undefined;
}

/** `screenScale` as a zoom for a menu screen's tap-only UI. */
export function useScreenZoom(): ViewStyle | undefined {
  return zoomStyle(useScreenScale());
}

/** Below these a window is an iPhone SE-class screen and the bottom controls tighten. */
const COMPACT_WIDTH = 375;
/** The iPhone SE itself is 375 by 667, so the height is a ceiling, not a floor. */
const COMPACT_HEIGHT = 667;

/** Whether the window is too small for the full-size bottom controls. */
export function isCompactWindow(window: Window): boolean {
  return (
    window.height >= window.width &&
    (window.width < COMPACT_WIDTH || window.height <= COMPACT_HEIGHT)
  );
}

/** `isCompactWindow`, read where it is drawn — against the usable height, insets carved out. */
export function useCompactControls(): boolean {
  return isCompactWindow(useUsableWindow());
}

/**
 * A phone on its side (mocks 1a, 3a, 4a–4c): the content box between the side insets, the
 * action row's top `rowTop` (the line `A`: one tile tall, 6 above the bottom inset), and the
 * table from 6 under the top to `A − 94` tall — the room left under it is the hero's seat
 * straddling its edge and the word preview's line. The foot reaches into the home indicator's
 * band as portrait's does, half of it kept clear, so the height goes to the table. A device with
 * no inset (an SE, the web) keeps the mock's 20 at the sides and 8 at the foot.
 */
export function landscapeFrame(
  window: Window,
  insets: { top: number; bottom: number; left: number; right: number },
  tile: number,
) {
  const side = Math.max(insets.left, insets.right) || 20;
  const bottom = Math.round(insets.bottom / 2) || 8;
  const rowTop = window.height - bottom - tile - 6;
  const tableTop = insets.top + 6;
  return { side, bottom, rowTop, tableTop, tableHeight: rowTop - 94 - insets.top };
}

/** The portrait row beneath the rack. Solo needs its height before the first hand mounts. */
export const PORTRAIT_BETTING = {
  wager: 124,
  shortWager: 104,
  marginTop: 14,
  paddingBottom: 7,
  paddingVertical: 2,
  tuck: 8,
} as const;

/** Below this a portrait window's betting row shrinks, leaving the height to the felt. */
const SHORT_HEIGHT = 800;

/** Whether the window is a portrait one too short for the full-size betting row. */
export function isShortWindow(window: Window): boolean {
  return window.height >= window.width && window.height < SHORT_HEIGHT;
}

/** Bottom of the portrait rack before the betting row has reported its first layout. */
export function portraitRackFoot(window: Window, insets: { top: number; bottom: number }): number {
  const usable = { width: window.width, height: window.height - insets.top - insets.bottom };
  const bet = PORTRAIT_BETTING;
  const wager = (isShortWindow(usable) ? bet.shortWager : bet.wager) * screenScale(window);
  const padding = isCompactWindow(usable) ? 0 : 2 * bet.paddingVertical;
  return window.height - (wager + bet.marginTop + bet.paddingBottom + padding - bet.tuck);
}

/** `isShortWindow`, read where it is drawn — against the usable height, insets carved out. */
export function useShortControls(): boolean {
  return isShortWindow(useUsableWindow());
}

/**
 * The window with the top/bottom safe-area insets carved out of its height: a notch and a home
 * indicator eat real space on a device (Firefox's responsive mode simulates neither), so the
 * compact/short breakpoints have to read the space actually left for the felt and controls, not
 * the raw screen size.
 */
function useUsableWindow(): Window {
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  return { ...window, height: window.height - insets.top - insets.bottom };
}

/** The table's widest box at a scale of one, rail and seats included. */
const TABLE_BASE_WIDTH = 420;

/**
 * The widest the table's box may get, or `undefined` for a phone-sized window. The felt fits the
 * box, so bounding it keeps the table in proportion with the tiles, banner and buttons, which
 * grow by the same scale, instead of filling all the height the column has left.
 */
export function tableMaxWidth(window: Window): number | undefined {
  if (shortSide(window) < layout.wideShortSide) return undefined;
  return TABLE_BASE_WIDTH * screenScale(window);
}
