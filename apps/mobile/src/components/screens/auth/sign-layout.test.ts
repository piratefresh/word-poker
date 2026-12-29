import { bulbSpots, SIGN_MARGIN, signLayout } from "./sign-layout";

const SIZES = [
  [320, 568],
  [390, 844],
  [375, 667],
  [820, 1180],
  [1024, 768],
  [1440, 900],
  [1920, 1080],
  [2560, 1080],
  [1920, 600],
  [840, 870],
  [1000, 1000],
  [1000, 999],
  [844, 390],
  [932, 430],
] as const;

test.each(SIZES.flatMap(([width, height]) => [0, 59].map((safeTop) => [width, height, safeTop] as const)))(
  "%i×%i under a %i point notch: the street covers the whole window",
  (width, height, safeTop) => {
    const { street } = signLayout(width, height, safeTop);
    expect(street.left).toBeLessThanOrEqual(0.001);
    expect(street.top).toBeLessThanOrEqual(0);
    expect(street.left + street.width).toBeGreaterThanOrEqual(width);
    expect(street.top + street.height).toBeGreaterThanOrEqual(height);
  },
);

test.each(SIZES)("%i×%i: the sign fits its side of the window", (width, height) => {
  const { kind, column } = signLayout(width, height);
  expect(column).toBeGreaterThan(0);
  expect(column + SIGN_MARGIN * 2).toBeLessThanOrEqual(kind === "wide" ? width * 0.47 : width);
});

test("a phone keeps the club above the sign, and a wide window beside it", () => {
  expect(signLayout(390, 844)).toMatchObject({ kind: "tall", clear: 292 });
  expect(signLayout(1440, 900)).toMatchObject({ kind: "wide", clear: 0 });
  expect(signLayout(844, 390)).toMatchObject({ kind: "apart", clear: 0 });
});

test("a notch and home bar come out of the street, not the sign", () => {
  expect(signLayout(402, 874, 62, 34).clear).toBe(874 - 62 - 34 - 552);
});

test("bulbs run evenly round the frame", () => {
  const spots = bulbSpots(360, 326);
  expect(spots).toHaveLength(2 * 10 + 2 * 9);
  for (const { x, y } of spots) expect(x === 10 || x === 350 || y === 10 || y === 316).toBe(true);
});
