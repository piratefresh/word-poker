import { render } from "@testing-library/react-native";
import { createRng } from "@wordpoker/game-rules";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactNode } from "react";
import { Mesh, PerspectiveCamera, Raycaster, Texture, Vector3 } from "three";
import { type GLTF, GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

import { TABLE_SKINS } from "@/features/table/table-preferences";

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

describe("Lily Pad Lounge at the table", () => {
  // Run the actual table with the parsed GLB. Only the native GPU surface is absent.
  for (const { id } of TABLE_SKINS) {
    jest.doMock(`../../../../../../../art/skins/${id}/${id}.glb`, () => 1);
  }
  const canvas = jest.fn(({ children }: { camera: PerspectiveCamera; children: ReactNode }) => children);
  const state = {
    invalidate: jest.fn(),
    gl: { domElement: { addEventListener: jest.fn(), removeEventListener: jest.fn() } },
  };
  const useFrame = jest.fn((_draw: (state: { camera: PerspectiveCamera }, delta: number) => void) => {});
  jest.doMock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 28 }) }));
  jest.doMock("./scene-canvas", () => ({
    SceneCanvas: canvas,
    useModel: () => model,
    useFrame,
    useThree: (select: (store: typeof state) => unknown) => select(state),
  }));
  jest.doMock("./scene-motion", () => ({ IDLE_FPS: 30 }));
  const { default: TableCanvas } = jest.requireActual<typeof import("./table-canvas")>("./table-canvas");
  const table = (width: number, height: number, animate = false, raiseOpen = false) => createElement(TableCanvas, {
    width, height, skin: "lily-pad-lounge", handId: "one", stage: "flop", results: false,
    animate, reduced: !animate, raiseOpen, sittingOut: false, sound: false, toast: false,
    onReady: jest.fn(), onFail: jest.fn(), onToastEnd: jest.fn(),
  });
  const fish = (layout: string) => {
    const root = canvas.mock.calls.at(-1)?.[0].camera.parent;
    expect(root?.name).toBe(layout);
    return ["Koi", "Gold"].map(name => {
      const body = root?.getObjectByName(layout + name + "Body");
      if (!(body instanceof Mesh) || !body.parent) throw new Error("Missing swimmer");
      return [body.parent.position.clone(), body.parent.quaternion.clone(), body.morphTargetInfluences?.slice()];
    });
  };
  test("rotating the table and back preserves both fish when motion is paused", async () => {
    const screen = await render(table(390, 844));
    const portrait = fish("Tall");
    await screen.rerender(table(844, 390));
    const landscape = fish("Wide");
    await screen.rerender(table(390, 844));
    expect(fish("Tall")).toEqual(portrait);
    await screen.rerender(table(844, 390));
    expect(fish("Wide")).toEqual(landscape);
  });

  test.each([[667, 375], [844, 390]])("Raise covers the fish only behind the slider at %i points", async (width, height) => {
    const screen = await render(table(width, height));
    const camera = canvas.mock.calls.at(-1)?.[0].camera;
    if (!camera?.parent) throw new Error("Missing pond camera");
    const layers = () => camera.parent?.children.filter(part => part.visible && part.name.endsWith("Raise"));
    expect(layers()).toHaveLength(0);
    const before = fish("Wide");
    await screen.rerender(table(width, height, false, true));
    expect(fish("Wide")).toEqual(before);
    expect(layers()).toHaveLength(1);
    const layer = layers()?.[0];
    if (!(layer instanceof Mesh)) throw new Error("Missing reflection");
    camera.parent.updateMatrixWorld();
    const { position, color } = layer.geometry.attributes;
    let edge = width;
    for (let i = 0; i < position.count; ++i) {
      if (color.getW(i) < 1) continue;
      const point = new Vector3().fromBufferAttribute(position, i).applyMatrix4(layer.matrixWorld).project(camera);
      edge = Math.min(edge, (1 + point.x) * width / 2);
    }
    // The slider panel reaches 123 points in from the right edge on both phones.
    expect(edge).toBeLessThanOrEqual(width - 123);
    expect(edge).toBeGreaterThan(width - 128);
  });

  test("a landscape status bar leaves both swimmers clear of Practice and Help", async () => {
    const random = jest.spyOn(Math, "random").mockImplementation(createRng(1344));
    try {
      await render(table(844, 390, true));
    } finally {
      random.mockRestore();
    }
    const camera = canvas.mock.calls.at(-1)?.[0].camera;
    const draw = useFrame.mock.calls.at(-1)?.[0];
    if (!camera?.parent || !draw) throw new Error("Missing pond camera");
    const bodies = ["WideGoldBody", "WideKoiBody"].map(name => {
      const body = camera.parent?.getObjectByName(name);
      if (!(body instanceof Mesh)) throw new Error("Missing " + name);
      return body;
    });
    // Project the flexing fins too. These are the badge and button bounds with a 28-point top inset.
    const point = new Vector3();
    for (let step = 0; step < 200; step++) {
      draw({ camera }, 0.1);
      camera.parent.updateMatrixWorld();
      for (const body of bodies) {
        for (let i = 0; i < body.geometry.attributes.position.count; i += 7) {
          body.getVertexPosition(i, point).applyMatrix4(body.matrixWorld).project(camera);
          const x = (1 + point.x) * 422;
          const y = (1 - point.y) * 195;
          if (x > 91 && x < 190 && y > 70 && y < 100) throw new Error(body.name + " behind Practice");
          if (Math.hypot(x - 772, y - 58) < 16) throw new Error(body.name + " behind Help");
        }
      }
    }
  });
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
