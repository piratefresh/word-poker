import type frames from "./door-frames.json";

export const ENTRANCE_MS = 750;

type Insets = { top: number; left: number; right: number };
type Window = { width: number; height: number };

export type DoorView = keyof typeof frames;
export type FriendsLayout = ReturnType<typeof friendsLayout>;

/** The tab host already reserves the rack. Frame the artwork against the full window, like Home. */
export function friendsLayout({ width, height }: Window, insets: Insets, headerHeight: number) {
  // A keyboard can leave a portrait phone wider than the remaining height.
  const wide = width > height && width >= 580;
  const short = wide && height < 500;
  const view: DoorView = !wide ? "portrait" : short ? "short" : "landscape";
  const headerTop = insets.top + (short ? 10 : 14);
  const raised = headerTop + Math.max(44, headerHeight) + 16;
  const rest = wide ? insets.top + (short ? 4 : 18) : Math.max(raised, Math.round(height * 0.39));
  const right = Math.max(insets.right, wide ? Math.round(width * 0.032) : 0);
  const columnWidth = wide
    ? Math.min(500, Math.max(Math.min(390, width * 0.54), width * 0.43))
    : width - insets.left - right;
  // In portrait the sign starts 7.4% down the picture. Keep it below the status area
  // and the count, even on a phone with a tall cutout.
  const top = wide ? 0 : Math.max(0, Math.round(headerTop + 34 - height * 0.074));
  const sceneHeight = wide ? height : Math.min(height - top, Math.round(width / 0.45));
  return {
    wide, short, headerTop, rest, raised: wide ? rest : raised, right, columnWidth,
    headerWidth: wide ? width - columnWidth - right : width,
    door: { view, top, width, height: sceneHeight },
    signBottom: top + Math.round(sceneHeight * 0.155),
  };
}

/** A quick flick wins even when it ends in the snap zone it started in. */
export function releaseTop(top: number, raised: number, rest: number, speed: number, idleMs: number) {
  "worklet";
  if (idleMs < 80 && Math.abs(speed) > 500) return speed < 0 ? raised : rest;
  if (top - raised < 40 && top - raised < rest - top) return raised;
  if (rest - top < 40) return rest;
  return top;
}
