import { Vector3 } from "three";

import { headerBox } from "./home-frame";
import { homeStreet } from "./street-art";
import { streetCamera, walkIn } from "./street-camera";

/** The doorway's middle and the top of the wall above it, in the model's metres. */
const DOOR = [0, 1.05, 0] as const;
const WALL_TOP = [0, 3.4, 0] as const;

const SIZES = [
  [375, 667, 603],
  [390, 844, 764],
  [667, 375, 311],
  [820, 1180, 1089],
  [1440, 900, 800],
  [600, 600, 536],
  [960, 412, 348],
] as const;

const setUp = (width: number, height: number, rackTop: number) => {
  const street = homeStreet({ width, height }, rackTop, headerBox({ width, height }, { top: 0, left: 0, right: 0 }));
  return { street, camera: streetCamera(street, { width, height }) };
};

test.each(SIZES)("the live door stands on the still's at %i × %i", (width, height, rackTop) => {
  const { street, camera } = setUp(width, height, rackTop);
  const onScreen = (at: readonly [number, number, number]) => {
    const { x, y } = new Vector3(...at).project(camera);
    return { x: ((x + 1) * width) / 2, y: ((1 - y) * height) / 2 };
  };

  expect(onScreen(DOOR).x).toBeCloseTo(street.door.x, 1);
  expect(onScreen(DOOR).y).toBeCloseTo(street.door.y, 1);
  expect(onScreen(WALL_TOP).y).toBeCloseTo(street.wallTop, 1);
});

test.each(SIZES)("the walk leaves the still without a jump and ends inside, facing the table, at %i × %i", (width, height, rackTop) => {
  const { street, camera } = setUp(width, height, rackTop);
  const window = { width, height };
  const door = () => new Vector3(...DOOR).project(camera);
  const rest = door();
  const restView = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse);

  walkIn(camera, street, window, 0.001);
  expect(door().distanceTo(rest)).toBeLessThan(0.002);

  // The doorway, at eye level, stays on screen until the last step.
  const opening = () => new Vector3(0, 1.26, 0).project(camera);
  for (let t = 0.05; t < 1; t += 0.05) {
    walkIn(camera, street, window, t);
    if (camera.position.z < 0.6) break;
    expect(Math.abs(opening().x)).toBeLessThan(1);
    expect(Math.abs(opening().y)).toBeLessThan(1);
  }

  walkIn(camera, street, window, 1);
  expect(camera.position.z).toBeCloseTo(-0.26, 5);
  const ahead = new Vector3(0, 1.26, -1).project(camera);
  expect(ahead.x).toBeCloseTo(0, 5);
  expect(ahead.y).toBeCloseTo(0, 5);

  walkIn(camera, street, window, 0);
  expect(camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse).elements).toEqual(restView.elements);
});
