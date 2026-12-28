import { Vector3 } from "three";

import { headerBox } from "./home-frame";
import { homeStreet } from "./street-art";
import { streetCamera } from "./street-camera";

/** The doorway's middle and the top of the wall above it, in the model's metres. */
const DOOR = [0, 1.05, 0] as const;
const WALL_TOP = [0, 3.4, 0] as const;

test.each([
  [375, 667, 603],
  [390, 844, 764],
  [667, 375, 311],
  [820, 1180, 1089],
  [1440, 900, 800],
  [600, 600, 536],
  [960, 412, 348],
])("the live door stands on the still's at %i × %i", (width, height, rackTop) => {
  const street = homeStreet({ width, height }, rackTop, headerBox({ width, height }, { top: 0, left: 0, right: 0 }));
  const camera = streetCamera(street, { width, height });
  const onScreen = (at: readonly [number, number, number]) => {
    const { x, y } = new Vector3(...at).project(camera);
    return { x: ((x + 1) * width) / 2, y: ((1 - y) * height) / 2 };
  };

  expect(onScreen(DOOR).x).toBeCloseTo(street.door.x, 1);
  expect(onScreen(DOOR).y).toBeCloseTo(street.door.y, 1);
  expect(onScreen(WALL_TOP).y).toBeCloseTo(street.wallTop, 1);
});
