import { friendsLayout, releaseTop } from "./friends-layout";

const none = { left: 0, right: 0, top: 0 };

test.each([[390, 844], [375, 667], [820, 1180], [390, 350]])(
  "upright %i × %i keeps the full width even with the keyboard", (width, height) => {
    const layout = friendsLayout({ width, height }, none, 44);
    expect(layout.door.view).toBe("portrait");
    expect(layout.columnWidth).toBe(width);
    expect(layout.rest).toBe(Math.round(height * 0.39));
    expect(layout.raised).toBe(74);
  },
);

test.each([[1024, 768], [1440, 900], [844, 390]])("fixed board at %i × %i clears the header", (width, height) => {
  const layout = friendsLayout({ width, height }, { top: 0, left: 44, right: 44 }, 44);
  expect(layout.door.view).toBe(height === 390 ? "short" : "landscape");
  expect(layout.right).toBeGreaterThanOrEqual(44);
  expect(layout.rest).toBe(layout.raised);
  expect(layout.headerWidth + layout.columnWidth + layout.right).toBe(width);
});

test("a measured header and safe area leave the clip reachable and the sign below the count", () => {
  const layout = friendsLayout({ width: 390, height: 844 }, { ...none, top: 52 }, 70);
  expect(layout.raised).toBeGreaterThan(52 + 70);
  expect(layout.door.top).toBeGreaterThan(0);
  expect(layout.signBottom).toBeLessThan(layout.rest);
});

test("the clipboard keeps a partial drag, ignores stale speed and gives fresh flicks priority", () => {
  const release = (top: number, speed = 0, idleMs = 0) => releaseTop(top, 74, 329, speed, idleMs);
  expect(release(209, -900, 110)).toBe(209);
  expect(release(105)).toBe(74);
  expect(release(114)).toBe(114);
  expect(release(310)).toBe(329);
  expect(release(329 - 28, -800)).toBe(74);
  expect(release(74 + 28, 800)).toBe(329);
});
