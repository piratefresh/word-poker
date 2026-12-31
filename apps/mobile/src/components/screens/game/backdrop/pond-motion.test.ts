import { createRng } from "@wordpoker/game-rules";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Mesh, PerspectiveCamera, Raycaster, Texture, Vector3 } from "three";
import { type GLTF, GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

import { pondMotion } from "./pond-motion";

let model: GLTF;

beforeAll(async () => {
  const bytes = readFileSync(join(__dirname, "../../../../../../../art/skins/lily-pad-lounge/lily-pad-lounge.glb"));
  // Jest has no image decoder. Use the actual geometry, cameras, morphs and animation tracks.
  const loader = new GLTFLoader().register(() => ({
    name: "TestTextures",
    loadTexture: async () => new Texture(),
  }));
  model = await loader.parseAsync(new Uint8Array(bytes).buffer, "");
});

function pond(layout: string, seed: number) {
  const root = model.scenes.find(scene => scene.name === layout)?.children[0].clone();
  const camera = root?.getObjectByProperty("isPerspectiveCamera", true);
  if (!root || !(camera instanceof PerspectiveCamera)) throw new Error("Missing camera");
  const surface = root.getObjectByName(root.name + "Pond");
  if (!surface) throw new Error("Missing lily pad");
  const swim = pondMotion(root, camera, createRng(seed));
  root.updateMatrixWorld();
  const eye = camera.getWorldPosition(new Vector3());
  const ray = new Raycaster();

  return (seconds: number, name: string, checkCover = true) => {
    swim(seconds);
    const fish = root.getObjectByName(root.name + name);
    const body = fish?.getObjectByName(root.name + name + "Body");
    if (!fish || !(body instanceof Mesh)) throw new Error("Missing fish");
    const center = fish.getWorldPosition(new Vector3());
    let covered = false;
    if (checkCover) {
      ray.set(eye, center.clone().sub(eye).normalize());
      ray.far = eye.distanceTo(center);
      covered = ray.intersectObject(surface, false).length > 0;
    }
    return {
      center,
      visible: fish.visible && body.visible,
      covered,
      stroke: body.morphTargetInfluences?.slice(),
    };
  };
}

describe.each(["Portrait", "Landscape"])("%s pond", layout => {
  test.each(["Koi", "Gold"])("%s swims under the mesh and emerges again", name => {
    const pose = pond(layout, 1344);
    const first = pose(0, name);
    expect(first.covered).toBe(false);
    expect(pose(0.2, name).stroke).not.toEqual(first.stroke);
    let last = first.center;
    let under = first.covered;
    let dives = 0;
    let returns = 0;
    let farthest = 0;
    // Check continuity every idle frame. Raycast against the full mesh twice a second.
    for (let i = 1; i <= 40 * 30; ++i) {
      const checkCover = i % 15 === 0;
      const frame = pose(i / 30, name, checkCover);
      farthest = Math.max(farthest, frame.center.distanceTo(last));
      last = frame.center;
      if (checkCover) {
        expect(frame.visible).toBe(true);
        if (frame.covered && !under) dives++;
        if (!frame.covered && under) returns++;
        under = frame.covered;
      }
    }
    expect(dives).toBeGreaterThanOrEqual(2);
    expect(returns).toBeGreaterThanOrEqual(2);
    expect(farthest).toBeLessThan(0.1);
  });

  test("a paused clock holds the same pose and a fresh random stream changes the route", () => {
    const pose = pond(layout, 7);
    const first = pose(1, "Koi");
    expect(pose(1, "Koi")).toEqual(first);
    expect(pond(layout, 41)(1, "Koi").center).not.toEqual(first.center);
  });

  test("skipping and rewinding frames does not reroll a swim", () => {
    const full = pond(layout, 2026);
    const skip = pond(layout, 2026);
    for (let i = 0; i < 60; ++i) full(i, "Gold", false);
    expect(skip(60, "Gold")).toEqual(full(60, "Gold"));
    expect(skip(0, "Koi")).toEqual(pond(layout, 2026)(0, "Koi"));
  });
});
