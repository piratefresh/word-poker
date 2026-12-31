import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  Box3,
  MathUtils,
  Quaternion,
  Texture,
  Vector3,
  type Group,
  type BufferGeometry,
  type Mesh,
  type MeshBasicMaterial,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

import { offlineOpening } from "@/features/offline/offline-opening";

import { clubRoom } from "./club-room";
import { LAND, SLOT, SoloClock } from "./solo-clock";
import { soloLayout } from "./solo-layout";

let model: Group;
const zero = { top: 0, right: 0, bottom: 0, left: 0 };
const phone = soloLayout({ width: 390, height: 844 }, zero, 756, false);

beforeAll(async () => {
  const file = readFileSync(join(__dirname, "../../../../../assets/models/solo-club.glb"));
  // No image decoder in Jest. Still exercise the actual rig, UVs, materials and cameras.
  const loader = new GLTFLoader().register(() => ({
    name: "TestTextures",
    loadTexture: async () => new Texture(),
  }));
  model = (await loader.parseAsync(new Uint8Array(file).buffer, "")).scene;
});

test.each([30, 60, 120])("the glove turns smoothly and follows the hinged brim at %i Hz", (hz) => {
  const view = clubRoom(model, offlineOpening(1).tile);
  view.fit(phone);
  const clock = new SoloClock();
  clock.kind = "visor";
  const hand = view.scene.getObjectByName("palm_0")!;
  const visor = view.scene.getObjectByName("visor")!;
  const previous = new Quaternion();
  let peak = 0,
    gap = 0;
  for (let i = 0; i <= SLOT * hz; i++) {
    clock.time = clock.idle = i / hz;
    view.draw(phone, clock);
    if (i) peak = Math.max(peak, MathUtils.radToDeg(previous.angleTo(hand.quaternion)));
    previous.copy(hand.quaternion);
    if (clock.idle >= 2.314 && clock.idle <= 2.774) {
      const fingers = hand.localToWorld(new Vector3(0.022, -0.161, 0).divideScalar(1.2));
      const brim = visor.localToWorld(new Vector3(-0.105, 0.014, 0.092));
      gap = Math.max(gap, fingers.distanceTo(brim));
    }
  }
  expect(peak * hz).toBeCloseTo(171, 0);
  expect(gap).toBeLessThan(1e-6);
  view.dispose();
});

test.each(["visor", "lamp", "flip"] as const)(
  "%s seeks cleanly and leaves the same pose at each end",
  (kind) => {
    const view = clubRoom(model, offlineOpening(127).tile);
    view.fit(phone);
    const clock = new SoloClock();
    clock.kind = kind;
    const sample = (t: number) => {
      clock.time = clock.idle = t;
      view.draw(phone, clock);
      view.scene.updateMatrixWorld(true);
      const pose: number[] = [];
      view.scene.traverse((node) =>
        pose.push(...node.matrixWorld.elements.map((n) => Math.round(n * 1e6) + 0)),
      );
      return {
        pose,
        camera: [...view.camera.matrixWorld.elements, ...view.camera.projectionMatrix.elements],
      };
    };
    const start = sample(0);
    const reach = sample(kind === "flip" ? 1.64 : 2.49);
    expect(reach.pose).not.toEqual(start.pose);
    expect(reach.camera).toEqual(start.camera);
    expect(sample(SLOT)).toEqual(start);
    expect(sample(clock.length)).toEqual(start);
    expect(sample(kind === "flip" ? 1.64 : 2.49)).toEqual(reach);
    view.dispose();
  },
);

test.each([
  [1, "I1", null],
  [127, "W5", null],
  [62, "?10/5", "double-letter"],
  [53, "G3", "triple-letter"],
] as const)("seed %i holds one stable face through the lamp check", (seed, label, badge) => {
  const view = clubRoom(model, offlineOpening(seed).tile);
  view.fit(phone);
  const clock = new SoloClock();
  clock.kind = "lamp";
  const tiles = view.scene.getObjectsByProperty("name", "tile");
  expect(tiles).toHaveLength(1);
  const [piece] = tiles;
  const mesh = (name: string) => piece.getObjectByName(name)! as Mesh<BufferGeometry, MeshBasicMaterial>;
  const palm = view.scene.getObjectByName("palm_1")!;
  const resting = view.scene.getObjectByName("palm_0")!;
  const glint = mesh("glint");
  function print(name: string) {
    const face = mesh(name);
    if (!face.visible) return null;
    const offset = face.material.map!.offset;
    return piece.userData.faces[Math.floor(offset.y * 5) * 8 + Math.floor(offset.x * 8)];
  }
  // The lower edge of the letter pivots on one spot just past the base of the fingers.
  const edge = new Vector3(0, -0.099, 0.01).applyAxisAngle(new Vector3(1, 0, 0), 0.1 - Math.PI / 2);
  function at(t: number) {
    clock.time = clock.idle = t;
    view.draw(phone, clock);
    expect(print("front")).toBe(label);
    expect(print("badge")).toBe(badge);
    const support = new Vector3(0, -0.078, 0)
      .applyQuaternion(palm.quaternion)
      .add(palm.position)
      .add(new Vector3(0, 0.029, 0.01));
    const bottom = edge.clone().applyQuaternion(piece.quaternion).add(piece.position);
    expect(bottom.distanceTo(support)).toBeLessThan(0.00001);
    expect(resting.position.y).toBeCloseTo(0.8107, 5);
    return { visible: glint.visible, offset: glint.material.map!.offset.x };
  }
  expect(at(2.1).visible).toBe(false);
  const start = at(2.29),
    end = at(2.5);
  expect(start.visible && end.visible).toBe(true);
  expect(end.offset).toBeLessThan(start.offset);
  expect(at(2.7).visible).toBe(false);
  expect(at(2.29)).toEqual(start);
  view.dispose();
});

// Measured against word-builder-place-0 in the playable Expo web route, including rotation.
test.each([
  [390, 844, 32, 561, 44, 60],
  [375, 667, 38.5, 428, 34, 46],
  [820, 1180, 204.6, 866.9, 50.1, 68.3],
  [844, 390, 253, 272, 44, 60],
  [667, 375, 178.5, 266.6, 40, 54.5],
  [1440, 900, 512.5, 755.5, 55, 75],
])("the last projected face lands in the live rack at %i × %i", (width, height, x, y, w, h) => {
  const layout = soloLayout({ width, height }, zero, height - 88, false);
  const view = clubRoom(model, offlineOpening(23).tile);
  const clock = new SoloClock();
  clock.sit(true);
  clock.settle();
  clock.startDeal();
  clock.advance(LAND);
  view.fit(layout);
  view.draw(layout, clock);
  view.scene.updateMatrixWorld(true);
  const box = new Box3().setFromObject(view.scene.getObjectByName("front")!, true);
  const a = box.min.project(view.camera),
    b = box.max.project(view.camera);
  const bounds = [
    ((1 + a.x) * width) / 2,
    ((1 - a.y) * height) / 2,
    ((b.x - a.x) * width) / 2,
    ((a.y - b.y) * height) / 2,
  ];
  [x, y, w, h].forEach((value, i) => expect(Math.abs(value - bounds[i])).toBeLessThan(0.12));

  const cloth = view.scene.getObjectByName("mat")!;
  const center = cloth.getWorldPosition(new Vector3()).project(view.camera);
  const mat = layout.slot.mat;
  expect(((1 + center.x) * width) / 2).toBeCloseTo(mat.x + mat.width / 2);
  expect(((1 - center.y) * height) / 2).toBeCloseTo(mat.y + mat.height / 2);
  view.dispose();
});
