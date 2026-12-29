/** Where Home's header sits, and the street framed around it (STO-1351). */

import { useState } from "react";
import { Platform, useWindowDimensions, type LayoutChangeEvent } from "react-native";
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
): HeaderBox & { scale: number } {
  // Only the web applies CSS zoom. A native tablet still lays the header out in window units.
  const scale = Platform.OS === "web" ? screenScale(window) : 1;
  return {
    scale,
    bottom: homeHeaderTop(insets.top, window.height) + row * scale,
    right: window.width - Math.max(spacing.gutter, insets.right),
    pills: WIDEST_PILL * scale,
  };
}

/** Home and Store measure the same header row. Each decides where its pills have room to wrap. */
export function useHomeHeader() {
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const [row, setRow] = useState(ROW);
  const left = Math.max(spacing.gutter, insets.left);
  const header = headerBox(window, insets, row);
  const { right, scale } = header;
  const top = homeHeaderTop(insets.top, window.height);
  const rackTop = window.height - HOME_NAV_RACK_HEIGHT * homeNavScale(window) - homeNavBottomInset(insets.bottom);
  return {
    window,
    insets,
    header,
    scale,
    left,
    right,
    rackTop,
    headerBottom: header.bottom,
    avatarBottom: top + ROW * scale,
    /** Spread onto the header's own box. */
    headerStyle: [
      { position: "absolute", top: top / scale, left: left / scale, width: (right - left) / scale } as const,
      zoomStyle(scale),
    ],
    headerWidth: (right - left) / scale,
    onRowLayout: ({ nativeEvent }: LayoutChangeEvent) => {
      // Rounded edges can measure a single 48-point row as 48⅓. Only reframe a taller header.
      const { height } = nativeEvent.layout;
      setRow(height > ROW + 1 / window.scale ? height : ROW);
    },
  };
}

export function useHomeFrame() {
  const frame = useHomeHeader();
  const street = homeStreet(frame.window, frame.rackTop, frame.header);
  return {
    ...frame,
    street,
    pillsWidth: street.beside === undefined ? undefined : street.beside / frame.scale,
    onHeaderLayout: street.beside === undefined ? frame.onRowLayout : undefined,
  };
}
