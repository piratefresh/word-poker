import { questsLayout, type Box } from "./quests-layout";

const NONE = { top: 0, right: 0, bottom: 0, left: 0 };
const lay = (width: number, height: number, { insets = NONE, fontScale = 1, walletWidth = 90 } = {}) =>
  questsLayout({ window: { width, height, fontScale }, insets, walletWidth });
const foot = (box: Box) => box.top + box.height;

test.each([
  [280, 653, 1],
  [320, 568, 1],
  [390, 844, 2],
  [540, 720, 3],
  [844, 390, 4],
  [820, 1180, 3],
  [1024, 768, 5],
  [1440, 900, 5],
])("%i × %i deals %i columns at a readable size", (width, height, columns) => {
  const { tvs } = lay(width, height);
  expect(tvs.columns).toBe(columns);
  expect(tvs.text).toBeGreaterThanOrEqual(16);
});

test("larger text gets fewer, wider TVs", () => {
  expect(lay(390, 844, { fontScale: 1.6 }).tvs.columns).toBe(1);
  expect(lay(1440, 900, { fontScale: 1.6 }).tvs.columns).toBeLessThan(5);
});

test.each([
  ["a notched phone", 393, 852, { top: 59, right: 0, bottom: 34, left: 0 }],
  ["the same phone sideways", 852, 393, { top: 0, right: 59, bottom: 21, left: 59 }],
])("%s keeps everything clear of its insets", (_name, width, height, insets) => {
  const { sign, streak, deck, hudTop, tvs } = lay(width, height, { insets });
  expect(Math.min(hudTop, sign.top)).toBeGreaterThan(insets.top);
  expect(streak.left).toBeGreaterThan(insets.left);
  expect(streak.left + streak.width).toBeLessThan(width - insets.right);
  expect(tvs.padding).toBeGreaterThan(insets.left);
  expect(foot(deck)).toBeLessThanOrEqual(height - insets.bottom);
  expect(deck.height).toBeGreaterThan(150);
});

test("the sign, the streak and the cabinet never overlap, and the sign is centred", () => {
  for (const [width, height] of [[280, 653], [390, 844], [844, 390], [1440, 900]]) {
    const { sign, streak, deck } = lay(width, height);
    expect(sign.left + sign.width / 2).toBeCloseTo(width / 2);
    expect(foot(sign)).toBeLessThanOrEqual(streak.top);
    expect(foot(streak)).toBeLessThan(deck.top);
  }
});

test("a balance too wide to sit beside the sign drops the sign below it", () => {
  const usual = lay(390, 844).sign;
  const { sign } = lay(390, 844, { walletWidth: 140 });
  expect(usual.left + usual.width).toBeLessThan(390 - 12 - 90);
  expect(sign.top).toBeGreaterThan(8 + 44);
});

test("a short phone can fit the sign between the controls without crowding the streak", () => {
  const { sign, hudTop, streak } = lay(320, 568, { walletWidth: 86 });
  expect(sign.top).toBeLessThan(hudTop + 44);
  expect(sign.left + sign.width).toBeLessThanOrEqual(320 - 12 - 86 - 8);
  expect(streak.top).toBeGreaterThan(hudTop + 44);
});
