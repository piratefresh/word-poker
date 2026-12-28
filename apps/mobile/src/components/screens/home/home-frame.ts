/** Where Home's header sits, and the street framed around it (STO-1351). */

import { useState } from "react";
import { useWindowDimensions, type LayoutChangeEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { screenScale, zoomStyle } from "@/components/screens/game/screen-scale";
import { spacing } from "@/constants/theme";

import { HOME_NAV_RACK_HEIGHT, homeNavBottomInset, homeNavScale } from "./home-nav-rack";
import { homeStreet, type HeaderBox } from "./street-art";

/**
 * Where the top bar sits in a window of `height`. Home and the store tab both pass the window height,
 * so the store's HUD lands exactly on the street's dimmed one beneath it.
 */
export function homeHeaderTop(insetTop: number, height: number): number {
  return Math.max(insetTop + spacing.sm, height >= 700 ? 54 : 20);
}

/** The header's row at a scale of one. */
const ROW = 48;
/** A seven-figure balance's pill, the widest one: the least room the pills can wrap into. */
const WIDEST_PILL = 128;

/** What the street has to keep clear: the header `row` tall (before scaling) in this window. */
export function headerBox(
  window: { width: number; height: number },
  insets: { top: number; left: number; right: number },
  row = ROW,
): HeaderBox {
  const scale = screenScale(window);
  return {
    bottom: homeHeaderTop(insets.top, window.height) + row * scale,
    right: window.width - Math.max(spacing.gutter, insets.right),
    pills: WIDEST_PILL * scale,
  };
}

/**
 * Home's header and the street it is framed with, all from the window. The store tab reads the same
 * frame, so its copy of the header lands on the street's. `onHeaderLayout` measures the header, since
 * enlarged text makes it taller.
 */
export function useHomeFrame() {
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const [row, setRow] = useState(ROW);
  const scale = screenScale(window);
  const left = Math.max(spacing.gutter, insets.left);
  const header = headerBox(window, insets, row);
  const { right } = header;
  const top = homeHeaderTop(insets.top, window.height);
  const rackTop = window.height - HOME_NAV_RACK_HEIGHT * homeNavScale(window) - homeNavBottomInset(insets.bottom);
  const street = homeStreet(window, rackTop, header);
  return {
    scale,
    left,
    right,
    rackTop,
    street,
    headerTop: top,
    headerBottom: header.bottom,
    avatarBottom: top + ROW * scale,
    /** Spread onto the header's own box. */
    headerStyle: [
      { position: "absolute", top: top / scale, left: left / scale, width: (right - left) / scale } as const,
      zoomStyle(scale),
    ],
    headerWidth: (right - left) / scale,
    pillsWidth: street.beside === undefined ? undefined : street.beside / scale,
    onHeaderLayout: ({ nativeEvent }: LayoutChangeEvent) => {
      // Pills wrapped beside the sign say nothing about the sky above it.
      if (street.beside === undefined) setRow(Math.max(ROW, nativeEvent.layout.height));
    },
  };
}
