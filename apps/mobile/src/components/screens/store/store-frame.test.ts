import { act, renderHook } from "@testing-library/react-native";
import { Dimensions, Platform, StyleSheet, type LayoutChangeEvent } from "react-native";

import { headerBox, useHomeHeader } from "@/components/screens/home/home-frame";
import { HOME_NAV_RACK_HEIGHT, homeNavScale } from "@/components/screens/home/home-nav-rack";

import { STORE_STILLS, storeFrame } from "./store-frame";

// jest-expo otherwise assigns the same number to all three images.
jest.mock("@/assets/images/ui/v2/bgs/store-portrait.webp", () => 1);
jest.mock("@/assets/images/ui/v2/bgs/store-sideways.webp", () => 2);
jest.mock("@/assets/images/ui/v2/bgs/store-wide.webp", () => 3);
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual<{ default: unknown }>("react-native-safe-area-context/jest/mock").default,
);

const NONE = { top: 0, bottom: 0, left: 0, right: 0 };

function frame(width: number, height: number, { insets = NONE, fontScale = 1 } = {}) {
  const window = { width, height };
  const header = headerBox(window, insets);
  const rackTop = height - HOME_NAV_RACK_HEIGHT * homeNavScale(window) - insets.bottom;
  const left = Math.max(20, insets.left);
  const bounds = { left, right: header.right, rackTop, headerBottom: header.bottom };
  return { ...bounds, ...storeFrame({ window, insets, ...bounds, scale: header.scale, fontScale }) };
}

const UPRIGHT = [[320, 568], [360, 800], [375, 667], [390, 844], [820, 1180], [768, 1024]] as const;
const SPLIT = [[844, 390], [844, 300], [784, 263], [672, 261], [568, 320], [512, 384]] as const;
const WIDE = [[1024, 768], [1280, 720], [1440, 900], [1920, 1080], [2560, 1080]] as const;

test.each([...UPRIGHT, ...SPLIT, [320, 960]] as const)(
  "the still reaches the top of the wall at %i × %i with reduced motion",
  (width, height) => {
    expect(frame(width, height).art.top).toBeLessThanOrEqual(0);
  },
);

test("each kind of window gets its own cabinet", () => {
  for (const [w, h] of UPRIGHT) expect(frame(w, h)).toMatchObject({ source: STORE_STILLS.portrait.source, inGlass: true });
  for (const [w, h] of SPLIT) expect(frame(w, h)).toMatchObject({ source: STORE_STILLS.sideways.source, inGlass: false });
  for (const [w, h] of WIDE) expect(frame(w, h)).toMatchObject({ source: STORE_STILLS.wide.source, inGlass: true });
});

test.each([...UPRIGHT, ...SPLIT, ...WIDE, [320, 256], [980, 790]] as const)("the shop stays on screen above the rack at %ix%i", (w, h) => {
  const { panel, rackTop } = frame(w, h);
  expect(panel.left).toBeGreaterThanOrEqual(0);
  expect(panel.left + panel.width).toBeLessThanOrEqual(w);
  expect(panel.top).toBeGreaterThanOrEqual(0);
  expect(panel.top + panel.height).toBeLessThan(rackTop);
  expect(panel.width).toBeGreaterThanOrEqual(220);
});

test.each([
  ...SPLIT.map(([w, h]) => [w, h, NONE] as const),
  [619, 261, NONE],
  [620, 261, NONE],
  [320, 256, NONE],
  [672, 261, { top: 24, bottom: 32, left: 48, right: 48 }],
  [672, 261, { top: 24, bottom: 32, left: 59, right: 59 }],
  [672, 261, { top: 24, bottom: 48, left: 32, right: 48 }],
  [784, 263, { ...NONE, top: 24, bottom: 48 }],
  [568, 320, { ...NONE, top: 24, bottom: 48 }],
] as const)("a full action fits in the scrolling area at %i × %i with insets %j", (w, h, insets) => {
  for (const fontScale of [1, 1.1, 1.2, 2]) {
    const { panel, scrollTabs, rackTop, headerWidth, headerBottom, left } = frame(w, h, { insets, fontScale });
    // The freestanding panel has two 2px borders. A pinned tab list takes 68px.
    const shelf = panel.height - 4 - (scrollTabs ? 0 : 68);
    expect(shelf).toBeGreaterThanOrEqual(96); // 48px button plus room to scroll it clear of the edge
    expect(panel.top + panel.height).toBeLessThan(rackTop);
    expect(panel.left + panel.width).toBeLessThanOrEqual(w - insets.right);
    if (panel.top < headerBottom) expect(panel.left).toBeGreaterThanOrEqual(left + headerWidth);
  }
});

test("the tabs stay pinned when the shelf has room", () => {
  for (const [w, h] of [...UPRIGHT, [844, 390], ...WIDE]) expect(frame(w, h).scrollTabs).toBe(false);
});

test("on a narrow shelf the icons give way to enlarged tab labels", () => {
  const insets = { top: 24, bottom: 32, left: 48, right: 48 };
  expect(frame(672, 261, { insets }).showTabIcons).toBe(true);
  expect(frame(672, 261, { insets, fontScale: 1.6 }).showTabIcons).toBe(false);
});

test.each(SPLIT)("the notice wraps within the cabinet column at %i × %i", (w, h) => {
  for (const insets of [NONE, { ...NONE, left: 44, right: 32 }]) {
    const { toast, panel, sign } = frame(w, h, { insets });
    expect(toast.left).toBeGreaterThanOrEqual(insets.left);
    expect(toast.left + toast.width).toBeLessThanOrEqual(panel.left);
    expect(toast.left + toast.width / 2).toBeCloseTo(sign.x);
    expect(toast.width).toBeGreaterThan(100);
  }
});

test("rounding a 48-point header to device pixels leaves the flight alone, but a wrapped row moves it", async () => {
  const original = Dimensions.get("window");
  const window = { ...original, width: 1300, height: 600, scale: 1.8 };
  Dimensions.set({ window, screen: window });
  try {
    const { result } = await renderHook(useHomeHeader);
    const cabinet = () => storeFrame({ ...result.current, fontScale: 1 }).cabinet;
    const layout = (height: number) => act(() => {
      result.current.onRowLayout({ nativeEvent: { layout: { height } } } as LayoutChangeEvent);
    });
    const initial = cabinet();
    await layout(48.333332);
    expect(cabinet()).toEqual(initial);
    await layout(94);
    expect(cabinet().clearTop).toBe(initial.clearTop + 46);
    await layout(47.777778);
    expect(cabinet()).toEqual(initial);
  } finally {
    await act(() => Dimensions.set({ window: original, screen: original }));
  }
});

test("a native tablet keeps the wallet at the right edge, outside the glass", async () => {
  const original = Dimensions.get("window");
  const window = { ...original, width: 1152, height: 864 };
  Dimensions.set({ window, screen: window });
  try {
    const { result } = await renderHook(useHomeHeader);
    const { left, right, headerStyle, headerBottom, rackTop, scale } = result.current;
    const { panel, pills, headerWidth } = storeFrame({ window, insets: NONE, left, right, headerBottom, rackTop, scale, fontScale: 1 });
    expect(StyleSheet.flatten(headerStyle)).toMatchObject({ left: 20, top: 54, width: 1112 });
    expect(headerBottom).toBe(102);
    expect(pills).toBeDefined();
    expect(left + (headerWidth - (pills ?? 0)) / scale).toBeGreaterThan(panel.left + panel.width);
  } finally {
    await act(() => Dimensions.set({ window: original, screen: original }));
  }
});

test("the desktop header and notice use the browser's zoom", () => {
  const os = jest.replaceProperty(Platform, "OS", "web");
  try {
    const { headerBottom, toast } = frame(2560, 1080);
    expect(headerBottom).toBe(126); // 54px top plus the 48px row at 150%
    expect(toast.width).toBe(450);
  } finally {
    os.restore();
  }
});

test("a laptop with browser controls still gets a dialog if the glass fits above the rack", () => {
  const os = jest.replaceProperty(Platform, "OS", "web");
  try {
    // Chrome's content area in a 1280 × 720 window with its toolbar showing.
    const { dialog, panel, rackTop } = frame(1264, 569);
    if (!dialog) throw new Error("Missing laptop dialog");
    expect(panel.height).toBeGreaterThanOrEqual(240);
    expect(dialog.top + dialog.height).toBeLessThan(rackTop);
    expect(frame(1264, 480).dialog).toBeUndefined();
    expect(frame(1264, 540, { insets: { ...NONE, top: 40 } }).dialog).toBeUndefined();
    expect(frame(959, 720).dialog).toBeUndefined();
  } finally {
    os.restore();
  }
});

test("desktop dialogs leave the rack, header and close control clear of the cabinet", () => {
  const os = jest.replaceProperty(Platform, "OS", "web");
  try {
    for (const [width, height] of [...WIDE, [1024, 605], [1200, 900], [1600, 1200], [3440, 1440], [3840, 2160]]) {
      const { dialog, glass, panel, art, artWidth, sign, toast, rackTop, right, pills, headerBottom } = frame(width, height);
      if (!dialog) throw new Error(`Missing desktop dialog at ${width} × ${height}`);
      expect(dialog.left).toBeGreaterThan(0);
      expect(dialog.left + dialog.width / 2).toBeCloseTo(width / 2);
      expect(dialog.top).toBeGreaterThan(0);
      expect(dialog.top + dialog.height).toBeLessThan(rackTop - 9);
      if (dialog.top < headerBottom) {
        expect(pills).toBeDefined();
        expect(dialog.left + dialog.width + 60).toBeLessThan(right - (pills ?? 0));
      }
      // The club fills the scene. Only the cabinet is a dialog, with the shop on the painted glass.
      expect(artWidth).toBe(width);
      expect(art.left).toBeLessThanOrEqual(0.01);
      expect(art.left + art.width).toBeGreaterThanOrEqual(width - 0.01);
      expect(art.top).toBeLessThanOrEqual(0);
      expect(art.top + art.height).toBeGreaterThanOrEqual(rackTop);
      expect(art.width / art.height).toBeCloseTo(2916 / 1620);
      expect(dialog.width).toBeCloseTo(STORE_STILLS.wide.cabinet * art.width / STORE_STILLS.wide.width);
      expect((dialog.left + panel.left - art.left) * 2916 / art.width).toBeCloseTo(1058.6, 0);
      expect((dialog.top + panel.top - art.top) * 1620 / art.height).toBeCloseTo(532.3, 0);
      expect(panel).toEqual(glass);
      expect(panel.left + panel.width / 2).toBeCloseTo(dialog.width / 2);
      expect(panel.width).toBeGreaterThan(400);
      expect(panel.height).toBeGreaterThan(240);
      expect(sign.y - 0.4 * art.height / 10).toBeGreaterThan(0);
      expect(toast.left + toast.width / 2).toBeCloseTo(sign.x);
      expect(panel.left + panel.width).toBeLessThan(dialog.width);
      expect(panel.top + panel.height + 0.77 * art.height / 10).toBeLessThan(dialog.height);
    }
    for (const [width, height] of [...SPLIT, ...UPRIGHT]) expect(frame(width, height).dialog).toBeUndefined();
  } finally {
    os.restore();
  }
  for (const [width, height] of WIDE) expect(frame(width, height).dialog).toBeUndefined();
});

test("an extra-wide window extends only the club walls, with a single cabinet", () => {
  const os = jest.replaceProperty(Platform, "OS", "web");
  try {
    expect(frame(2560, 1080).edges).toHaveLength(0);
    for (const [width, height] of [[5120, 1440], [1920, 600], [2560, 530]]) {
      const { art, edges } = frame(width, height);
      const [left, right] = edges;
      expect(left.left).toBeLessThanOrEqual(0);
      expect(left.left + left.width).toBeCloseTo(art.left);
      expect(right.left).toBeCloseTo(art.left + art.width);
      expect(right.left + right.width).toBeGreaterThanOrEqual(width);
      expect(art.left / left.width).toBeLessThanOrEqual(0.2);
      expect((width - right.left) / right.width).toBeLessThanOrEqual(0.2);
      for (const side of edges) expect(side).toMatchObject({ top: art.top, height: art.height });
    }
  } finally {
    os.restore();
  }
});

test("the glass lands on the picture's own screen", () => {
  // Read off the stills: the wide screen's inner edges, in the 2916 by 1620 picture.
  const { art, glass } = frame(1440, 900);
  const k = 2916 / art.width;
  expect((glass.left - art.left) * k).toBeCloseTo(1058.6, 0);
  expect((glass.top - art.top) * k).toBeCloseTo(532.3, 0);
  expect((glass.top + glass.height - art.top) * k).toBeCloseTo(1099, 0);
});

test.each(WIDE)("the wide cabinet's sign and hatch show, with the club beside it, at %ix%i", (w, h) => {
  const { art, glass, sign, rackTop } = frame(w, h);
  const unit = art.height / 10;
  expect(sign.y - 0.4 * unit).toBeGreaterThan(0);
  expect(glass.top + glass.height + 0.77 * unit).toBeLessThan(rackTop);
  expect(glass.left - 0.3 * unit).toBeGreaterThan(80);
  expect(art.left).toBeLessThanOrEqual(0);
});

test("a sideways phone's shop stands clear of its notch and of the header", () => {
  const insets = { top: 0, bottom: 21, left: 59, right: 59 };
  const { left, panel, headerWidth } = frame(844, 390, { insets });
  expect(panel.left).toBeGreaterThanOrEqual(left + headerWidth);
  expect(panel.left + panel.width).toBeLessThanOrEqual(844 - 59);
});

test("the shop drops under the header where both can't share a row", () => {
  const { panel, headerBottom } = frame(568, 320);
  expect(panel.top).toBeGreaterThan(headerBottom);
});

test("Android's navigation bar and large text leave the shop room", () => {
  const nav = frame(320, 568, { insets: { ...NONE, bottom: 48 } });
  expect(nav.panel.top + nav.panel.height).toBeLessThan(nav.rackTop);
  const large = frame(390, 844, { fontScale: 2 });
  expect(large.inGlass).toBe(false);
  expect(large.panel.height).toBeGreaterThan(frame(390, 844).panel.height);
});
