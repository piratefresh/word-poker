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
  readonly width: number;
  readonly height: number;
  /** Lays the box, its corner on the wall's own corner, over the painted screen. */
  readonly transform: string;
}

export interface QuestsWall {
  readonly scale: number;
  /** The whole still, which runs on past the window. */
  readonly art: Box;
  readonly streak: Box;
  readonly tvs: readonly WallTv[];
}

export const WALL_TVS = frames.tvs.length;
/** The first row is the large TVs. */
export const WALL_LARGE = 3;
/** The wall itself, without the room around it. */
const WALL = { width: 1300, height: 880 } as const;
/** The sign stands taller above the still's middle than the wall reaches below it. */
const DROP = 14;
/** A smaller wall's text would be too small to read. */
const LEAST_SCALE = 0.875;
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
  return `matrix3d(${[...x, ...y, 0, 0, 1, 0, p0[0], p0[1], 0, 1].map((n) => Number(n.toFixed(9))).join(",")})`;
}

/** The wall fitted to a window, or undefined where it would be too small to read. */
export function questsWall({ width, height }: { width: number; height: number }): QuestsWall | undefined {
  const scale = Math.min(width / WALL.width, height / WALL.height);
  if (scale < LEAST_SCALE) return undefined;

  const left = (width - frames.width * scale) / 2;
  const top = (height - frames.height * scale) / 2 + DROP * scale;
  const [corner, , far] = frames.streak;
  return {
    scale,
    art: { left, top, width: frames.width * scale, height: frames.height * scale },
    streak: {
      left: left + corner[0] * scale,
      top: top + corner[1] * scale,
      width: (far[0] - corner[0]) * scale,
      height: (far[1] - corner[1]) * scale,
    },
    tvs: frames.tvs.map((corners, index) => {
      const size = index < WALL_LARGE ? LARGE : SMALL;
      const box = { width: size.width * scale, height: size.height * scale };
      const placed = corners.map(([x, y]): Point => [left + x * scale, top + y * scale]);
      return { ...box, transform: quadTransform(box.width, box.height, placed) };
    }),
  };
}
