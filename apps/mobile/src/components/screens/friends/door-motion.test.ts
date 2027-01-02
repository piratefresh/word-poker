import { readFileSync } from "node:fs";
import { join } from "node:path";
import { AdditiveBlending, Frustum, type Group, Matrix4, Mesh } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

import { DOOR_LOOP, doorCamera, friendsDoor } from "./door-motion";
import { friendsLayout } from "./friends-layout";

let model: Group;

beforeAll(async () => {
  const bytes = readFileSync(join(__dirname, "../../../../assets/models/friends-door.glb"));
  const data = new Uint8Array(bytes).buffer;
  model = (await new GLTFLoader().parseAsync(data, "")).scene;
});

test.each([[390, 844], [1440, 900]])("the approved door budget at %i × %i", (width, height) => {
  const { scene, pose, dispose } = friendsDoor(model);
  pose(0);
  scene.updateMatrixWorld();
  const { door } = friendsLayout({ width, height }, { left: 0, top: 0, right: 0 }, 44);
  const { camera } = doorCamera(door);
  const frustum = new Frustum().setFromProjectionMatrix(
    new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
  );
  let total = 0;
  let triangles = 0;
  let calls = 0;
  scene.traverse((part) => {
    if (!(part instanceof Mesh)) return;
    const count = part.geometry.index.count / 3;
    total += count;
    expect(part.material.vertexColors).toBe(true);
    if (part.parent!.name.endsWith("_glow")) expect(part.material.blending).toBe(AdditiveBlending);
    if (!frustum.intersectsObject(part)) return;
    triangles += count;
    calls++;
  });
  expect({ total, triangles, calls }).toEqual({ total: 20590, triangles: 20416, calls: 25 });
  dispose();
});

test("the queue, glances, lights and wave share one seamless loop and leave the cached model intact", () => {
  const { scene, pose, dispose } = friendsDoor(model);
  const part = (name: string) => scene.getObjectByName(name)!;
  expect(part("wave").parent).toBe(part("friend_2"));
  expect(part("head_friend_0").parent).toBe(part("friend_0"));
  const frame = (time: number) => {
    pose(time);
    scene.updateMatrixWorld();
    const state: number[] = [];
    scene.traverse((node) => {
      if (node instanceof Mesh) state.push(...node.matrixWorld.elements, ...node.material.color.toArray());
    });
    return state;
  };
  const initial = frame(0);
  const feet = part("friend_2").position.clone();
  expect(frame(3.5)).not.toEqual(initial);
  expect(part("friend_2").position).toEqual(feet);
  expect(part("wave").rotation.z).not.toBe(0);
  frame(8);
  expect(part("head_friend_0").rotation.x).toBeLessThan(0);
  expect(part("head_doorman").rotation.x).toBeLessThan(0.1);
  expect(frame(DOOR_LOOP)).toEqual(initial);
  const before = frame(DOOR_LOOP - 0.001);
  const after = frame(0.001);
  expect(Math.max(...before.map((n, i) => Math.abs(n - after[i])))).toBeLessThan(0.01);
  expect(model.getObjectByName("wave")!.parent).toBe(model);
  dispose();
});
