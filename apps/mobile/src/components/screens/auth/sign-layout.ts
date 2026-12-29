/**
 * Where the sign and the street behind it go. Pure, so every screen size can be checked in a test.
 *
 * Each still was drawn from the spot sign-in is seen from. `lens` is that camera's focal length in the
 * picture's own points, and (`x`, `y`) the point straight ahead. The rest are places in the street as
 * that camera sees them, one point away from the lens.
 */

const TALL = {
  source: require("@/assets/images/ui/v2/bgs/courtyard-portrait.webp"),
  width: 760,
  height: 1440,
  lens: 1187.8,
  x: 505.4,
  y: 524.8,
  roofSign: { left: -0.05563, right: 0.07846, top: -0.31553, bottom: -0.22797 },
} as const;

const WIDE = {
  source: require("@/assets/images/ui/v2/bgs/courtyard-landscape.webp"),
  width: 3400,
  height: 2640,
  lens: 2776.1,
  x: 2455.5,
  y: 1369.3,
  club: { left: -0.10776, right: 0.09481, top: -0.1099, bottom: 0.13142 },
  roofEdge: -0.12093,
  friendsDoor: 0.31573,
  alley: 0.09398,
} as const;

type Box = { left: number; top: number; width: number; height: number };
type Seen = { left: number; right: number; top: number; bottom: number };
type Shot = { lens: number; x: number; y: number };

/** `tall`: under the club. `wide`: beside it. `apart`: beside it on a sideways phone, in two columns. */
export type SignKind = "tall" | "wide" | "apart";

export type SignLayout = {
  kind: SignKind;
  /** Grows the words and controls where there is room. */
  scale: number;
  /** A tall phone: tighter spacing, so the whole sign fits under the club. */
  snug: boolean;
  /** Street left clear above the sign, under the safe area. */
  clear: number;
  /** The column that holds the sign. */
  column: number;
  street: Box & { source: number };
};

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

const SIGN_WIDTH = 440;
export const SIGN_MARGIN = 14;

/** Sizes the picture so what it shows at `seen` fits `box`. */
function fit(seen: Seen, box: Box): Shot {
  const lens = Math.min(box.width / (seen.right - seen.left), box.height / (seen.bottom - seen.top));
  return {
    lens,
    x: box.left + box.width / 2 - ((seen.left + seen.right) / 2) * lens,
    y: box.top + box.height / 2 - ((seen.top + seen.bottom) / 2) * lens,
  };
}

function place(still: typeof TALL | typeof WIDE, shot: Shot): SignLayout["street"] {
  const zoom = shot.lens / still.lens;
  return {
    source: still.source,
    left: shot.x - still.x * zoom,
    top: shot.y - still.y * zoom,
    width: still.width * zoom,
    height: still.height * zoom,
  };
}

/** Framed from the window alone: an error can grow the sign without moving the street. */
export function signLayout(width: number, height: number, safeTop = 0, safeBottom = 0): SignLayout {
  const roomy = width >= 700 && height >= 800;
  const inner = width - SIGN_MARGIN * 2;

  if (width <= height) {
    // What the sign-in sign leaves over, so that it fits without scrolling wherever it can.
    const safe = height - safeTop - safeBottom;
    const clear = roomy ? clamp(safe - 680, 160, height * 0.43) : clamp(safe - 552, 130, height * 0.4);
    const roof = roomy ? Math.min(width * 0.2, clear * 0.46) : clamp(clear * 0.46, 70, Math.max(70, width * 0.26));
    const roofWidth = roomy ? inner * 0.34 : Math.min(inner * 0.43, clear * 0.71);
    const shot = fit(TALL.roofSign, {
      left: width - SIGN_MARGIN - inner * 0.13 - roofWidth,
      top: safeTop + clear * 0.13,
      width: roofWidth,
      height: roof,
    });
    // An almost square window, such as an open foldable, is wider than that picture: grow it from the
    // top, then slide it to reach both edges.
    const zoom = Math.max(1, width / place(TALL, shot).width);
    shot.y = shot.y * zoom;
    shot.lens *= zoom;
    const street = place(TALL, shot);
    street.left = clamp(street.left, width - street.width, 0);
    const scale = roomy ? 1.36 : 1;
    const column = Math.min(inner * 0.95, SIGN_WIDTH * scale);
    return { kind: "tall", scale, snug: !roomy, clear, column, street };
  }

  if (height < 500) {
    const beside = inner * 0.29;
    const shot = fit(WIDE.club, {
      left: width - SIGN_MARGIN - beside,
      top: 6 + height * 0.2,
      width: beside,
      height: height * 0.58,
    });
    // Room for one entrance: keep the alley past the right edge.
    shot.x += Math.max(0, width + 1 - (shot.x + WIDE.alley * shot.lens));
    shot.y += height * 0.12;
    return { kind: "apart", scale: 1, snug: false, clear: 0, column: inner - beside - 12, street: place(WIDE, shot) };
  }

  const scale = roomy ? 1.12 : 1;
  const half = width * 0.47;
  const column = Math.min(half - SIGN_MARGIN * 2, SIGN_WIDTH * scale);
  // The club's roof and the Friends door both fit in the space beside the sign, and under the sky.
  const start = half / 2 + column / 2 + width * 0.047;
  const across = Math.min(width * 0.98 - start, height * 1.5);
  const lens = across / (WIDE.friendsDoor - WIDE.roofEdge);
  return {
    kind: "wide",
    scale,
    snug: false,
    clear: 0,
    column,
    street: place(WIDE, { lens, x: width * 0.98 - WIDE.friendsDoor * lens, y: height * 0.518 - 0.0108 * lens }),
  };
}

/** The bulbs' centres, evenly spaced right round the frame, clockwise from the top left. */
export function bulbSpots(width: number, height: number): { x: number; y: number }[] {
  const inset = 10;
  const across = width - inset * 2;
  const down = height - inset * 2;
  const columns = Math.round(across / 34);
  const rows = Math.round(down / 34);
  const run = (count: number, spot: (t: number) => [number, number]) =>
    Array.from({ length: count }, (_, i) => {
      const [x, y] = spot((i + 0.5) / count);
      return { x: inset + x * across, y: inset + y * down };
    });
  return [
    ...run(columns, (t) => [t, 0]),
    ...run(rows, (t) => [1, t]),
    ...run(columns, (t) => [1 - t, 1]),
    ...run(rows, (t) => [0, 1 - t]),
  ];
}
