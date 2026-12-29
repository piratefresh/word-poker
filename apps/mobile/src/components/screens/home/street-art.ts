/** Street artwork and the points Home, the lobby and sign-in line their controls up with. */

import frames from "./street-frames.json";

/** The street behind the lobby and the signed-out screens. Home has its own, below. */
export const STREETS = {
  portrait: {
    source: require("@/assets/images/ui/v2/bgs/main-menu-bg.jpg"),
    width: 1152,
    height: 2048,
    door: { x: 762, y: 1440 },
    wallTop: 820,
    doorLeft: 600,
  },
  landscape: {
    source: require("@/assets/images/ui/v2/bgs/main-menu-bg-landscape.jpg"),
    width: 2048,
    height: 1152,
    door: { x: 1205, y: 826 },
    wallTop: 420,
    doorLeft: 1092,
  },
} as const;

export type Street = (typeof STREETS)[keyof typeof STREETS];

/** The Solo menu's saucer lounge; `padTop` is where the landing pad's rim starts under the beam. */
export const SAUCERS = {
  portrait: {
    source: require("@/assets/images/ui/v2/bgs/solo-saucer-portrait.webp"),
    width: 941,
    height: 1672,
    padTop: 880,
  },
  landscape: {
    source: require("@/assets/images/ui/v2/bgs/solo-saucer-landscape.webp"),
    width: 1672,
    height: 941,
    padTop: 590,
  },
} as const;

/** Where a point of the art lands in a box the art covers (centred and cropped to fill). */
export function artPoint(
  art: { width: number; height: number },
  box: { width: number; height: number },
  point: { x: number; y: number },
) {
  const scale = Math.max(box.width / art.width, box.height / art.height);
  return {
    x: point.x * scale - (art.width * scale - box.width) / 2,
    y: point.y * scale - (art.height * scale - box.height) / 2,
  };
}

/** The top of Home's stills, for the strip above them and for when the street sinks out of the way. */
export const SKY = "#0a0e33";

/** How long the walk through the club door takes. Here, not beside the camera, to keep three out of Home. */
export const ENTER_MS = 900;

/** Home's stills. The compact one drops the sign's point values, which are too small to read there. */
const HOME_STILLS = {
  portrait: require("@/assets/images/ui/v2/bgs/home-street-portrait.webp"),
  landscape: require("@/assets/images/ui/v2/bgs/home-street-landscape.webp"),
  compact: require("@/assets/images/ui/v2/bgs/home-street-landscape-compact.webp"),
} as const;

/** Below this many logical pixels a sideways window gets the compact street. */
const COMPACT_HEIGHT = 530;
/** Clear sky kept around the sign: above it when the crop is tight, and between it and the header. */
const SIGN_MARGIN = 8;
/** Pavement kept between the doorstep and the rack on a compact street. */
const DOORSTEP_GAP = 11;

export type HomeStreet = ReturnType<typeof homeStreet>;

/** The live player controls, in window pixels. */
export interface HeaderBox {
  bottom: number;
  /** Where its pills end, on the right. */
  right: number;
  /** The least width its pills need to stand beside the sign, wrapped one to a row. */
  pills: number;
}

/**
 * Home's one crop of the street. `art` is where the whole picture sits in the window, and every
 * point (sign, wall, door) comes from the same scale and offset. The picture covers the window
 * from its centre; a compact window slides it up so the rack, whose top is `rackTop`, doesn't
 * hide the doorstep, but never so far that the sign leaves the top or meets a header above it.
 *
 * The header never covers the sign. Where the sky beside the sign is wide enough, the pills wrap
 * into it (`beside` is that room). Elsewhere the picture shrinks towards its foot until the sign
 * clears the header, and the screen's own sky colour fills the strip above it.
 */
export function homeStreet(window: { width: number; height: number }, rackTop: number, header: HeaderBox) {
  const view: keyof typeof frames = window.width > window.height ? "landscape" : "portrait";
  const compact = view === "landscape" && window.height < COMPACT_HEIGHT;
  const frame = frames[view];
  const cover = ([x, y]: number[]) => artPoint(frame, window, { x, y });

  const room = header.right - SIGN_MARGIN - Math.max(...frame.billboard.map((corner) => cover(corner).x));
  const wantedTop = header.bottom + SIGN_MARGIN;
  const crowded = Math.min(...frame.billboard.map((corner) => cover(corner).y)) < wantedTop;
  const beside = crowded && room >= header.pills ? room : undefined;
  const at = crowded && beside === undefined ? underHeader(frame, window, wantedTop) : cover;

  const signCorners = frame.billboard.map(at);
  const signTop = Math.min(...signCorners.map((corner) => corner.y));
  const doorstep = at(frame.jambs[0]).y;
  const wanted = compact
    ? Math.max(0, Math.min(window.height - rackTop, doorstep + DOORSTEP_GAP - rackTop))
    : 0;
  const origin = at([0, 0]);
  // Negative moves the picture up. It stops where the sign meets its margin or the sky runs out.
  const highest = beside === undefined ? wantedTop : SIGN_MARGIN;
  const shift = Math.min(Math.max(0, -origin.y), Math.max(-wanted, highest - signTop));

  const point = (from: number[]) => {
    const { x, y } = at(from);
    return { x, y: y + shift };
  };
  const end = point([frame.width, frame.height]);
  const signLeft = Math.min(...signCorners.map((corner) => corner.x));
  return {
    view,
    compact,
    beside,
    source: HOME_STILLS[compact ? "compact" : view],
    art: { left: origin.x, top: origin.y + shift, width: end.x - origin.x, height: end.y - origin.y - shift },
    sign: {
      left: signLeft,
      top: signTop + shift,
      width: Math.max(...signCorners.map((corner) => corner.x)) - signLeft,
      height: Math.max(...signCorners.map((corner) => corner.y)) - signTop,
    },
    door: point(frame.door),
    doorLeft: Math.min(...frame.jambs.map((jamb) => at(jamb).x)),
    doorstep: doorstep + shift,
    wallTop: point([0, frame.wallTop]).y,
  };
}

/** The crop that puts the sign's top at `signTop`, still reaching the window's sides and foot. */
function underHeader(
  frame: { width: number; height: number; billboard: number[][] },
  window: { width: number; height: number },
  signTop: number,
) {
  const above = Math.min(...frame.billboard.map(([, y]) => y)) / frame.height;
  const scale = Math.max(window.width / frame.width, (window.height - signTop) / (1 - above) / frame.height);
  const left = (window.width - frame.width * scale) / 2;
  const top = signTop - above * frame.height * scale;
  return ([x, y]: number[]) => ({ x: left + x * scale, y: top + y * scale });
}

/**
 * The gap between the sign and the boards, where Home's notices take turns. A window too short for
 * the gap to hold a notice `minHeight` tall lets it cover the sign, never the boards.
 */
export function noticeSlot(
  { sign, beside }: Pick<HomeStreet, "sign" | "beside">,
  { avatar, boardsTop, minHeight, right, width, ...edge }: {
    avatar: { right: number; bottom: number };
    boardsTop: number;
    minHeight: number;
    left: number;
    right: number;
    width: number;
  },
) {
  const top = Math.min(Math.max(sign.top + sign.height, avatar.bottom) + 4, boardsTop - 4 - minHeight);
  const left = top < avatar.bottom ? avatar.right + 8 : edge.left;
  // Pills standing beside the sign may reach down past it.
  const end = beside === undefined ? right : sign.left + sign.width;
  const wide = Math.min(width, end - left);
  return {
    top,
    height: boardsTop - 4 - top,
    left: Math.max(left, Math.min(end - wide, sign.left + (sign.width - wide) / 2)),
    width: wide,
  };
}
