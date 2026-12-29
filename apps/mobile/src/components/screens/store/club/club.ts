import { AdditiveBlending, Color, Group, MathUtils, Mesh, MeshBasicMaterial, type Object3D, PerspectiveCamera, Scene } from "three";

import { indexedMesh } from "./arrival-art";
import { clubPlayers } from "./club-players";
import { DEPTH, EYE, type Cabinet } from "../store-frame";

/** Match the painted glass, including the sideways crop and the wider glass on short phones. */
export function clubCamera({ x, y, across, up }: Cabinet, { width, height }: { width: number; height: number }): PerspectiveCamera {
  const fov = 2 * MathUtils.radToDeg(Math.atan(height / (2 * up * DEPTH)));
  const camera = new PerspectiveCamera(fov, width / height, 0.025, 230);
  camera.position.set(0, EYE, DEPTH);
  camera.setViewOffset(width, height, width / 2 - x, height / 2 - y, width, height);
  camera.aspect *= up / across;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  return camera;
}

export interface Club {
  wide: boolean;
  room: Scene;
  cabinet: Group;
  players?: ReturnType<typeof clubPlayers>;
  idle: (seconds: number, sinceLanding?: number) => void;
  dispose: () => void;
}

const { smoothstep } = MathUtils;

/** store-machine.glb batches the case with the walls, and the glass with the side screens.
 * Split their indexed triangles on our copies, preserving the loader's shared model. */
function splitLayer(layer: Object3D, room: Scene, first: number, end: number) {
  const { mesh: moving, index } = indexedMesh(layer, layer.name);
  const fixed = layer.clone();
  const { mesh: wall } = indexedMesh(fixed, layer.name);
  const faces = Array.from(index.array);
  moving.geometry = moving.geometry.clone().setIndex(faces.splice(first * 3, (end - first) * 3));
  wall.geometry = wall.geometry.clone().setIndex(faces);
  room.add(fixed);
}

/** The exported layers have their light baked into vertex colours. Only the machine travels. */
export function makeClub(model: Group, wide: boolean): Club {
  const room = new Scene();
  room.background = new Color("#271947");
  const cabinet = new Group();
  room.add(cabinet);
  const neon: MeshBasicMaterial[] = [];
  const bulbs: MeshBasicMaterial[][] = [[], []];
  const lanterns: MeshBasicMaterial[] = [];
  for (const layer of model.children) {
    const node = layer.clone();
    const name = node.name;
    if (name.startsWith("prize_")) node.visible = false;
    node.traverse((part) => {
      if (!(part instanceof Mesh)) return;
      const material = new MeshBasicMaterial({ vertexColors: true });
      part.material = material;
      if (name.endsWith("_glow")) {
        material.blending = AdditiveBlending;
        material.depthWrite = false;
        material.transparent = true;
      }
      if (name.startsWith("neon")) neon.push(material);
      if (name.startsWith("lantern")) lanterns.push(material);
      if (name.startsWith("bulbs_0")) bulbs[0].push(material);
      if (name.startsWith("bulbs_1")) bulbs[1].push(material);
      if (name === "hatch") material.color.setScalar(0);
    });
    if (!wide && name === "set") splitLayer(node, room, 778, 1158);
    if (!wide && name === "screen") splitLayer(node, room, 0, 2);
    const travels = /^(case|bulbs_|screen|frame|neon|wing|hatch|flap|prize_)/.test(name);
    if (!wide && name === "screen_glow") room.add(node);
    else if (travels || (!wide && (name === "set" || name === "set001"))) cabinet.add(node);
    else room.add(node);
  }

  const players = wide ? clubPlayers(room) : undefined;
  return {
    wide,
    room,
    cabinet,
    players,
    idle(seconds, sinceLanding) {
      const s = seconds % 24;
      const t = s * Math.PI / 12;
      const dip = smoothstep(s, 9, 9.08) * (1 - smoothstep(s, 9.14, 9.22));
      for (const m of neon) m.color.setScalar(0.96 + 0.04 * Math.sin(t * 11) - 0.45 * dip);
      for (const m of lanterns) m.color.setScalar(0.92 + 0.08 * Math.sin(t * 13));
      bulbs.forEach((circuit, i) => {
        const wave = Math.sin(t * 16 + i * Math.PI);
        for (const m of circuit) m.color.setScalar(0.35 + 0.65 * smoothstep(wave, -0.4, 0.4));
      });
      players?.(s, sinceLanding);
    },
    dispose() {
      room.traverse((part) => {
        if (!(part instanceof Mesh)) return;
        part.geometry.dispose();
        part.material.dispose();
      });
    },
  };
}
