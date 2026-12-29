/**
 * store-frame.ts — where the vending machine and the shop sit in a window (STO-1357).
 *
 * The cabinet stills are drawn in the model's own units, seen front-on from `DEPTH` away, so one
 * scale and one centre place the picture and the glass the live controls sit in. STO-1358's camera
 * can read the same numbers.
 */

import { Platform } from "react-native";

import { HOME_NAV_TAB_RISE } from "@/components/screens/home/home-nav-rack";

/** How far the exported cameras stand from the cabinet, and the height they look at. */
export const DEPTH = 12.32;
export const EYE = 2.55;
/** The cabinet's height, its crown and foot included. */
export const CABINET_HEIGHT = 5.2;
/** The neon sign's middle. */
const SIGN = 4.68;

interface Still {
  source: number;
  /** The picture's size and the height of its middle, in cabinet units. */
  width: number;
  height: number;
  middle: number;
  /** The cabinet's own width. */
  cabinet: number;
  /** `spots.glass` from the export: the screen's bottom left and top right corners. */
  glass: readonly [readonly [number, number, number], readonly [number, number, number]];
}

const PHONE = {
  cabinet: 2.9,
  glass: [[-1.23, 0.77, 0.02], [1.23, 4.26, 0.02]],
} as const;

export const STORE_STILLS = {
  // Both phone crops include the wall above the sign, even with the cabinet below a tall header.
  portrait: { ...PHONE, source: require("@/assets/images/ui/v2/bgs/store-portrait.webp"), width: 5.8, height: 9.6, middle: 3.45 },
  // The same cabinet with more of the room beside it, small enough for a phone on its side.
  sideways: { ...PHONE, source: require("@/assets/images/ui/v2/bgs/store-sideways.webp"), width: 9.6, height: 8.8, middle: 3.85 },
  wide: {
    source: require("@/assets/images/ui/v2/bgs/store-wide.webp"),
    width: 18,
    height: 10,
    middle: 2.55,
    cabinet: 5.45,
    glass: [[-2.46, 0.77, 0.028], [2.46, 4.26, 0.028]],
  },
} as const satisfies Record<string, Still>;

/** Outside the desktop dialog, short sideways windows put the shop beside the cabinet. */
const SPLIT_HEIGHT = 605;
const SPLIT_WIDTH = 490;
/** A desktop fits the wide machine, both sides of the club and the dismiss button. */
const DESKTOP_WIDTH = 960;

export function desktopStore({ width, height }: { width: number; height: number }) {
  return Platform.OS === "web" && width >= DESKTOP_WIDTH && width > height;
}

/** The desktop close button sits 12px outside the painted cabinet. */
export const STORE_CLOSE_SPACE = 48 + 12;
/** The header's one row in a split window, at normal text, and what its text adds when enlarged. */
const HEADER_ROW = 312;
const HEADER_TEXT = 126;
/** A shorter window can trade the tab icons for a narrower shop beside the header. */
const COMPACT_SHOP_MIN = 200;
const SHOP_MIN = 260;
const SHOP_MAX = 560;
/** The least room needed to keep the shop in the glass on phones and in desktop dialogs. */
const GLASS_MIN = { width: 220, height: 240 };
/** The least height the shop keeps, over the sign if it has to. */
const PANEL_MIN = 190;
/** Tabs, both borders and room to scroll a 48px action clear of the edge. */
const PINNED_PANEL_MIN = 68 + 4 + 96;
/** The notice is centred on the sign, up to 300px wide at normal zoom. */
const TOAST_REACH = 150;
const TOAST_RISE = 16;
/** One coin pill: the least room the header's pills can wrap into beside a wide cabinet. */
const WIDEST_PILL = 128;
/** The upright cabinet widens this much at most, so a phone's glass is as wide as it can be. */
const STRETCH = 1.17;
const STRETCH_UNIT = 131;
const GAP = 8;

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface FrameInput {
  window: { width: number; height: number };
  insets: { top: number; left: number; right: number };
  /** Home's header: its left and right edges, and its foot. */
  left: number;
  right: number;
  headerBottom: number;
  rackTop: number;
  /** The desktop zoom, and the player's text size. */
  scale: number;
  fontScale: number;
}

export type StoreFrame = ReturnType<typeof storeFrame>;
export type Cabinet = StoreFrame["cabinet"];

/**
 * The club, header and rack always use window coordinates. The panel, sign and notice
 * are local to the cabinet dialog on desktop and in the window everywhere else.
 */
export function storeFrame(input: FrameInput) {
  const { window, insets, scale, rackTop } = input;
  const foot = rackTop - HOME_NAV_TAB_RISE * scale - 3;
  const dialog = desktopStore(window) ? desktopFrame(input, foot) : undefined;
  const frame = dialog ?? { ...cabinetFrame(input, foot), dialog: undefined };
  const { sign, artWidth } = frame;
  const left = frame.dialog ? 0 : insets.left;
  const right = frame.dialog?.width ?? Math.min(artWidth, window.width - insets.right);
  const reach = Math.min(TOAST_REACH * scale, sign.x - left - GAP, right - sign.x - GAP);
  return {
    ...frame,
    cabinet: {
      ...frame.cabinet,
      clearTop: frame.dialog ? 0 : input.headerBottom,
      clearBottom: frame.dialog ? window.height : foot,
    },
    edges: frame.dialog ? clubEdges(frame.art, window.width) : [],
    scrollTabs: frame.panel.height < PINNED_PANEL_MIN * scale,
    showTabIcons: frame.panel.width >= (input.fontScale > 1 ? SHOP_MIN : GLASS_MIN.width) * scale,
    toast: { left: sign.x - reach, top: sign.y - TOAST_RISE * scale, width: reach * 2 },
  };
}

/** A very wide, short screen can see past the still. Continue the skyline with the opposite
 * edge of the same image. Only its outer fifth contains the club without players or cabinet. */
function clubEdges(art: Rect, width: number): Rect[] {
  const right = art.left + art.width;
  const gap = Math.max(art.left, width - right);
  if (gap < 0.5) return [];
  const span = Math.max(art.width, gap * 5);
  return [art.left - span, right].map((left) => ({ ...art, left, width: span }));
}

function desktopFrame({ window, insets, left, right, headerBottom, scale }: FrameInput, foot: number) {
  const still = STORE_STILLS.wide;
  const centre = (left + right) / 2;
  const available = right - left;
  // Keep the sign and hatch in view. On large monitors expand the same image just enough
  // to cover the room, so the machine and the people at the tables keep their proportions.
  const cover = Math.max(2 * Math.max(centre, window.width - centre) / still.width, window.height / still.height);
  const fit = (top: number) => Math.min(
    Math.max(110 * scale, cover),
    (foot - top - 2 * 38 * scale) / CABINET_HEIGHT,
    (available - 2 * (STORE_CLOSE_SPACE + GAP)) / still.cabinet,
  );
  // Decide whether the pills fit beside the machine before measuring a wrapped header.
  const beside = (available - fit(insets.top) * still.cabinet) / 2 >= WIDEST_PILL * scale + STORE_CLOSE_SPACE + GAP;
  const top = beside ? insets.top : headerBottom;
  const unit = fit(top);
  const width = still.cabinet * unit;
  const height = CABINET_HEIGHT * unit;
  const dialog = { left: centre - width / 2, top: (top + foot - height) / 2, width, height };
  const placed = place(still, width / 2, height / 2, unit, unit);
  if (placed.glass.height < GLASS_MIN.height * scale) return undefined;
  return {
    ...placed,
    dialog,
    cabinet: { ...placed.cabinet, x: centre, y: dialog.top + height / 2 },
    art: { ...placed.art, left: dialog.left + placed.art.left, top: dialog.top + placed.art.top },
    artWidth: window.width,
    headerWidth: available,
    pills: beside ? right - dialog.left - width - STORE_CLOSE_SPACE - GAP : undefined,
    inGlass: true,
    panel: placed.glass,
  };
}

function cabinetFrame({ window, insets, left, right, headerBottom, scale, fontScale }: FrameInput, foot: number) {
  const { width, height } = window;
  const sideways = width > height;

  if (sideways && height < SPLIT_HEIGHT && width >= SPLIT_WIDTH) {
    const row = HEADER_ROW + HEADER_TEXT * (Math.min(Math.max(fontScale, 1), 1.2) - 1);
    const room = right - (left + row + GAP);
    const under = headerBottom + 4;
    const high = Math.max(insets.top, GAP);
    // Decide the row width independently of its measured height, even on rotation.
    const beside = room >= (foot - high < PINNED_PANEL_MIN ? COMPACT_SHOP_MIN : SHOP_MIN);
    const shop = beside ? Math.min(room, SHOP_MAX) : Math.min(SHOP_MAX, (right - left) * 0.63);
    const panelLeft = beside ? left + row + GAP + (room - shop) / 2 : right - shop;
    const top = beside ? high : under;
    // A short window crops the cabinet's foot behind the rack before the sign gets too small to read.
    const unit = Math.max((foot - under) / CABINET_HEIGHT, 38);
    return {
      ...place(STORE_STILLS.sideways, (left + panelLeft - GAP) / 2, under + CABINET_HEIGHT * unit / 2, unit, unit),
      /** The room ends where the shop begins. */
      artWidth: panelLeft,
      headerWidth: beside ? row : right - left,
      pills: undefined,
      inGlass: false,
      panel: { left: panelLeft, top, width: shop, height: foot - top },
    };
  }

  if (sideways && height >= SPLIT_HEIGHT) {
    const still = STORE_STILLS.wide;
    const across = (right - left) / still.cabinet;
    const fit = (top: number) => Math.min(across, (foot - top) / CABINET_HEIGHT);
    const high = Math.max(insets.top + GAP, Math.round(height * 0.02));
    const room = right - (width + still.cabinet * fit(high)) / 2 - GAP;
    // The header stands beside the crown, its pills wrapped, unless the sides are too narrow.
    const beside = room >= WIDEST_PILL * scale;
    const top = beside ? high : headerBottom + GAP;
    const unit = fit(top);
    const placed = place(still, width / 2, (top + foot) / 2, unit, unit);
    return { ...placed, artWidth: width, headerWidth: right - left, pills: beside ? room : undefined, inGlass: true, panel: placed.glass };
  }

  const top = headerBottom + 6;
  const across = (width - insets.left - insets.right - 6) / PHONE.cabinet;
  const unit = Math.max(1, Math.min(across, (foot - top) / CABINET_HEIGHT));
  const widened = Math.min(across, Math.max(unit, Math.min(STRETCH_UNIT * scale, unit * STRETCH)));
  const placed = place(STORE_STILLS.portrait, (width + insets.left - insets.right) / 2, (top + foot) / 2, widened, unit);
  const text = Math.min(Math.max(fontScale, 1), 2);
  const inGlass = placed.glass.width >= GLASS_MIN.width && placed.glass.height >= GLASS_MIN.height * text;
  const panelTop = Math.max(headerBottom + 4, Math.min(placed.glass.top, foot - PANEL_MIN * text));
  const panel = inGlass
    ? placed.glass
    : { left: insets.left + GAP, top: panelTop, width: width - insets.left - insets.right - 2 * GAP, height: foot - panelTop };
  return { ...placed, artWidth: width, headerWidth: right - left, pills: undefined, inGlass, panel };
}

/** The picture, its glass and its sign with the cabinet's middle at (`x`, `y`). */
function place(still: Still, x: number, y: number, across: number, up: number) {
  const [[x0, y0, z], [x1, y1]] = still.glass;
  // The glass stands a little in front of the picture's plane, so it looks that much bigger.
  const near = DEPTH / (DEPTH - z);
  const art: Rect = {
    left: x - (still.width / 2) * across,
    top: y - (still.middle - EYE + still.height / 2) * up,
    width: still.width * across,
    height: still.height * up,
  };
  const glass: Rect = {
    left: x + x0 * near * across,
    top: y - (y1 - EYE) * near * up,
    width: (x1 - x0) * near * across,
    height: (y1 - y0) * near * up,
  };
  const cabinet = { x, y, across, up, wide: still === STORE_STILLS.wide };
  return { source: still.source, art, glass, cabinet, sign: { x, y: y - (SIGN - EYE) * up } };
}
