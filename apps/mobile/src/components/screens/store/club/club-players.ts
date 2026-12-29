import { MathUtils, type BufferAttribute, type Mesh, type Object3D, type Scene, Vector3 } from "three";

import { indexedMesh, pivotPart } from "./arrival-art";

interface Seat {
  shirt: [number, number][];
  study: [number, number];
  look: number;
  turn: number;
  nod: number;
}

// The two tables share one mesh. Only the shirt, sleeves and neck lean with each head.
// Triangle ranges follow head_0 … head_5, left, right and far seat at each table.
const SEATS: Seat[] = [
  { shirt: [[516, 556], [576, 580], [592, 598]], study: [8.1, 14.7], look: 2.6, turn: 0.39, nod: 17.2 },
  { shirt: [[644, 704], [726, 738]], study: [1.85, 18.5], look: 7.2, turn: -0.54, nod: 11.3 },
  { shirt: [[770, 812], [818, 828], [842, 850]], study: [5.6, 20.7], look: 12.9, turn: -0.53, nod: 3.46 },
  { shirt: [[1694, 1748], [1776, 1786], [1796, 1800]], study: [4.1, 12.1], look: 15.9, turn: 0.46, nod: 8.6 },
  { shirt: [[1852, 1894], [1900, 1910], [1930, 1936]], study: [6.8, 20.2], look: 1.2, turn: -0.44, nod: 14.8 },
  { shirt: [[1970, 2012], [2014, 2022], [2030, 2040]], study: [0.89, 16.3], look: 9.4, turn: 0.42, nod: 19.6 },
];

// The export omits the backs of the two near sleeves. Close those seams using
// the existing shoulder and cuff vertices when these players turn towards the crash.
const SLEEVES: Partial<Record<number, number[]>> = {
  1: [
    1042, 1045, 981, 1042, 981, 994,
    994, 1014, 1027, 994, 1027, 1008, 1027, 1009, 1008,
    994, 1008, 1042, 1042, 1008, 1043,
  ],
  3: [
    2749, 2733, 2866, 2733, 2721, 2866, 2769, 2749, 2866,
    2778, 2769, 2866, 2771, 2778, 2866, 2771, 2866, 2865,
    2754, 2771, 2865, 2751, 2754, 2865,
    2866, 2721, 2136, 2867, 2866, 2136, 2868, 2867, 2136,
  ],
};

// Same seat order. The players nearest the cabinet have to look over their shoulders.
// Positive pitch ducks towards the felt, negative pitch jerks back in the chair.
const STARTLE = [
  { delay: 0.14, yaw: -0.35, pitch: -0.25, hold: 0.59 },
  { delay: 0.05, yaw: 2.01, pitch: -0.28, hold: 1.04 },
  { delay: -0.03, yaw: 0.93, pitch: 0.32, hold: 1.21 },
  { delay: 0.08, yaw: -2.22, pitch: -0.27, hold: 0.94 },
  { delay: 0.17, yaw: -0.26, pitch: 0.25, hold: 0.66 },
  { delay: 0.01, yaw: -1.11, pitch: -0.24, hold: 0.74 },
];

// The model bakes each player's facing into the vertices, so their pitch axes differ.
const FACING = [
  { x: 1, z: -0.03, reach: 0.14 },
  { x: -0.92, z: 0.39, reach: 0.091 },
  { x: 0.12, z: 0.99, reach: 0.14 },
];
const { smoothstep } = MathUtils;
const beat = (t: number, rise: number, hold: number, end: number) =>
  smoothstep(t, 0, rise) * (1 - smoothstep(t, hold, end));

/** The red hat has its own momentum when its owner ducks. The hair stays on the head. */
function looseHat(head: Object3D, mesh: Mesh) {
  const brim = new Vector3(0, 0.32, 0);
  const { joint } = pivotPart(mesh, brim.clone().sub(mesh.position), [174, 256]);
  mesh.geometry.setDrawRange(0, 174 * 3);
  joint.position.copy(brim);
  head.add(joint);
  const arc = (t: number) => Math.max(0, 4 * t * (1 - t));
  return (t: number) => {
    const hop = arc((t - 0.07) / 0.45);
    const bounce = arc((t - 0.52) / 0.15);
    joint.position.y = brim.y + 0.28 * hop + 0.035 * bounce;
    joint.position.z = -0.04 * hop;
    joint.rotation.set(-0.14 * hop, 0, -0.2 * hop + 0.07 * bounce);
  };
}

/** The six heads have the same eye and brow quads. Lift just these vertices on
 * the cloned face, without a separate draw call for every pair of eyes. */
function widenEyes(face: Mesh, index: BufferAttribute) {
  const position = face.geometry.getAttribute("position");
  const indices = index.array.subarray(78 * 3, 86 * 3);
  const centre = (0.189 - face.position.y) / face.scale.y;
  const eyes = Array.from(new Set(indices), (i) => {
    const y = position.getY(i);
    return { i, y, lift: Math.min(y - centre, 0.017 / face.scale.y) };
  });
  let previous = 0;
  return (amount: number) => {
    if (amount === previous) return;
    previous = amount;
    for (const { i, y, lift } of eyes) position.setY(i, y + lift * amount);
    position.needsUpdate = true;
  };
}

export function clubPlayers(room: Scene): (seconds: number, sinceLanding?: number) => void {
  const { layer: table, mesh, index } = indexedMesh(room.getObjectByName("table"), "table");
  const fixed = Array.from(index.array);
  const players = SEATS.map(({ shirt, study, look, turn, nod }, i) => {
    const name = `head_${i}`;
    const { layer: head, mesh: face, index: faceIndex } = indexedMesh(room.getObjectByName(name), name);
    face.geometry = face.geometry.clone();
    const eyes = widenEyes(face, faceIndex);
    const hat = i === 2 ? looseHat(head, face) : undefined;
    const { x, z, reach } = FACING[i % 3];
    const waist = new Vector3(head.position.x - 0.12 * x, 0.9, head.position.z - 0.12 * z);
    // The quantized table mesh has its own origin. Keep the player's pivot in room coordinates.
    const { joint, geometry, triangles } = pivotPart(mesh, waist.clone().sub(mesh.position), ...shirt);
    const sleeve = SLEEVES[i];
    if (sleeve) geometry.setIndex([...triangles, ...sleeve]);
    for (const [start, end] of shirt) fixed.fill(-1, start * 3, end * 3);
    joint.position.copy(waist);
    table.add(joint);
    joint.attach(head);

    const { delay, yaw, pitch, hold } = STARTLE[i];
    return (s: number, sinceLanding: number) => {
      // The impact uses the entrance clock only. The head snaps round before the shoulders follow.
      const t = sinceLanding - delay;
      const flinch = pitch * beat(t, 0.15, 0.18, 0.54);
      const stare = beat(t - 0.025, 0.22, hold, hold + 0.55);
      const twist = beat(t - 0.085, 0.27, hold, hold + 0.68);

      hat?.(sinceLanding);
      eyes(0.74 * beat(t, 0.12, hold, hold + 0.33));

      const studyTime = s - (s < 12 ? study[0] : study[1]);
      const glance = turn * beat(s - look, 0.47, 1.74, 2.44);
      const reply = beat(s - nod, 0.21, 0.26, 0.63);
      const lean = reach * beat(studyTime - 0.16, 0.62, 1.39, 2.21) + 0.04 * reply + flinch - 0.09 * twist;
      const dip = 0.16 * beat(studyTime, 0.43, 1.33, 1.96) + 0.19 * reply + 0.83 * flinch - 0.15 * stare;
      const away = i === 2 ? 0.16 : i === 5 ? -0.15 : 0;
      joint.rotation.set(z * lean, glance * 0.22 + yaw * 0.38 * twist, -x * lean + away * twist, "YXZ");
      head.rotation.set(z * dip, glance + yaw * 0.62 * stare, -x * dip, "YXZ");
    };
  });
  mesh.geometry = mesh.geometry.clone().setIndex(fixed.filter((index) => index >= 0));
  return (seconds, sinceLanding = -1) => {
    for (const pose of players) pose(seconds, sinceLanding);
  };
}
