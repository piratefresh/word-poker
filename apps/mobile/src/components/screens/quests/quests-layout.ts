/**
 * quests-layout.ts — where the sign, the streak bar and the tall cabinet of TVs sit in a window (STO-1373).
 *
 * Everything is in window points, so the live scene can later draw behind the same boxes the native
 * text and controls use. Large browser windows use the 3D wall instead: see `quests-wall.ts`.
 */

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface QuestsLayoutInput {
  readonly window: { readonly width: number; readonly height: number; readonly fontScale: number };
  readonly insets: { readonly top: number; readonly right: number; readonly bottom: number; readonly left: number };
  /** The balance pill's measured width; 0 until it has been laid out, or when there is none. */
  readonly walletWidth: number;
}

export type QuestsLayout = ReturnType<typeof questsLayout>;

/** The header's text grows this much at most: its boxes are fixed, and the cards below are not. */
export const HEADER_TEXT_SCALE = 1.2;
export const BACK_SIZE = 44;
export const HUD_EDGE = 12;
/** The sign's face in the model: its box keeps this shape. */
const SIGN_RATIO = 0.76 / 1.875;
/** The least room between the sign and the controls on either side of it. */
const SIGN_GAP = 8;
/** The sign's top when it has to hang below the controls instead of between them. */
const STACKED_SIGN = 54;
const MAX_CABINET = 1760;
const ROW_HEIGHT = 264;

const clamp = (least: number, value: number, most: number): number => Math.min(most, Math.max(least, value));

function signWidth(width: number, height: number, stacked: boolean): number {
  if (height <= 345) return 120;
  if (height <= 500) return 136;
  if (stacked) return Math.min(width / 2, 186);
  return width <= 550 ? clamp(142, width - 224, 190) : clamp(172, height * 0.27, 244);
}

/** How many TVs fit across `room`. Larger text needs wider TVs, so it gets fewer of them. */
function columnsFor(room: number, { width, height, fontScale }: QuestsLayoutInput["window"]): number {
  const fits = room / Math.max(1, fontScale);
  if (fits >= 880) return 5;
  if (fits >= 690 && width > height * 0.85) return 4;
  if (fits >= 480) return 3;
  return fits >= 330 ? 2 : 1;
}

export function questsLayout({ window, insets, walletWidth }: QuestsLayoutInput) {
  const { width, height, fontScale } = window;
  const short = height <= 500;
  const side = Math.max(insets.left, insets.right);
  const rail = clamp(12, height * 0.017, 18);
  const grown = clamp(1, fontScale, HEADER_TEXT_SCALE);

  // The sign stays centred, so the wider of the two controls decides whether it fits between them.
  const control = Math.max(insets.left + HUD_EDGE + BACK_SIZE, walletWidth > 0 ? insets.right + HUD_EDGE + walletWidth : 0);
  // A slightly smaller crown keeps the cabinet in reach on short phones.
  const room = width - 2 * (control + SIGN_GAP);
  const stacked = room < 104;
  const sign = stacked ? signWidth(width, height, true) : Math.min(room, signWidth(width, height, false));
  const hudTop = insets.top + (stacked ? 8 : short ? 7 : clamp(10, width <= 550 ? width * 0.044 : height * 0.025, 20));
  const above = stacked ? STACKED_SIGN : short ? 5 : clamp(7, height * 0.01, 14);
  const signBox: Box = { left: (width - sign) / 2, top: insets.top + above, width: sign, height: sign * SIGN_RATIO };

  const streakWidth = Math.min(short ? 410 : 590, width - 2 * side - (width <= 365 ? 14 : 22));
  const streak: Box = {
    left: (width - streakWidth) / 2,
    top: Math.max(signBox.top + signBox.height, hudTop + BACK_SIZE) + (short ? 5 : clamp(6, height * 0.01, 10)),
    width: streakWidth,
    height: (short ? 56 : clamp(66, Math.min(height * 0.09, width * 0.18), 88)) * grown,
  };

  const deckTop = streak.top + streak.height + rail;
  const deck: Box = { left: 0, top: deckTop, width, height: Math.max(0, height - deckTop - Math.max(insets.bottom, rail)) };

  const gap = clamp(10, width * 0.0115, 18);
  const cabinet = Math.min(width, MAX_CABINET);
  const padding = side + clamp(12, width * 0.018, 26);

  return {
    sign: signBox,
    streak,
    streakText: short || width <= 365 ? 17 : clamp(18, Math.min(height * 0.03, width * 0.052), 26),
    rail,
    deck,
    hudTop,
    tvs: {
      columns: columnsFor(cabinet - 2 * padding, window),
      gap,
      width: cabinet,
      padding,
      text: clamp(16, width * 0.013, 20),
      /** TVs share a tall cabinet's spare height, up to this much for each row. */
      minHeight: (rows: number): number => Math.min(deck.height, rows * ROW_HEIGHT + 32),
    },
  };
}
