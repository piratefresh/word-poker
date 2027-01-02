import { clubLayout } from "./club-layout";

test.each([
  [375, 667, { compact: false, pointsBeside: false, sevenUp: false, wide: false }],
  [390, 844, { compact: false, pointsBeside: false, sevenUp: false, wide: false }],
  [844, 390, { compact: true, pointsBeside: true, sevenUp: true, wide: true }],
  [820, 1180, { compact: false, pointsBeside: true, sevenUp: true, wide: false }],
  [1024, 768, { compact: false, pointsBeside: false, sevenUp: true, wide: true }],
  [1440, 900, { compact: false, pointsBeside: true, sevenUp: true, wide: true }],
])("%i × %i", (width, height, expected) => {
  const layout = clubLayout(width, height);
  expect(layout).toMatchObject(expected);
  const used = layout.wide ? layout.caseWidth + layout.earnWidth : layout.caseWidth;
  expect(used + layout.drape * 2).toBeLessThanOrEqual(width);
});

test("a notch is covered by the curtain, not added to it", () => {
  expect(clubLayout(852, 393, 59)).toMatchObject({ compact: true, drape: 59 });
});
