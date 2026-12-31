import type { EdgeInsets } from "react-native-safe-area-context";

import { hudBarHeight, MODE_TAG_BLOCK } from "@/components/hud/top-bar/banner";
import { matBox } from "@/components/screens/game/backdrop/felt-mat-box";
import { HOLDER, PILL_HEIGHT, STRIP_DROP } from "@/components/word-builder/rack-holder-box";
import { landscapeFrame, portraitRackFoot, screenScale } from "@/components/screens/game/screen-scale";
import { handRow, RACK } from "@/components/word-builder/rack-geometry";
import { spacing } from "@/constants/theme";

import { soloBoards } from "../street-boards";

type Screen = { width: number; height: number };
const { min, max } = Math;

/** Where the live builder will lay its first place, without running the CPU or Power Draw yet. */
function firstSlot(screen: Screen, insets: EdgeInsets) {
  const { width, height } = screen;
  const row = handRow(screen);
  const { rack } = row;
  const wide = width > height;
  const drop = rack === RACK.phone ? 0 : STRIP_DROP;
  if (wide) {
    const { rowTop, side, tableTop } = landscapeFrame(screen, insets, rack.itemHeight);
    const y = rowTop + rack.itemHeight - rack.height + drop;
    return {
      ...row,
      y,
      mat: {
        x: side,
        y: tableTop,
        width: width - 2 * side,
        height: y + rack.itemHeight + HOLDER.ledge - tableTop,
      },
    };
  }
  const scale = screenScale(screen);
  const foot = portraitRackFoot(screen, insets);
  const mat = matBox(
    screen,
    insets.top + hudBarHeight(screen) + MODE_TAG_BLOCK + 4,
    foot - Math.round(insets.bottom / 2),
  );
  return { ...row, mat, y: foot - (spacing.xxs + PILL_HEIGHT * scale) - rack.height + drop };
}

export type SoloLayout = ReturnType<typeof soloLayout>;

/** The chair and the settings share a sightline. Frame the crown using the space left by the sheet. */
export function soloLayout(screen: Screen, insets: EdgeInsets, rackTop: number, speller: boolean) {
  const { width, height } = screen;
  const wide = width > height;
  const inset = max(insets.left, insets.right);
  const room = width - 2 * inset;
  const top = insets.top + (height < 450 ? 54 : 68),
    bottom = rackTop - (wide ? 7 : 18);
  const space = max(1, bottom - top);
  const boardWidth = max(
    148,
    min(wide ? room * 0.298 : room * 0.486, space * (wide ? 0.72 : 0.32) * (speller ? 0.82 : 1), 322),
  );
  const left = inset + (wide ? max(16, room * 0.236 - boardWidth / 2) : room * 0.045);
  const stack = soloBoards(boardWidth, left, 0, speller);
  const boardTop = top + max(6, wide ? (space - stack.height) * 0.4 : space * 0.063);
  const boards = soloBoards(boardWidth, left, boardTop, speller);
  const startX = width * (wide ? 0.63 : 0.56);
  const startY = wide ? top + space * 0.345 : max(boards.top + boards.height + 20, top + space * 0.37);
  const startLens = wide ? space * 1.7 : min(room * 2.29, space * 1.44, max(250, bottom - startY) * 2.08);

  const panelWidth = min(wide ? max(304, room * (space < 390 ? 0.63 : 0.53)) : room - 20, wide ? 606 : 528);
  const panelHeight = min(496, max(188, wide ? space : space - min(248, space * 0.25)));
  const panel = {
    left: wide ? width - inset - panelWidth - max(12, room * 0.028) : (width - panelWidth) / 2,
    top: wide ? top + (space - panelHeight) / 2 : bottom - panelHeight,
    width: panelWidth,
    height: panelHeight,
  };
  const available = (wide ? bottom : panel.top) - top;
  const seatX = wide ? (panel.left + inset) / 2 : width / 2;
  const seatLens = max(
    100,
    min((available - 19) / 0.42, wide ? min(height * 0.94, (panel.left - inset) * 1.08) : room * 1.54),
  );
  const seatY = top + (available - 0.42 * seatLens) * (wide ? 0.26 : 0.5);
  return {
    width,
    height,
    wide,
    boards,
    panel,
    startX,
    startY,
    startLens,
    seatX,
    seatY,
    seatLens,
    slot: firstSlot(screen, insets),
  };
}
