import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Platform } from "react-native";
import { Box3, Mesh, PerspectiveCamera, Vector3, type Group, type Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

import { streetMotion, type StreetPart } from "@/components/screens/home/street-motion";
import { indexedMesh } from "./arrival-art";
import { clubCamera, makeClub } from "./club";
import { createArrival } from "./store-arrival";
import { CABINET_HEIGHT, storeFrame } from "../store-frame";

afterEach(() => {
  jest.restoreAllMocks();
});

async function loadModel(name: string) {
  const bytes = readFileSync(join(__dirname, "../../../../../assets/models", name));
  return new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, "");
}

test.each([
  ["landscape", "desktop-cabinet.glb", 1440, 900],
  ["portrait", "store-machine.glb", 390, 844],
  ["landscape", "store-machine.glb", 844, 390],
] as const)("%s street and %s at %i × %i survive interruption at any cut", async (view, model, width, height) => {
  const source = await loadModel("after-hours.glb");
  const street = source.scenes.find((scene) => scene.name === view)!.clone();
  const part = (name: string) => street.getObjectByName(`${view}_${name}`) as StreetPart;
  const idle = streetMotion(part, view === "landscape");
  idle(4.2);
  const original = (group: Group) => {
    group.updateMatrixWorld();
    const parts: unknown[] = [];
    group.traverse((node) => parts.push([node.uuid, node.visible, ...node.matrixWorld.elements]));
    return parts;
  };
  const club = makeClub((await loadModel(model)).scene, model === "desktop-cabinet.glb");
  const before = original(street);
  const light = club.room.getObjectByName("bulbs_0")!.children[0] as StreetPart;
  const brightness = light.material.color.r;
  const home = new PerspectiveCamera(30, 1.6);
  const { cabinet } = layout(width, height);
  const camera = clubCamera(cabinet, { width, height });
  for (const until of [0.52, 1.08, 1.59, 2.12, 2.4]) {
    const shot = createArrival(street, club, home, camera, cabinet);
    for (const second of [0, 0.31, 0.52, 0.73, 1.08, 1.38, 1.59, 1.81, 1.87, 2.12, 2.2, 2.4]) {
      if (second > until) break;
      const frame = shot.at(second);
      expect(frame.scene).toBe(second < 1.433 ? street : club.room);
      if (second === 0.31 || second === 0.73) {
        expect(frame.camera.position.distanceTo(part("chest").position)).toBeLessThan(3.8);
        expect(frame.camera.fov).toBe(view === "portrait" ? 33 : 24);
        expect(part("chest").visible).toBe(false);
      }
      if (second === 1.08) {
        expect(street.getObjectById(club.cabinet.id)).toBe(club.cabinet);
        expect(club.cabinet.position.y).toBeGreaterThan(4);
      }
      if (second === 1.59) {
        expect(club.room.getObjectById(club.cabinet.id)).toBe(club.cabinet);
        expect(club.cabinet.position.y).toBeGreaterThan(2);
      }
      expect(light.material.color.r).toBe(brightness);
      if (model === "desktop-cabinet.glb" && second === 2.12) {
        // The two players across the felt look inwards at the crash from opposite sides.
        expect(club.room.getObjectByName("head_2")!.rotation.y).toBeGreaterThan(0.2);
        expect(club.room.getObjectByName("head_5")!.rotation.y).toBeLessThan(-0.2);
      }
      if (second >= 2.2) {
        expect(club.cabinet.position.toArray()).toEqual([0, 0, 0]);
        expect(frame.camera.projectionMatrix).toEqual(camera.projectionMatrix);
        expect(frame.camera.matrixWorld).toEqual(camera.matrixWorld);
      }
    }
    shot.dispose();
    if (model === "desktop-cabinet.glb") {
      expect(club.room.getObjectByName("head_2")!.rotation.y).toBeCloseTo(0);
      expect(club.room.getObjectByName("head_5")!.rotation.y).toBeCloseTo(0);
    }
    expect(original(street)).toEqual(before);
    expect(club.cabinet.parent).toBe(club.room);
    expect(club.cabinet.scale.toArray()).toEqual([1, 1, 1]);
    expect(club.cabinet.position.toArray()).toEqual([0, 0, 0]);
  }
  club.dispose();
});

test.each([[320, 568], [375, 667], [390, 844], [844, 390], [820, 1180], [1024, 768]])(
  "a phone or tablet sees the entire landing between the wallet and navigation at %i × %i",
  async (width, height) => {
    const { cabinet, panel } = layout(width, height, false);
    const view = width > height ? "landscape" : "portrait";
    const street = (await loadModel("after-hours.glb")).scenes.find((scene) => scene.name === view)!.clone();
    const model = cabinet.wide ? "desktop-cabinet.glb" : "store-machine.glb";
    const club = makeClub((await loadModel(model)).scene, cabinet.wide);
    const camera = clubCamera(cabinet, { width, height });
    const shot = createArrival(street, club, new PerspectiveCamera(), camera, cabinet);
    const frame = shot.at(1.87);
    club.room.updateMatrixWorld();
    for (const side of [-1, 1]) {
      for (const edge of [0, 5.2]) {
        const point = new Vector3(side * (cabinet.wide ? 2.725 : 1.45), edge, 0.02);
        point.applyMatrix4(club.cabinet.matrixWorld).project(frame.camera);
        const x = (1 + point.x) * width / 2;
        const y = (1 - point.y) * height / 2;
        expect(x).toBeGreaterThan(0);
        expect(x).toBeLessThan(width);
        expect(y).toBeGreaterThan(cabinet.clearTop);
        expect(y).toBeLessThan(cabinet.clearBottom);
      }
    }
    expect(panel.width).toBeGreaterThanOrEqual(220);
    shot.dispose();
    club.dispose();
  },
);

test("all six players flinch at the crash, then rejoin the same idle poses without replaying it", async () => {
  const { scene } = await loadModel("desktop-cabinet.glb");
  const club = makeClub(scene, true);
  const heads = Array.from({ length: 6 }, (_, i) => club.room.getObjectByName(`head_${i}`)!);
  const rest = heads.map((head) => head.getWorldPosition(new Vector3()));
  const peak = heads.map(() => 0);
  const at = new Vector3();
  for (let frame = 0; frame < 30; frame++) {
    club.idle(0, frame / 60);
    heads.forEach((head, i) => {
      peak[i] = Math.max(peak[i], head.getWorldPosition(at).distanceTo(rest[i]));
    });
  }
  for (const distance of peak) expect(distance).toBeGreaterThan(0.09);
  // The two seats with their backs to the cabinet turn to look over opposite shoulders.
  expect(heads[1].rotation.y).toBeGreaterThan(0.9);
  expect(heads[3].rotation.y).toBeLessThan(-0.9);

  const pose = (time: number, sinceLanding?: number) => {
    club.idle(time, sinceLanding);
    club.room.updateMatrixWorld();
    return heads.map((head) => head.matrixWorld.clone());
  };
  for (const time of [1.8, 3.5, 8.9, 24.1]) {
    expect(pose(time, time + 0.38)).toEqual(pose(time));
  }
  club.dispose();
});

test("the hat pops up and the faces reset even if the entrance is skipped mid-flinch", async () => {
  const { scene } = await loadModel("desktop-cabinet.glb");
  const club = makeClub(scene, true);
  const face = (owner: Object3D) => owner.getObjectByName("head_1")!.children[0] as Mesh;
  const vertices = (owner: Object3D) => face(owner).geometry.getAttribute("position").array;
  const original = vertices(scene).slice();
  const wearer = club.room.getObjectByName("head_2")!;
  const hatTop = () => {
    club.room.updateMatrixWorld();
    return new Box3().setFromObject(wearer, true).max.y;
  };
  const rest = hatTop();
  club.idle(0, 0.33);
  expect(hatTop()).toBeGreaterThan(rest + 0.12);
  expect(vertices(club.room)).not.toEqual(original);
  expect(vertices(scene)).toEqual(original);
  club.idle(0);
  expect(hatTop()).toBeCloseTo(rest, 5);
  expect(vertices(club.room)).toEqual(original);
  club.dispose();
});

test("both tables take turns leaning in, with all six players back in their seats at the loop boundary", async () => {
  const { scene } = await loadModel("desktop-cabinet.glb");
  const club = makeClub(scene, true);
  const seats = Array.from({ length: 6 }, (_, i) => {
    const name = `head_${i}`;
    return {
      head: club.room.getObjectByName(name)!,
      rest: scene.getObjectByName(name)!.getWorldPosition(new Vector3()),
      reach: 0,
    };
  });
  const at = new Vector3();
  let together = 0;
  for (let time = 0; time < 24; time += 0.125) {
    club.idle(time);
    let leaning = 0;
    for (const seat of seats) {
      const distance = seat.head.getWorldPosition(at).distanceTo(seat.rest);
      seat.reach = Math.max(seat.reach, distance);
      if (distance > 0.04) leaning++;
    }
    together = Math.max(together, leaning);
  }
  expect(together).toBeLessThan(4);
  club.idle(24);
  for (const { head, rest, reach } of seats) {
    expect(reach).toBeGreaterThan(0.04);
    expect(reach).toBeLessThan(0.15);
    expect(head.getWorldPosition(at).distanceTo(rest)).toBeLessThan(0.001);
  }
  club.dispose();
});

test("the club idles without moving the glass, showing a prize or changing the cached model", async () => {
  const { scene } = await loadModel("desktop-cabinet.glb");
  const original = scene.getObjectByName("head_0")!;
  const club = makeClub(scene, true);
  const glass = club.cabinet.getObjectByName("screen")!;
  const customer = club.room.getObjectByName("head_0")!;
  club.room.updateMatrixWorld();
  const start = glass.matrixWorld.clone();
  for (const time of [0, 3.5, 11, 24, 27.5]) {
    club.idle(time);
    club.room.updateMatrixWorld();
    expect(glass.matrixWorld).toEqual(start);
    expect(club.cabinet.getObjectByName("prize_coins")?.visible).toBe(false);
    expect(original.rotation.y).toBe(0);
    if (time === 3.5 || time === 27.5) expect(customer.rotation.y).toBeGreaterThan(0);
    if (time === 24) expect(customer.rotation.y).toBe(0);
  }
  club.dispose();
});

test.each([[1024, 768], [1120, 1100], [390, 844], [320, 960], [844, 390]])(
  "the wall posts and their trim reach above the shop view at %i × %i",
  async (width, height) => {
    const { cabinet } = layout(width, height);
    const camera = clubCamera(cabinet, { width, height });
    const model = cabinet.wide ? "desktop-cabinet.glb" : "store-machine.glb";
    const club = makeClub((await loadModel(model)).scene, cabinet.wide);
    club.room.updateMatrixWorld();
    for (const name of cabinet.wide ? ["bar", "litbar"] : ["set"]) {
      const wall = club.room.children.find((layer) => layer.name === name)!.children[0] as Mesh;
      const positions = wall.geometry.getAttribute("position");
      const point = new Vector3();
      const tops: number[] = [];
      for (let i = 0; i < positions.count; i++) {
        point.fromBufferAttribute(positions, i).applyMatrix4(wall.matrixWorld);
        if (point.y > CABINET_HEIGHT) tops.push(point.project(camera).y);
      }
      expect(tops.length).toBeGreaterThan(0);
      expect(Math.min(...tops)).toBeGreaterThan(1);
    }
    club.dispose();
  },
);

test("a re-exported model that lost a part names what is missing", async () => {
  const { scene } = await loadModel("desktop-cabinet.glb");
  scene.getObjectByName("head_3")!.name = "renamed";
  expect(() => makeClub(scene, true)).toThrow('"head_3"');
  expect(() => indexedMesh(new Mesh(), "table")).toThrow('"table"');
});

test("the phone's walls and side screens stay in the room, even when the cabinet joins the street", async () => {
  const { scene } = await loadModel("store-machine.glb");
  const triangles = (root: Object3D, name: string) => {
    const mesh = root.getObjectByName(name)?.children[0] as Mesh;
    return mesh.geometry.index!.count / 3;
  };
  const { cabinet, room, dispose } = makeClub(scene, false);
  expect(triangles(cabinet, "set")).toBe(380);
  expect(triangles(cabinet, "screen")).toBe(2);
  expect(cabinet.getObjectByName("set001")).toBeDefined();
  expect(cabinet.getObjectByName("screen_glow")).toBeUndefined();
  cabinet.removeFromParent();
  expect(triangles(room, "set")).toBe(2604);
  expect(triangles(room, "screen")).toBe(8);
  expect(room.getObjectByName("screen_glow")).toBeDefined();
  expect(triangles(scene, "set")).toBe(2984);
  expect(triangles(scene, "screen")).toBe(10);
  room.add(cabinet);
  dispose();
});

function layout(width: number, height: number, web = true) {
  jest.replaceProperty(Platform, "OS", web ? "web" : "android");
  return storeFrame({
    window: { width, height }, insets: { top: 24, left: 0, right: 0 }, left: 20, right: width - 20,
    rackTop: height - 90, headerBottom: 110, scale: Math.max(1, height / 900), fontScale: 1,
  });
}

test.each([[390, 844], [320, 568], [844, 390], [820, 1180], [920, 680], [1440, 900], [1280, 720], [1920, 1080], [2560, 720]])(
  "the live cabinet meets both corners of the shop at %i × %i",
  (width, height) => {
    const { dialog, glass, cabinet } = layout(width, height);
    const camera = clubCamera(cabinet, { width, height });
    const wide = width > height && height >= 605;
    expect(cabinet.wide).toBe(wide);
    const project = (x: number, y: number) => {
      const p = new Vector3(x, y, wide ? 0.028 : 0.02).project(camera);
      return { x: (1 + p.x) * width / 2, y: (1 - p.y) * height / 2 };
    };
    const low = project(wide ? -2.46 : -1.23, 0.77);
    const high = project(wide ? 2.46 : 1.23, 4.26);
    const x = (dialog?.left ?? 0) + glass.left;
    const y = (dialog?.top ?? 0) + glass.top;
    expect(low.x).toBeCloseTo(x, 4);
    expect(low.y).toBeCloseTo(y + glass.height, 4);
    expect(high.x).toBeCloseTo(x + glass.width, 4);
    expect(high.y).toBeCloseTo(y, 4);
  },
);
