import { AdditiveBlending, type Group, MathUtils, Mesh, MeshBasicMaterial, PerspectiveCamera, Vector3 } from "three";

import frames from "./door-frames.json";
import type { FriendsLayout } from "./friends-layout";

export const DOOR_LOOP = 24;
const TURN = (2 * Math.PI) / DOOR_LOOP;
const { sin, cos } = Math;
const { smoothstep, degToRad, radToDeg } = MathUtils;
const beat = (s: number, from: number, to: number, ease = 0.6) =>
  smoothstep(s, from, from + ease) * (1 - smoothstep(s, to - ease, to));

/** Crop the camera exactly as cover crops the three local stills, including on resize. */
export function doorCamera({ view, width, height }: FriendsLayout["door"]) {
  const frame = frames[view];
  const aspect = width / height;
  const fov = 2 * radToDeg(Math.atan(Math.tan(degToRad(frame.fov / 2)) * Math.min(1, frame.aspect / aspect)));
  const camera = new PerspectiveCamera(fov, aspect, 0.3, 220);
  Object.assign(camera, { manual: true, name: view });
  const start = new Vector3().fromArray(frame.position);
  const target = new Vector3().fromArray(frame.target);
  const right = target.clone().sub(start).normalize().cross(camera.up).normalize();
  function aim(seconds: number, enter: number) {
    const t = seconds * TURN;
    const away = (1 - enter) ** 3;
    camera.position.copy(start).addScaledVector(right, 0.14 * sin(t * 2));
    camera.position.y += 0.06 * cos(t * 3);
    camera.position.lerp(target, -0.3 * away);
    camera.position.x -= 1.4 * away;
    camera.lookAt(target);
    camera.updateMatrixWorld();
  }
  aim(0, 1);
  return { camera, aim };
}

/** The baked model has flat layers. Give moving parts their own pivots and paint on each visit. */
export function friendsDoor(model: Group) {
  const scene = model.clone();
  const paint = new Map<string, MeshBasicMaterial>();
  scene.traverse((mesh) => {
    if (!(mesh instanceof Mesh)) return;
    const name = mesh.parent!.name;
    const material = new MeshBasicMaterial({ vertexColors: true });
    if (name.endsWith("_glow")) {
      material.blending = AdditiveBlending;
      material.depthWrite = false;
      material.transparent = true;
    }
    mesh.material = material;
    paint.set(name, material);
  });
  const part = (name: string) => {
    const node = scene.getObjectByName(name);
    if (!node) throw new Error(`Missing Friends door layer: ${name}`);
    return node;
  };
  const queue = scene.children.filter((node) => node.name.startsWith("friend_")).map((body) => {
    const head = part("head_" + body.name);
    const hand = body.name === "friend_2" ? part("wave") : null;
    body.attach(head);
    if (hand) body.attach(hand);
    return { body, head, hand };
  });
  const doorman = part("head_doorman");
  const tail = part("tail");
  const cat = part("head_cat");
  const eyes = part("cat_eyes");
  const string = part("string");
  const lights = part("string_glow");
  const neon = paint.get("neon")!;
  const spill = paint.get("spill_glow")!;
  const pupils = paint.get("cat_eyes")!;

  function pose(seconds: number) {
    const s = seconds % DOOR_LOOP;
    const t = s * TURN;
    const dip = 0.5 * beat(s, 8, 8.24, 0.08) + 0.35 * beat(s, 8.4, 8.6, 0.07) + 0.4 * beat(s, 19, 19.2, 0.07);
    neon.color.setScalar(0.96 + 0.04 * sin(t * 11) - dip);
    spill.color.setScalar(0.9 + 0.1 * sin(t * 7));
    string.rotation.x = lights.rotation.x = 0.05 * sin(t * 4);
    const wave = beat(s, 2.8, 5.5, 0.45) + beat(s, 15, 17.2, 0.45);
    const greeting = beat(s, 6, 10) + beat(s, 19, 22);
    queue.forEach(({ body, head, hand }, i) => {
      body.rotation.z = 0.013 * sin(t * (3 + (i % 3)) + i * 1.9);
      body.scale.y = 1 + 0.004 * sin(t * (6 + (i % 2)) + i);
      if (hand) hand.rotation.z = wave * (0.02 + 0.24 * sin(t * 22));
      const glance = i === 0 ? greeting : i === 1 ? -wave : beat(s, 2 * i, 2 * i + 3, 0.8);
      head.rotation.y = 0.28 * glance + 0.04 * sin(t * 3 + i);
      head.rotation.x = (i === 0 ? 0.31 - 0.48 * greeting : 0) + 0.045 * sin(t * 5 + i);
    });
    doorman.rotation.y = -0.3 * greeting;
    doorman.rotation.x = 0.27 - 0.23 * greeting + 0.085 * (beat(s, 7, 7.7, 0.3) + beat(s, 20, 20.7, 0.3));
    tail.rotation.y = 0.3 * sin(t * 6);
    cat.rotation.y = eyes.rotation.y = 0.36 * wave - 0.34 * greeting;
    pupils.color.setScalar(1 - 0.95 * beat(s, 6, 6.3, 0.08) - 0.95 * beat(s, 13, 13.3, 0.08));
  }

  function dispose() {
    scene.traverse((mesh) => {
      if (!(mesh instanceof Mesh)) return;
      mesh.material.dispose();
      mesh.geometry.dispose();
    });
  }
  return { scene, pose, dispose };
}
