import { headerBox } from "./home-frame";
import { homeBoards } from "./street-boards";
import { homeStreet, noticeSlot } from "./street-art";

/** [width, height, the rack's top]: the eight reference sizes, then the awkward ones. */
const SIZES = [
  [375, 667, 603],
  [390, 844, 764],
  [667, 375, 311],
  [844, 390, 326],
  [820, 1180, 1089],
  [1024, 768, 683],
  [1280, 800, 711],
  [1440, 900, 800],
  [360, 800, 720],
  [600, 600, 536],
  [800, 790, 702],
  [900, 529, 465],
  [900, 530, 466],
  [960, 412, 348],
  [2560, 1080, 960],
] as const;

const NO_INSETS = { top: 0, left: 0, right: 0 };

test.each(SIZES)("frames the sign and the door at %i × %i", (width, height, rackTop) => {
  const { art, sign, door, doorLeft, doorstep } = homeStreet({ width, height }, rackTop, headerBox({ width, height }, NO_INSETS));

  expect(sign.left).toBeGreaterThan(4);
  expect(sign.left + sign.width).toBeLessThan(width - 4);
  expect(sign.top).toBeGreaterThan(4);
  expect(doorLeft).toBeGreaterThan(0);
  expect(door.x).toBeLessThan(width);
  expect(doorstep).toBeLessThanOrEqual(rackTop);

  // No bare strip at the sides; at the foot only the rack may hide one. One above is plain sky.
  expect(art.left).toBeLessThanOrEqual(0);
  expect(art.left + art.width).toBeGreaterThanOrEqual(width - 0.01);
  expect(art.top + art.height).toBeGreaterThanOrEqual(rackTop);
});

test("only a sideways window under 530 tall gets the compact street", () => {
  expect(homeStreet({ width: 900, height: 529 }, 465, headerBox({ width: 900, height: 529 }, NO_INSETS)).compact).toBe(true);
  expect(homeStreet({ width: 900, height: 530 }, 466, headerBox({ width: 900, height: 530 }, NO_INSETS)).compact).toBe(false);
  expect(homeStreet({ width: 400, height: 500 }, 436, headerBox({ width: 400, height: 500 }, NO_INSETS)).compact).toBe(false);
});

test("a sideways phone slides the street up to clear the doorstep", () => {
  // The prototype's measured lift (`rise` in its proof.json).
  const { art } = homeStreet({ width: 667, height: 375 }, 311, headerBox({ width: 667, height: 375 }, NO_INSETS));
  expect(-art.top - (art.height - 375) / 2).toBeCloseTo(10.05, 1);
});

/** Header rows: the usual one, and one grown by enlarged text. */
const HEADERS = SIZES.flatMap(([w, h, rack]) => [0, 59].flatMap((inset) => [48, 58].map((row) => [w, h, rack, inset, row] as const)))
  // Only a phone held upright has the deep inset.
  .filter(([w, h, , inset]) => inset === 0 || w < h);

test.each(HEADERS)("keeps the header and notices off the sign and boards at %i × %i, rack %i, inset %i, row %i", (width, height, rackTop, inset, row) => {
  const window = { width, height };
  const header = headerBox(window, { ...NO_INSETS, top: inset }, row);
  const street = homeStreet(window, rackTop, header);
  const { sign, beside } = street;

  if (beside === undefined) expect(sign.top).toBeGreaterThanOrEqual(header.bottom + 7.9);
  else {
    expect(beside).toBeGreaterThanOrEqual(header.pills);
    expect(header.right - beside).toBeGreaterThan(sign.left + sign.width);
    // The avatar stands on the other side.
    expect(sign.left).toBeGreaterThan(20 + header.pills / 3);
  }

  const boardsTop = homeBoards(street, rackTop, false).top;
  const avatarBottom = header.bottom - (row - 48) * (header.pills / 128);
  const slot = noticeSlot(street, { avatar: { right: 64, bottom: avatarBottom }, boardsTop, minHeight: 44, left: 20, right: width - 20, width: 420 });
  expect(slot.height).toBeGreaterThanOrEqual(44 * (header.pills / 128));
  expect(slot.width).toBeGreaterThanOrEqual(Math.min(320, width - 40));
  expect(slot.left).toBeGreaterThanOrEqual(20);
  expect(slot.left + slot.width).toBeLessThanOrEqual(beside === undefined ? width - 20 : sign.left + sign.width + 0.01);
});

/** Sideways phones with a browser's bars taken off, then a desktop zoomed to 200%. */
const SHORT = [[672, 261, 197], [784, 263, 199], [844, 300, 236], [568, 320, 256], [667, 331, 267], [932, 340, 276], [740, 360, 296], [512, 384, 320]] as const;

test.each(SHORT)("keeps the sign, boards, header and notices apart at %i × %i", (width, height, rackTop) => {
  const header = headerBox({ width, height }, NO_INSETS);
  const street = homeStreet({ width, height }, rackTop, header);
  const { sign, beside } = street;
  if (beside === undefined) expect(sign.top).toBeGreaterThanOrEqual(header.bottom);
  for (const done of [false, true]) {
    const { boards, top } = homeBoards(street, rackTop, done);
    for (const step of boards.flatMap(({ steps }) => steps)) {
      expect(step.height).toBeGreaterThan(47.9);
      if (step.left < 64) expect(step.top).toBeGreaterThanOrEqual(NO_INSETS.top + 64);
    }
    const faces = boards.flatMap(({ face }) => [...face.matchAll(/ (-?[\d.]+)/g)].map((match) => Number(match[1])));
    expect(Math.min(...faces)).toBeGreaterThanOrEqual(sign.top + sign.height);
    const avatar = { right: 64, bottom: header.bottom };
    const slot = noticeSlot(street, { avatar, boardsTop: top, minHeight: 44, left: 20, right: width - 20, width: 420 });
    expect(slot.height).toBeGreaterThanOrEqual(44);
    expect(slot.top).toBeGreaterThanOrEqual(4);
    expect(slot.top + slot.height).toBeLessThanOrEqual(top);
    expect(slot.width).toBeGreaterThan(240);
    if (slot.top < avatar.bottom) expect(slot.left).toBeGreaterThan(avatar.right);
  }
});
