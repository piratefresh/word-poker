/**
 * Where Home's mode boards hang on the club's wall (STO-1350).
 *
 * The wall is projected with the still's own camera, so every board shares the perspective of the
 * bricks behind it. The artwork comes out as window-space SVG paths, since Android has no reliable
 * perspective transform for a view.
 *
 * Touch areas are worked out apart from the artwork. Chromium moves a finger's tap to the best
 * target by its upright bounding box, so tilted targets, or a badge over a neighbour, open the
 * wrong mode. Each area is a short staircase of upright steps instead: it follows the board's
 * slope, meets its neighbour midway through the gap, and never overlaps it.
 */

import type { HomeStreet } from "./street-art";
import frames from "./street-frames.json";

export type BoardKey = "online" | "friend" | "solo" | "tutorial";
type Matrix = readonly (readonly [number, number, number])[];
type Point = readonly [x: number, y: number];
interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}
/** A flat piece of text turned and squeezed to lie on the wall; `x`, `y` is its middle. */
export interface Pose {
  x: number;
  y: number;
  width: number;
  size: number;
  angle: number;
  scaleX: number;
  scaleY: number;
}
export type SoloBoard = "story" | "offline" | "slot-speller" | "replay";

export interface Board<K extends string = BoardKey> {
  key: K;
  /** The control's box, around its steps. */
  box: Box;
  /** What answers a touch: upright steps that never overlap another board's. */
  steps: Box[];
  lip: string;
  face: string;
  trim: string;
  shine: string;
  tile: string;
  tileLip: string;
  letter: Pose;
  label: Pose;
  /** How far a press sinks the face. */
  sink: number;
  k: number;
}

/** Metres in the street model: the parapet, the door tower's near edge and the bay between them. */
const ROOF = 3.39;
const TOWER = -0.82;
const BAY = [-4.67, -2.99] as const;
const MID_WALL = 2.3;
/** How far the boards overhang each end of the bay. */
const BAY_SPILL = 17;
/** The wall's face stands a centimetre proud of the model's origin. */
const WALL_Z = 0.01;

/** The selected tab stands 9 above the rack (`HOME_NAV_TAB_RISE`), 14 on the largest window; the rest is a clear gap. */
const RACK_CLEAR = 31;
/** Row pitch at the stack's middle. Perspective takes a few percent off its far end, and 48 dp is the floor. */
const MIN_PITCH = 52;
/** Two rows of pairs are wider, so perspective takes more off their pitch, and they hang lower to clear the avatar. */
const PAIRS = { width: 284, pitch: 53, rackClear: 26 };
/** Clear space between the sign and the top board. */
const SIGN_CLEAR = 8;
/** Row heights on a compact street. */
const COMPACT_ROWS = [48, 44, 44];
const LIP = 5;
/** Steps across half of the stack. */
const STEPS = 4;

const multiply = (a: Matrix, b: Matrix) =>
  a.map((r) => [0, 1, 2].map((j) => r[0] * b[0][j] + r[1] * b[1][j] + r[2] * b[2][j])) as unknown as Matrix;

const invert = ([[a, b, c], [d, e, f], [g, h, i]]: Matrix): Matrix => {
  const k = 1 / (a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g));
  return [
    [(e * i - f * h) * k, (c * h - b * i) * k, (b * f - c * e) * k],
    [(f * g - d * i) * k, (a * i - c * g) * k, (c * d - a * f) * k],
    [(d * h - e * g) * k, (b * g - a * h) * k, (a * e - b * d) * k],
  ];
};

const apply = (m: Matrix, x: number, y: number): Point => {
  const [u, v, w] = m.map((r) => r[0] * x + r[1] * y + r[2]);
  return [u / w, v / w];
};

/** Maps metres along the wall and up it to window pixels, through the still's camera and crop. */
export function wallPlane({ view, art }: Pick<HomeStreet, "view" | "art">): Matrix {
  const frame = frames[view];
  const [x, y, z, w] = frame.quaternion;
  const [px, py, pz] = frame.position;
  const right = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)];
  const up = [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)];
  const back = [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)];
  const focal = art.height / 2 / Math.tan((frame.fov * Math.PI) / 360);
  const row = (v: number[], sign = 1) =>
    [v[0] * sign, v[1] * sign, -(v[0] * px + v[1] * py + v[2] * (pz - WALL_Z)) * sign] as const;
  const across = row(right);
  const above = row(up);
  const depth = row(back, -1);
  const of = (centre: number, axis: readonly number[]) =>
    depth.map((d, i) => d * centre + focal * axis[i]) as unknown as readonly [number, number, number];
  return [
    of(art.left + art.width / 2, across),
    of(art.top + art.height / 2, above.map((v) => -v)),
    depth,
  ];
}

export function homeBoards(street: HomeStreet, rackTop: number, tutorialDone: boolean) {
  const { compact, sign, view } = street;
  const wall = wallPlane(street);
  const screen = invert(wall);
  const edge = apply(wall, TOWER, MID_WALL)[0];
  const bay = apply(wall, BAY[0], MID_WALL)[0];
  // A narrow sideways window crops the bay away, so its boards take the whole wall as a phone's do.
  const inBay = view === "landscape" && !compact && bay > BAY_SPILL + 8;
  const from = inBay ? bay : 0;
  const to = inBay ? apply(wall, BAY[1], MID_WALL)[0] : edge;
  const stackHeight = (heights: number[], gap: number) => heights.reduce((sum, height) => sum + height + gap, -gap);
  const compactGap = MIN_PITCH - COMPACT_ROWS[1];
  // A phone's browser bars can leave a sideways page no room for three rows under the sign.
  const pairs = compact && rackTop - RACK_CLEAR - stackHeight(COMPACT_ROWS, compactGap) < sign.top + sign.height + SIGN_CLEAR;
  const room = pairs ? Math.min(PAIRS.width, edge - 30) : compact ? Math.min(232, edge - 70) : inBay ? to - from + 2 * BAY_SPILL : Math.min(300, to - from - 20);
  const centreX = compact ? edge - 13 - room / 2 : (from + to) / 2;
  const roof = apply(wall, apply(screen, centreX, 0)[0], ROOF)[1];

  // Sized for all four boards even once Tutorial has gone, so the others don't change under it.
  const fit = (rackTop - RACK_CLEAR - roof) / (58 + 48 * 3 + 11 * 3 + 18);
  // Home can scroll. Don't let a short portrait window shrink the type to zero on Android.
  const k = compact ? 0.88 : Math.min(1.42, room / 188, Math.max(0.7, fit));
  const width = pairs ? room : Math.min(room, 240 * k);
  const last: BoardKey[] = tutorialDone ? ["solo"] : ["solo", "tutorial"];
  const rows: BoardKey[][] = pairs ? [["online", "friend"], last] : compact ? [["online"], ["friend"], last] : [["online"], ["friend"], ...last.map((key) => [key])];
  const heights = rows.map((_, i) => (compact ? COMPACT_ROWS[i] : (i ? 48 : 58) * k));
  const gap = pairs ? PAIRS.pitch - COMPACT_ROWS[1] : compact ? compactGap : Math.max(11 * k, MIN_PITCH - heights[1]);
  const total = stackHeight(heights, gap);
  const top = compact ? Math.min(roof + 7, rackTop - (pairs ? PAIRS.rackClear : RACK_CLEAR) - total) : roof + 18 * k;

  // One local pixel is one screen pixel up the wall at the middle of the stack.
  const [wallX, wallY] = apply(screen, centreX, top + total / 2);
  const perMetre = apply(wall, wallX, wallY - 0.5)[1] - apply(wall, wallX, wallY + 0.5)[1];
  const squash = (apply(wall, wallX + 0.5, wallY)[0] - apply(wall, wallX - 0.5, wallY)[0]) / perMetre;
  const w = width / squash;
  const metre = 1 / perMetre;
  const local = multiply(wall, [[metre, 0, wallX - (w / 2) * metre], [0, -metre, wallY + (total / 2) * metre], [0, 0, 1]]);
  const at = (x: number, y: number) => apply(local, x, y);
  // The rails hook over the parapet and carry the whole stack.
  const hook = Math.min(-4, (wallY - ROOF) * perMetre + total / 2 - 4);
  return boardStack(rows, heights, gap, k, w, total, hook, at);
}

/** The same boards hang almost level inside the club, clear of the dealer's reach. */
export function soloBoards(width: number, left: number, top: number, speller: boolean) {
  const rows: SoloBoard[][] = [["story"], ["offline"], ["replay"]];
  if (speller) rows.splice(2, 0, ["slot-speller"]);
  const k = width / 188;
  const heights = rows.map((_, i) => (i ? 48 : 58) * k);
  const gap = Math.max(10 * k, 46 - heights[1]);
  const total = heights.reduce((sum, h) => sum + h + gap, -gap);
  return boardStack(rows, heights, gap, k, width, total, -top - 12, (x, y) => [left + x, top + y - x * 0.025]);
}

function boardStack<K extends BoardKey | SoloBoard>(
  rows: K[][], heights: number[], gap: number, k: number, w: number, total: number,
  hook: number, at: (x: number, y: number) => Point,
) {
  const path = (points: Point[]) => `M${points.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join("L")}Z`;

  const pose = (x: number, y: number, wide: number, size: number): Pose => {
    const middle = at(x, y);
    const [ax, ay] = [at(x - 5, y), at(x + 5, y)].reduce((a, b) => [b[0] - a[0], b[1] - a[1]]);
    return {
      x: middle[0],
      y: middle[1],
      width: wide,
      size,
      angle: Math.atan2(ay, ax),
      scaleX: Math.hypot(ax, ay) / 10,
      scaleY: (at(x, y + 5)[1] - at(x, y - 5)[1]) / 10,
    };
  };

  /** Where the seam above row `r` crosses the screen's `x`: midway through the gap. */
  const seam = (r: number, x: number) => {
    const y = heights.slice(0, r).reduce((sum, height) => sum + height + gap, -gap / 2);
    const [a, b] = [at(0, y), at(w, y)];
    return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
  };
  const left = Math.min(at(0, 0)[0], at(0, total)[0]);
  const right = Math.max(at(w, 0)[0], at(w, total)[0]);
  const split = at(w / 2, total)[0];
  const stops = [[left, split], [split, right]].flatMap(([a, b]) =>
    Array.from({ length: STEPS }, (_, i) => [a + ((b - a) * i) / STEPS, a + ((b - a) * (i + 1)) / STEPS] as const),
  );

  let y = 0;
  const boards = rows.flatMap((row, r) => {
    const h = heights[r];
    const across = (w - (row.length - 1) * gap) / row.length;
    const y0 = y;
    y += h + gap;
    return row.map((key, column): Board<K> => {
      const x0 = column * (across + gap);
      const main = key === "online" || key === "story";
      const half = row.length > 1;
      const lip = LIP * k;
      const face = h - lip;
      /** The board's outline with its corners cut, `inset` in from its edge and `drop` below it. */
      const outline = (inset: number, drop = 0) => {
        const cut = 8 * k;
        const corners = [[cut, inset], [across - cut, inset], [across - inset, cut], [across - inset, face - cut], [across - cut, face - inset], [cut, face - inset], [inset, face - cut], [inset, cut]];
        return path(corners.map(([px, py]) => at(x0 + px, y0 + py + drop)));
      };
      const [tileW, tileH, pad, space, letterSize, labelSize] = half
        ? [21, 22, 8, 5, 15, 12]
        : main
          ? [32 * k, 33 * k, 11 * k, 9 * k, 23 * k, 21 * k]
          : [27 * k, 28 * k, 11 * k, 9 * k, 19 * k, 17.5 * k];
      const tileTop = y0 + (face - tileH) / 2;
      const tile = (drop: number) => {
        const [l, t, rr, b, c] = [x0 + pad, tileTop + drop, x0 + pad + tileW, tileTop + tileH + drop, 2 * k];
        return path([[l + c, t], [rr - c, t], [rr, t + c], [rr, b - c], [rr - c, b], [l + c, b], [l, b - c], [l, t + c]].map(([px, py]) => at(px, py)));
      };
      const band = (start: number, wide: number) =>
        path([[start, 2], [start + wide, 2], [start + wide - 16 * k, face - 2], [start - 16 * k, face - 2]].map(([px, py]) => at(x0 + across + px, y0 + py)));
      const textLeft = pad + tileW + space;
      const textWidth = across - textLeft - (half ? 3 : 6 * k);

      const steps = (half ? stops.slice(column * STEPS, (column + 1) * STEPS) : stops).map(([a, b]) => {
        const middle = (a + b) / 2;
        const upper = seam(r, middle);
        return { left: a, top: upper, width: b - a, height: seam(r + 1, middle) - upper };
      });
      const boxTop = Math.min(...steps.map((step) => step.top));
      const end = steps[steps.length - 1];
      return {
        key,
        box: {
          left: steps[0].left,
          top: boxTop,
          width: end.left + end.width - steps[0].left,
          height: Math.max(...steps.map((step) => step.top + step.height)) - boxTop,
        },
        steps,
        lip: outline(1.5, lip),
        face: outline(1.5),
        trim: outline(5 * Math.min(k, 1.2)),
        shine: band(-34 * k, 15 * k) + band(-14 * k, 5 * k),
        tile: tile(0),
        tileLip: tile(3 * k),
        letter: pose(x0 + pad + tileW / 2, tileTop + tileH / 2, tileW, letterSize),
        label: pose(
          x0 + textLeft + textWidth / 2,
          y0 + face / 2,
          textWidth,
          key === "story" ? 30 * k : key === "offline" || key === "replay" ? 24 * k : labelSize,
        ),
        sink: 4 * k,
        k,
      };
    });
  });

  const rail = (start: number) => {
    const strip = (a: number, b: number) =>
      path([at(start + a * k, hook), at(start + b * k, hook), at(start + b * k, total + 6 * k), at(start + a * k, total + 6 * k)]);
    return { lit: strip(0, 1.8), body: strip(1.8, 5.6), dark: strip(5.6, 8) };
  };
  const upper = Math.min(...boards.map(({ box }) => box.top));
  const lower = Math.max(...boards.map(({ box }) => box.top + box.height));
  return { top: upper, height: lower - upper, boards, rails: [rail(0.15 * w), rail(0.85 * w - 8 * k)] };
}
