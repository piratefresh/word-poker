import type { Tile } from "@wordpoker/contracts";
import {
  AdditiveBlending,
  type BufferGeometry,
  ClampToEdgeWrapping,
  DirectionalLight,
  DoubleSide,
  HemisphereLight,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  type Object3D,
  PerspectiveCamera,
  Vector3,
} from "three";

import { facePoints } from "@/components/game/word-tile";
import { MAT } from "@/components/screens/game/backdrop/felt-mat-box";
import { HOLDER } from "@/components/word-builder/rack-holder-box";

import { dealerPose } from "./dealer";
import { cueTrack } from "./dealer-motion";
import { CONTACT, LAND, type SoloClock } from "./solo-clock";
import type { SoloLayout } from "./solo-layout";

const { clamp, degToRad, lerp, smoothstep, smootherstep } = MathUtils;
const { max, sin, cos, PI } = Math;
const FELT = 0.757,
  OVERHEAD = 1.6;
const START = new Vector3(0, 2.06, 1.55),
  SEAT = new Vector3(0, 1.62, -1.55);
const ABOVE = new Vector3(0, FELT + OVERHEAD, -3.3);
const pitchTrack = cueTrack([0.13, 17], [0.5, 26], [0.72, 41], [1, 57], [1.42, 75], [LAND, 90]);

/** Sit at the chair, follow the travelling tile, then flatten the view at the felt.
 * Use the renderer's own depth convention for both WebGL and native WebGPU. */
function clubCamera(camera: PerspectiveCamera, piece: Object3D, land: Vector3) {
  const floor = new Vector3(),
    plan = new Matrix4();
  return (layout: SoloLayout, k: number, deal: number, pixels: number) => {
    const { width: w, height: h, startLens, startX, startY, seatLens, seatX, seatY } = layout;
    const travel = 1 - (1 - smoothstep(deal, 0.1, LAND)) ** 3.3;
    const follow = smootherstep(deal, 0.12, CONTACT);
    const poseLens = lerp(startLens, seatLens, k),
      pitch = degToRad(lerp(9, 17, k));
    camera.position.lerpVectors(START, SEAT, k);
    camera.position.y += 0.1 * sin(k * PI);
    // Keep the dealer's crown above the panel at every aspect ratio.
    const dy = 1.78 - camera.position.y,
      d = camera.position.z + 4.5;
    const y =
      lerp(startY, seatY, k) +
      (poseLens * (dy * cos(pitch) + d * sin(pitch))) / (d * cos(pitch) - dy * sin(pitch));
    camera.position.lerp(ABOVE, travel);
    camera.rotation.set(deal < 0 ? -pitch : -degToRad(pitchTrack(deal)), 0, 0);
    camera.updateMatrixWorld(true);

    const pickup = smoothstep(deal, 0.16, CONTACT) * (1 - smoothstep(deal, 0.84, 1.98));
    const lens = lerp(lerp(poseLens, OVERHEAD * pixels, travel), max(h * 0.94, OVERHEAD * pixels), pickup);
    const flat = smootherstep(deal, 1.38, LAND);
    let cx = lerp(lerp(startX, seatX, k), w / 2, follow),
      cy = lerp(y, h / 2, follow);
    if (follow) {
      // Track the spot on the cloth under the tile so its bounce doesn't shake the camera.
      floor.copy(piece.position).setY(land.y).applyMatrix4(camera.matrixWorldInverse);
      const projected = lens / lerp(-floor.z, OVERHEAD, flat);
      const slide = 1 - (1 - smoothstep(deal, CONTACT, LAND)) ** 1.45;
      const tx = w / 2 + land.x * pixels * slide;
      const ty = lerp(h * (layout.wide ? 0.19 : 0.158), h / 2 + (land.z - ABOVE.z) * pixels, slide);
      cx = lerp(cx, tx - floor.x * projected, follow);
      cy = lerp(cy, ty + floor.y * projected, follow);
    }
    const near = 0.05,
      n = near / lens,
      projection = camera.projectionMatrix;
    projection.makePerspective(
      -cx * n,
      (w - cx) * n,
      cy * n,
      (cy - h) * n,
      near,
      40,
      camera.coordinateSystem,
    );
    if (flat) {
      const p = OVERHEAD / lens;
      plan.makeOrthographic(
        -cx * p,
        (w - cx) * p,
        cy * p,
        (cy - h) * p,
        OVERHEAD - 0.2,
        40,
        camera.coordinateSystem,
      );
      const m = projection.elements;
      for (let i = 0; i < 16; i++) m[i] = lerp(m[i], plan.elements[i] * OVERHEAD, flat);
    }
    camera.projectionMatrixInverse.copy(projection).invert();
  };
}

/** The GLB contains the fitted sleeves, hinged visor, finger pivots and a local atlas of
 * WordTile faces. Clones can change pose or UVs without modifying the loader's cached scene. */
export function clubRoom(source: Object3D, first: Tile) {
  const scene = source.clone();
  const camera = Object.assign(new PerspectiveCamera(), { manual: true });
  const part = (name: string) => {
    const node = scene.getObjectByName(name);
    if (!node) throw new Error(`Missing Solo part: ${name}`);
    return node;
  };
  const mesh = (name: string) => part(name) as Mesh<BufferGeometry, MeshBasicMaterial>;
  const lamp = new DirectionalLight("#ffe9cf", 2.2);
  lamp.position.set(0.35, 1, 0.76);
  scene.add(lamp, new HemisphereLight("#ffe6d6", "#986683", 1.54));
  const lit = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const glove = lit.clone();
  glove.side = DoubleSide;
  scene.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    if (/^(torso|head|brows|upper|fore|visor|red$|blue$)/.test(node.name)) node.material = lit;
    else if (/^(palm_|finger_)/.test(node.name)) node.material = glove;
    else {
      node.material = node.material.clone();
      if (/^(shine|shade)/.test(node.name)) node.material.side = DoubleSide;
      if (node.material.transparent) node.material.depthWrite = false;
    }
  });
  const halo = mesh("shine_glow").material;
  Object.assign(halo, { blending: AdditiveBlending, transparent: true, depthWrite: false });
  const tile = part("tile"),
    faces = tile.userData.faces as string[];
  const choice = "alternativeLetter" in first;
  const points = facePoints(first).join("/");
  function print(name: string, face?: string) {
    const m = mesh(name);
    if (!face) {
      m.visible = false;
      return;
    }
    const i = faces.indexOf(face);
    if (i < 0) throw new Error(`Missing Solo tile face: ${face}`);
    // 44 by 60, with two texels of bleed per side. Each map shares the same image.
    const map = m.material.map!.clone();
    map.repeat.set(44 / (48 * 8), 60 / (64 * 5));
    map.offset.set(((i % 8) * 48 + 2) / (48 * 8), (Math.floor(i / 8) * 64 + 2) / (64 * 5));
    map.anisotropy = 4;
    m.material.map = map;
    m.material.alphaTest = 0.35;
  }
  print("front", (choice ? "?" : first.letter) + points);
  print("back", "back");
  print("badge", first.multiplier);

  const glint = mesh("glint"),
    stripe = glint.material.map!.clone();
  stripe.wrapS = ClampToEdgeWrapping;
  stripe.repeat.x = 1 / 0.65;
  Object.assign(glint.material, { map: stripe, blending: AdditiveBlending });
  const eyes = mesh("eyes"),
    shadow = mesh("shadow"),
    palmShade = mesh("palmShade");
  const mat = mesh("mat"),
    rail = mesh("rail");
  mat.rotation.y = -degToRad(MAT.tilt);
  mat.renderOrder = -2;
  rail.renderOrder = -1;
  const land = new Vector3();
  const pose = dealerPose(part),
    frame = clubCamera(camera, tile, land);
  let pixels = 1;

  function fit({ width, height, slot }: SoloLayout) {
    const { rack, span, x, y, mat: box } = slot;
    const depth = clamp((1.12 * height) / width, 1.32, 2.04);
    pixels = height / depth;
    const w = width / pixels,
      side = max(0.76, w / 2 + 0.105);
    // Project the unit cloth onto the same edges as the table underneath the incoming hand.
    mat.scale.set(box.width / pixels, 1, box.height / pixels);
    mat.position.z = ABOVE.z + (box.y + box.height / 2 - height / 2) / pixels;
    part("red").position.x = -side;
    part("blue").position.x = side;
    part("edge").scale.x = part("planks").scale.x = side + 0.21;
    land.set(
      (x + rack.itemWidth / 2 - width / 2) / pixels,
      FELT + 0.015,
      ABOVE.z + (y + rack.itemHeight / 2 - height / 2) / pixels,
    );
    const railH = HOLDER.top + rack.itemHeight + HOLDER.ledge;
    rail.scale.set((span + 2 * HOLDER.side) / pixels, 1, railH / pixels);
    rail.position.set(0, FELT + 0.0005, ABOVE.z + (y - HOLDER.top + railH / 2 - height / 2) / pixels);
  }

  function draw(layout: SoloLayout, clock: SoloClock) {
    const { idle, seat, approach, deal } = clock;
    const { rack } = layout.slot;
    const g = pose(clock, land);
    const k = smootherstep(seat, 0, approach);
    eyes.material.color.setScalar(1 - 0.86 * g.wink);
    halo.color.setScalar(1 - smoothstep(k, 0.05, 0.95));
    const length = lerp(0.2, rack.itemHeight / pixels, smootherstep(deal, 0.25, CONTACT));
    const width = (length * rack.itemWidth) / rack.itemHeight;
    tile.scale.set(width, 0.03, length);
    // A narrow band across just the gilded rim, locked to wrist roll, including during a reversal.
    stripe.offset.x = 0.5 - lerp(-0.15, 1.38, clamp((g.turn + 0.29) / 0.338, 0, 1)) / 0.65;
    glint.material.opacity = (smoothstep(idle, 2.15, 2.295) - smoothstep(idle, 2.52, 2.678)) * g.lift;
    glint.visible = glint.material.opacity > 0;
    const settle = smoothstep(deal, LAND - 0.24, LAND);
    rail.visible = settle > 0;
    rail.material.opacity = settle;
    palmShade.material.opacity =
      0.42 * (1 - smoothstep(g.wrist.y, 0.816, 1.062)) * (1 - smoothstep(deal, 0.18, 0.49));
    palmShade.visible = palmShade.material.opacity > 0;
    const high = tile.position.y - land.y,
      spread = (1 + high * 1.8) / 0.2;
    shadow.position.set(tile.position.x - 0.01, FELT + 0.001, tile.position.z + 0.012 + high * 0.1);
    shadow.rotation.y = 2 * Math.atan2(tile.quaternion.y, tile.quaternion.w);
    shadow.scale.set(width * spread, 1, length * spread);
    shadow.material.opacity =
      (0.38 * (1 - smoothstep(high, 0, 0.38)) + 0.5 * (1 - smoothstep(high, 0, 0.065))) * (1 - settle);
    shadow.visible = shadow.material.opacity > 0;
    frame(layout, k, deal, pixels);
  }

  function dispose() {
    scene.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      node.geometry.dispose();
      node.material.map?.dispose();
      node.material.dispose();
    });
  }

  return { scene, camera, fit, draw, dispose };
}
