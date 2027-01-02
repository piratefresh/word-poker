import { signLayout } from "./sign-layout";

export type DoorPose = "forgot" | "listen" | "check" | "in" | "stop";

// Top and minimum height of the card in the 390 × 844 artwork. Its contents can always grow.
const CARDS = {
  forgot: [400, 274],
  listen: [396, 302],
  check: [380, 196],
  in: [420, 286],
  stop: [414, 286],
} as const;

type Insets = { top: number; bottom: number; left: number; right: number };

export function idLayout(width: number, height: number, safe: Insets, keyboard: number, pose: DoorPose) {
  // A phone browser's visual viewport can become wider than it is tall with the keypad up.
  const { kind, scale } = signLayout(width, Math.max(height, width < 560 ? width : 0), safe.top, safe.bottom);
  const wide = kind !== "tall";
  const sideways = kind === "apart";
  const tablet = !wide && scale > 1;
  const compact = !wide && height < 700;
  const margin = width < 360 ? 16 : 24;
  const inner = width - safe.left - safe.right;
  const column = wide
    ? Math.min(inner * 0.51, Math.max(300, inner * 0.44), Math.max(440, width * 0.275), 540)
    : Math.min(inner - margin * 2, 440 * scale, 510);
  const left = safe.left + (wide
    ? Math.min(inner - column - margin, Math.round(inner * (sideways ? 0.75 : 0.765625) - column / 2))
    : (inner - column) / 2);

  const visible = Math.max(0, height - keyboard);
  const top = Math.max(safe.top + 6, Math.round(height * (sideways || compact ? 0.04 : wide ? 0.12 : 62 / 844)));
  const bottom = keyboard ? 16 : Math.max(safe.bottom + 8, sideways ? 8 : height < 650 ? 14 : 26);
  const [y, minimum] = CARDS[pose];
  const cardHeight = pose === "listen" && kind === "wide" ? 310 : minimum;
  const preferred = wide ? height * 226 / 800
    : pose === "check" ? (keyboard ? visible : width * y / 390)
    : height * (y / 844 + (tablet ? 0.09 : 0));
  const clearance = keyboard || pose === "check" ? 16 : pose === "in" ? bottom + 16 : bottom + 60;
  const cardTop = Math.round(Math.min(preferred, visible - cardHeight - clearance));
  // The thumb and the palm have identical transparent bounds. Keep the cut edge of the
  // wrist outside the screen and the tip clear of the stamp on the smallest phones.
  const handWidth = wide
    ? pose === "check" ? (width - left) * 2 - column : Math.max(340, Math.round(width * 390 / 1280))
    : Math.min(width, 580);
  const thumbShift = width < 360 && (pose === "in" || pose === "stop") ? 96 : 0;
  const handRight = wide ? left + column - width : (column - handWidth) / 2 - thumbShift;
  const titleSize = sideways ? Math.min(26, width * 0.037)
    : wide ? Math.min(46, (column + 16) / 9.9) : tablet ? 44 : Math.min(32, (inner - 32) / 10);
  const lineSize = sideways || width < 360 ? 14 : wide || tablet ? 19 : 16;
  return { wide, sideways, compact, column, left, top, bottom, visible, cardTop, cardHeight, handWidth, handRight, titleSize, lineSize };
}
