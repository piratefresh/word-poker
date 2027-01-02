/**
 * quests-wall.ts — where the 3D TV wall's screens land in a large browser window (STO-1373).
 *
 * `wall-frames.json` is exported beside the still from the same Blender scene: each screen's four
 * corners, clockwise from the top left, in the still's own points. The wall's two wings are turned
 * towards the player, so their screens need a perspective transform. Browsers draw one reliably and
 * Android doesn't, so phones and tablets hang the TVs in a flat cabinet instead (`quests-layout.ts`).
 */

import type { Box } from "./quests-layout";
import frames from "./wall-frames.json";

type Point = readonly [x: number, y: number];

export interface WallTv {
  readonly frame: Box & { readonly clipPath: string };
  readonly screen: { readonly width: number; readonly height: number; readonly transform: string };
  readonly text: number;
}

export interface QuestsWall {
  readonly scale: number;
  /** The still clipped to the cabinet's silhouette, including the neon sign. */
  readonly art: Box & { readonly clipPath: string };
  readonly streak: Box;
  readonly tvs: readonly WallTv[];
}

export const WALL_TVS = frames.tvs.length;
/** The first row is the large TVs. */
export const WALL_LARGE = 3;
/** Follow the gold trim in the still's coordinates. The room is baked into the image. */
const OUTLINE = [
  [456, 159], [474, 159], [815, 176], [815, 119], [807, 114], [807, 109],
  [1393, 109], [1393, 114], [1385, 119], [1385, 176], [1726, 159], [1744, 159],
  [1744, 906], [1608, 906], [1608, 913], [592, 913], [592, 906], [456, 906],
];
const SILHOUETTE = `polygon(${OUTLINE.map(([x, y]) => `${100 * x / frames.width}% ${100 * y / frames.height}%`).join(", ")})`;
/** Each screen's size on the wall, before its wing turns it. */
const LARGE = { width: 374, height: 190 } as const;
const SMALL = { width: 180, height: 185 } as const;

/** The CSS matrix that lays a `width` × `height` box onto four corners. */
export function quadTransform(width: number, height: number, [p0, p1, p2, p3]: readonly Point[]): string {
  const [dx1, dy1] = [p1[0] - p2[0], p1[1] - p2[1]];
  const [dx2, dy2] = [p3[0] - p2[0], p3[1] - p2[1]];
  const [dx3, dy3] = [p0[0] - p1[0] + p2[0] - p3[0], p0[1] - p1[1] + p2[1] - p3[1]];
  const det = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / det;
  const h = (dx1 * dy3 - dx3 * dy1) / det;
  const x = [(p1[0] - p0[0] + g * p1[0]) / width, (p1[1] - p0[1] + g * p1[1]) / width, 0, g / width];
  const y = [(p3[0] - p0[0] + h * p3[0]) / height, (p3[1] - p0[1] + h * p3[1]) / height, 0, h / height];
  // Software WebKit can discard the perspective divide. Normalise the smallest
  // corner weight to 1 so even that flat projection covers the clipped glass.
  const weight = 1 + Math.min(0, g) + Math.min(0, h);
  const matrix = [...x, ...y, 0, 0, 1, 0, p0[0], p0[1], 0, 1];
  return `matrix3d(${matrix.map((n) => Number((n / weight).toFixed(9))).join(",")})`;
}

/** The wall fitted to a window, or undefined where it would be too small to read. */
export function questsWall({
  width, height, scale: pixelRatio = 1,
}: { width: number; height: number; scale?: number }): QuestsWall | undefined {
  if (width < 1138 || height < 770) return undefined;

  // Centre the visible cabinet (y 109–913). On wide windows give the TVs more
  // room across, but cap the stretch of the painted sign on ultrawide monitors.
  const scale = Math.min(width / 1300, height / 830);
  const scaleX = Math.min(width / 1300, scale * 1.18);
  const left = (width - frames.width * scaleX) / 2;
  const top = height / 2 - 511 * scale;
  const [corner, , far] = frames.streak;
  return {
    scale,
    art: { left, top, width: frames.width * scaleX, height: frames.height * scale, clipPath: SILHOUETTE },
    streak: {
      left: left + corner[0] * scaleX,
      top: top + corner[1] * scale,
      width: (far[0] - corner[0]) * scaleX,
      height: (far[1] - corner[1]) * scale,
    },
    tvs: frames.tvs.map((corners, index) => {
      const size = index < WALL_LARGE ? LARGE : SMALL;
      const xs = corners.map(([x]) => x);
      const ys = corners.map(([, y]) => y);
      const x0 = Math.min(...xs);
      const y0 = Math.min(...ys);
      const w = (Math.max(...xs) - x0) * scaleX;
      const h = (Math.max(...ys) - y0) * scale;
      const points = corners.map(([x, y]): Point => [(x - x0) * scaleX, (y - y0) * scale]);
      const clipPath = `polygon(${points.map(([x, y]) => `${x}px ${y}px`).join(", ")})`;
      // Project about the centre of this glass, never the window's origin.
      const local = points.map(([x, y]): Point => [x - w / 2, y - h / 2]);
      // The angled screens are resampled by the compositor. Give them two
      // pixels per point on low-density displays, without enlarging the art.
      const angled = corners[0][1] !== corners[1][1];
      const draw = angled ? Math.max(scale, 2 / Math.max(1, pixelRatio)) : scale;
      // Reflow the words into wider TVs so their letters and coins stay round.
      const box = { width: size.width * draw * scaleX / scale, height: size.height * draw };
      return {
        frame: { left: left + x0 * scaleX, top: top + y0 * scale, width: w, height: h, clipPath },
        screen: { ...box, transform: quadTransform(box.width, box.height, local) },
        text: 16 * draw,
      };
    }),
  };
}
