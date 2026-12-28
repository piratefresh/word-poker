import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { Group } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

import { STREET_LOOP_SECONDS, streetMotion, type StreetPart } from "./street-motion";

const FRAME = 1 / 30;
let scenes: Group[];

beforeAll(async () => {
  const file = readFileSync(join(__dirname, "../../../../assets/models/after-hours.glb"));
  const data = new Uint8Array(file).buffer;
  ({ scenes } = await new GLTFLoader().parseAsync(data, ""));
});

function street(view: string) {
  const authored = scenes.find((each) => each.name === view)!;
  const scene = authored.clone();
  const part = (name: string) => scene.getObjectByName(`${view}_${name}`) as StreetPart;
  const pose = streetMotion(part, view === "landscape");
  /** Everything a frame shows, part by part: where it stands, its shape, its light. */
  const look = (seconds: number) => {
    pose(seconds);
    scene.updateMatrixWorld();
    return Object.fromEntries(
      scene.children.concat(part("head")).filter((each) => (each as StreetPart).isMesh).map((each) => {
        const { geometry, material, matrixWorld, name } = each as StreetPart;
        const { array } = geometry.getAttribute("color");
        const { r, g, b } = material.color;
        const light = Array.from(array, (value, i) => (value / 65535) * [r, g, b, material.opacity][i % 4]);
        return [name, [...matrixWorld.elements, ...geometry.getAttribute("position").array, ...light]];
      }),
    );
  };
  return { authored, look };
}

const biggestChange = (a: Record<string, number[]>, b: Record<string, number[]>) =>
  Math.max(...Object.keys(a).map((name) => a[name].reduce((most, value, i) => Math.max(most, Math.abs(value - b[name][i])), 0)));

test.each(["portrait", "landscape"])("the %s loop runs twice without a jump at the seam or drift", (view) => {
  const { look } = street(view);
  const start = look(0);
  // No bigger a step over the seam than between any two frames of a calm moment.
  const seam = biggestChange(look(STREET_LOOP_SECONDS - FRAME), start);
  const calm = biggestChange(look(6.5), look(6.5 + FRAME));
  expect(seam).toBeLessThan(calm * 1.5);
  for (const s of [3.1, 5, 7.45, 8.6]) expect(biggestChange(look(s), look(s + STREET_LOOP_SECONDS))).toBeLessThan(1e-4);
  // Everything that Home's controls line up with stays exactly where it was.
  const later = look(8.6);
  for (const still of ["block", "scores", "street", "door", "lights", "glow"])
    expect(later[`${view}_${still}`]).toEqual(start[`${view}_${still}`]);
});

test("moving one visit's street leaves the loader's copy as it was painted", () => {
  const { authored, look } = street("landscape");
  const light = () =>
    authored.children.flatMap((each) => ((each as StreetPart).isMesh ? [...(each as StreetPart).geometry.getAttribute("color").array] : []));
  const before = light();
  look(7.45);
  expect(light()).toEqual(before);
});
