import { Vector3 } from "three";

import { headerBox } from "./home-frame";
import { HOME_NAV_TAB_RISE, homeNavScale } from "./home-nav-rack";
import { homeStreet } from "./street-art";
import { homeBoards, wallPlane, type Board } from "./street-boards";
import { streetCamera } from "./street-camera";

/** [width, height, the rack's top], as in street-art.test.ts, then a small Android phone. */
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
  [360, 640, 528],
  [672, 261, 197],
  [844, 300, 236],
] as const;
const NO_INSETS = { top: 0, left: 0, right: 0 };
/** Upright windows again under a deep notch, where the street shrinks to clear the header. */
const CASES = SIZES.flatMap(([w, h, rack]) => (w < h ? [0, 59] : [0]).flatMap((top) => [[w, h, rack, false, top], [w, h, rack, true, top]] as const));

const points = (path: string) =>
  path.slice(1, -1).split("L").map((pair) => pair.split(" ").map(Number));
/** The board whose steps hold a point, which is what a touch there presses. */
const hit = (boards: Board[], x: number, y: number) =>
  boards.filter(({ steps }) =>
    steps.some((s) => x >= s.left && x < s.left + s.width && y >= s.top && y < s.top + s.height),
  ).map(({ key }) => key);

test.each(CASES)("hangs the boards clear of the door and rack at %i × %i, rack %i, tutorial done %s, inset %i", (width, height, rackTop, done, top) => {
  const street = homeStreet({ width, height }, rackTop, headerBox({ width, height }, { ...NO_INSETS, top }));
  const { boards } = homeBoards(street, rackTop, done);
  const drawn = boards.flatMap(({ lip, face }) => [...points(lip), ...points(face)]);
  const xs = drawn.map(([x]) => x);
  const ys = drawn.map(([, y]) => y);

  expect(Math.min(...xs)).toBeGreaterThan(4);
  expect(Math.max(...xs)).toBeLessThan(street.doorLeft - 4);
  expect(Math.min(...ys)).toBeGreaterThan(street.sign.top + street.sign.height + 8);
  const raisedTab = rackTop - HOME_NAV_TAB_RISE * Math.max(1, homeNavScale({ width, height }));
  expect(Math.max(...ys)).toBeLessThan(raisedTab - 8);
  expect(Math.max(...boards.map(({ box }) => box.top + box.height))).toBeLessThan(raisedTab);
});

test.each(CASES)("gives each board its own touch area at %i × %i, rack %i, tutorial done %s, inset %i", (width, height, rackTop, done, inset) => {
  const { boards } = homeBoards(homeStreet({ width, height }, rackTop, headerBox({ width, height }, { ...NO_INSETS, top: inset })), rackTop, done);

  for (const { steps, box } of boards) {
    for (const step of steps) expect(step.height).toBeGreaterThanOrEqual(48);
    expect(box.width).toBeGreaterThanOrEqual(48);
  }
  // Everything painted for a board, corners included, answers as that board and no other.
  for (const { key, lip, face, label, letter } of boards) {
    for (const [x, y] of [...points(lip), ...points(face), [label.x, label.y], [letter.x, letter.y]]) {
      expect(hit(boards, x, y).filter((other) => other !== key)).toEqual([]);
    }
    expect(hit(boards, label.x, label.y)).toEqual([key]);
  }
  // No point answers twice.
  const all = boards.map(({ box }) => box);
  const [left, top] = [Math.min(...all.map((b) => b.left)), Math.min(...all.map((b) => b.top))];
  for (let x = left; x < Math.max(...all.map((b) => b.left + b.width)); x += 7) {
    for (let y = top; y < Math.max(...all.map((b) => b.top + b.height)); y += 3) {
      expect(hit(boards, x, y).length).toBeLessThanOrEqual(1);
    }
  }
});

test.each([320, 331])("Home keeps readable boards when a 320-wide window shrinks to %i behind Store", (height) => {
  const window = { width: 320, height };
  const rackTop = height - 88;
  const street = homeStreet(window, rackTop, headerBox(window, { ...NO_INSETS, top: 28 }));
  const { boards } = homeBoards(street, rackTop, false);

  for (const { label, letter, box, steps } of boards) {
    expect(label.size).toBeGreaterThanOrEqual(12);
    expect(letter.size).toBeGreaterThanOrEqual(12);
    expect(box.width).toBeGreaterThanOrEqual(48);
    for (const step of steps) expect(step.height).toBeGreaterThanOrEqual(48);
  }
});

test("a sideways phone puts Solo and Tutorial on one row, and Solo takes it over", () => {
  const street = homeStreet({ width: 667, height: 375 }, 311, headerBox({ width: 667, height: 375 }, NO_INSETS));
  const find = (done: boolean, key: string) => homeBoards(street, 311, done).boards.find((board) => board.key === key);
  const [solo, tutorial] = [find(false, "solo")!, find(false, "tutorial")!];
  expect(solo.box.left + solo.box.width).toBeCloseTo(tutorial.box.left);
  expect(Math.abs(solo.label.y - tutorial.label.y)).toBeLessThan(20);
  expect(find(true, "tutorial")).toBeUndefined();
  expect(find(true, "solo")!.box.width).toBeCloseTo(solo.box.width + tutorial.box.width);
});

test("the rails end with the stack, so they shorten once Tutorial has gone", () => {
  const street = homeStreet({ width: 390, height: 844 }, 764, headerBox({ width: 390, height: 844 }, NO_INSETS));
  const foot = (done: boolean) => Math.max(...points(homeBoards(street, 764, done).rails[0].body).map(([, y]) => y));
  expect(foot(false) - foot(true)).toBeGreaterThan(48);
});

test.each([[390, 844, 764], [667, 375, 311], [1440, 900, 800]])("projects the wall as the live street does at %i × %i", (width, height, rackTop) => {
  const street = homeStreet({ width, height }, rackTop, headerBox({ width, height }, NO_INSETS));
  const camera = streetCamera(street, { width, height });
  for (const [x, y] of [[-4, 3.39], [-1, 1]]) {
    const live = new Vector3(x, y, 0.01).project(camera);
    const [u, v, w] = wallPlane(street).map((row) => row[0] * x + row[1] * y + row[2]);
    expect(u / w).toBeCloseTo(((live.x + 1) * width) / 2, 1);
    expect(v / w).toBeCloseTo(((1 - live.y) * height) / 2, 1);
  }
});
