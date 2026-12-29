import { createRng } from "@wordpoker/game-rules";
import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, MathUtils,
  Mesh, MeshBasicMaterial, NormalBlending, OctahedronGeometry, Points, PointsMaterial,
} from "three";

import { blocks, glow, particles, type Block } from "./arrival-art";

const { smoothstep } = MathUtils;
const HIGH = 4.79;
// Both club models end their window frames here (9.112 cabinet units).
const BEAM = 3.82;
const CENTRE = -1.018;
const MID = -0.49;
type Point = [number, number, number];

/** From below the hole is a ring of broken plaster and exposed joists. Its open centre
 * leaves room for the whole cabinet, tilted and still moving to the right. */
function ceiling(parent: Group, random: () => number, radius: number, wide: boolean) {
  const positions: number[] = [];
  const colors: number[] = [];
  const face = (hex: string, ...points: Point[]) => {
    const c = new Color(hex);
    for (const point of points) {
      positions.push(...point);
      colors.push(c.r, c.g, c.b);
    }
  };
  const rim: Point[] = [];
  const outer: Point[] = [];
  const count = 31;
  for (let i = 0; i < count; i++) {
    const angle = i * 2 * Math.PI / count;
    const r = 0.98 + random() * 0.22;
    const x = Math.cos(angle);
    const z = Math.sin(angle);
    rim.push([CENTRE + radius * r * x, HIGH + 0.02 * (random() - 0.5), MID + 1.13 * r * z]);
    outer.push([CENTRE + 19 * x, HIGH, MID + 19 * z]);
  }
  for (let i = 0; i < count; i++) {
    const next = (i + 1) % count;
    const a = rim[i];
    const b = rim[next];
    const topA: Point = [a[0], HIGH + 0.18, a[2]];
    const topB: Point = [b[0], HIGH + 0.18, b[2]];
    face(i % 3 ? "#211229" : "#27162f", a, outer[i], b, b, outer[i], outer[next]);
    face(["#ffca64", "#ff7d56", "#f28855", "#c65747"][i % 4], a, b, topB, topB, topA, a);
    face(i % 2 ? "#be4d42" : "#84243c", a, b, [(a[0] + b[0]) / 2, HIGH - 0.041 - random() * 0.22, (a[2] + b[2]) / 2]);
  }
  const plaster = new BufferGeometry();
  plaster.setAttribute("position", new Float32BufferAttribute(positions, 3));
  plaster.setAttribute("color", new Float32BufferAttribute(colors, 3));
  parent.add(new Mesh(plaster, new MeshBasicMaterial({ vertexColors: true, side: DoubleSide })));

  // The export culls the floor, panelling and skyline hidden behind the parked cabinet.
  const beams: Block[] = [
    [0, -0.032, -0.6, 24, 0.06, 5, "#311b3f"],
    [0, 0.3, -1.185, 3.6, 0.7, 0.113, "#45142f"],
    [0, 0.588, -1.079, 3.53, 0.031, 0.06, "#bf6647"],
    [0, 0.06, -1.079, 3.53, 0.031, 0.06, "#a75249"],
    [0, 4.27, -1.56, 24, 1.46, 0.16, "#291733"],
    [0, BEAM, -0.91, 24, 0.16, 1.1, "#301536"],
    [0, BEAM + 0.01, -0.35, 24, 0.026, 0.04, "#d57450"],
    [0, HIGH - 0.18, -1.45, 24, 0.18, 0.25, "#40213c"],
  ];
  if (wide) {
    // Step the underside back to the faces of the window posts.
    beams.push([0, BEAM - 0.15, -1.08, 24, 0.14, 0.8, "#411d3d"]);
    beams.push([0, BEAM - 0.21, -0.675, 24, 0.018, 0.025, "#9c4652"]);
  } else {
    // The phone panels have open seams and stop short of the side walls in landscape.
    beams.push([0, 1.88, -1.04, 9.2, 3.87, 0.12, "#241b39"]);
  }
  for (let i = -12; i <= 12; i++) {
    beams.push([i * 0.126, 0.325, -1.114, 0.113, 0.462, 0.036, i % 3 ? "#702048" : "#81224a"]);
  }
  for (let i = -4; i <= 4; i++) {
    const x = i * 0.285;
    const h = 1.05 + random() * 0.67;
    beams.push([x, h / 2, -2.14, 0.277, h, 0.05, i % 2 ? "#2d2056" : "#241b4a"]);
    for (let y = h - 0.074; y > 0.46; y -= 0.087) {
      for (const dx of [-0.071, 0, 0.071]) {
        if (random() < 0.64) continue;
        beams.push([x + dx, y, -2.104, 0.036, 0.045, 0.01, random() < 0.52 ? "#d99668" : "#7c62ac"]);
      }
    }
  }
  for (let i = -8; i <= 8; i++) {
    beams.push([i * 1.17, 4.22, -1.42, 0.084, 0.86, 0.15, "#52223f"]);
    beams.push([i * 1.17, 4.22, -1.334, 0.018, 0.86, 0.03, "#8c3b47"]);
  }
  for (const side of [-1, 1]) {
    // The wider landing shot sees past the last window on ultrawide displays.
    beams.push([side * 8.7, 1.88, -1.04, 8.24, 3.87, 0.12, "#291636"]);
    for (let i = wide ? 0 : -2; i < 10; i++) {
      const x = side * (4.65 + i * 0.84);
      beams.push([x, 1.88, -0.9, 0.12, 3.86, 0.18, "#421e41"]);
      beams.push([x, 1.88, -0.8, 0.015, 3.84, 0.032, "#9c4652"]);
      beams.push([x + side * 0.42, 2.01, -0.966, 0.61, 3.13, 0.092, "#391b3e"]);
      beams.push([x + side * 0.42, 0.15, -0.923, 0.74, 0.021, 0.11, "#bf654d"]);
    }
    for (let i = 0; i < 5; i++) {
      const x = CENTRE + side * (radius + 0.29 + i * 1.4);
      beams.push([x, HIGH - 0.074, -0.5, 0.14, 0.159, 12, "#49233c"]);
      beams.push([x, HIGH - 0.162, -0.5, 0.022, 0.013, 12, "#ae5153"]);
    }
    for (let i = 0; i < 6; i++) {
      const x = CENTRE + (i - 2.5) * 0.6;
      beams.push([x, HIGH - 0.04, MID + side * 2.4, 0.113, 0.083, 2.1 + random() * 0.39, "#722039"]);
    }
  }
  blocks(parent, beams);

  const dots = [];
  for (let i = 0; i < 95; i++) {
    const a = random() * 2 * Math.PI;
    const r = random() * 2.2;
    dots.push(CENTRE + r * Math.cos(a), HIGH + 1.23, MID - 1.63 + r * Math.sin(a));
  }
  const night = new BufferGeometry();
  night.setAttribute("position", new Float32BufferAttribute(dots, 3));
  parent.add(new Points(night, new PointsMaterial({ color: "#fdf4ac", size: 2.2, sizeAttenuation: false })));
}

function pendant(parent: Group, side: number, wide: boolean) {
  const lamp = new Group();
  lamp.position.set(side * (wide ? 2.46 : 1.65), BEAM, wide ? -0.84 : -0.4);
  for (const [y, top, bottom, height, color] of [
    [-0.16, 0.011, 0.011, 0.34, "#251737"],
    [-0.37, 0.084, 0.323, 0.216, "#53203a"],
    [-0.485, 0.329, 0.334, 0.028, "#f47c4d"],
    [-0.504, 0.301, 0.298, 0.015, "#fff1a7"],
  ] as const) {
    const part = new Mesh(new CylinderGeometry(top, bottom, height, 10), new MeshBasicMaterial({ color }));
    part.position.y = y;
    lamp.add(part);
  }
  const light = glow(lamp, "#fc6834", 1.44, 0.98);
  light.position.set(0, -0.513, 0.076);
  light.material.opacity = 0.5;
  parent.add(lamp);
  return (age: number) => {
    lamp.rotation.z = side * 0.22 * Math.sin(11 * age) * Math.exp(-1.4 * age);
  };
}

/** The low camera sees above the authored room. The normal Store camera never needs this layer. */
export function clubCeiling(parent: Group, wide: boolean) {
  const radius = wide ? 1.71 : 1.19;
  const random = createRng(31414);
  ceiling(parent, random, radius, wide);
  const lamps = [-1, 1].map((side) => pendant(parent, side, wide));
  const halo = glow(parent, "#ff8037", 7.1, 6.4);
  halo.rotation.x = 0.7;
  halo.position.set(CENTRE, HIGH - 0.085, MID - 0.71);
  const core = glow(parent, "#ffd35b", 3.1, 3.3);
  core.rotation.x = 0.86;
  core.position.set(CENTRE - 0.05, HIGH + 0.18, MID - 0.89);
  const shadow = glow(parent, "#090418", 3.8, 1.5);
  shadow.material.blending = NormalBlending;
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, 0.015, -0.27);
  const contact = glow(parent, "#ff9539", 3.53, 0.75);
  contact.rotation.x = -Math.PI / 2;
  contact.position.set(0, 0.027, 0.07);
  const shards = [true, false].map((brick) => particles(parent,
    brick ? new BoxGeometry() : new OctahedronGeometry(1),
    brick ? ["#893646", "#5a2942", "#cf694c"] : ["#ff7662", "#ffe98d", "#ffa056", "#ffc98c"],
    Array.from({ length: brick ? 23 : 90 }, (_, i) => {
      const sign = i % 2 ? -1 : 1;
      return {
        x: CENTRE + sign * (0.28 + random() * 0.91) * radius, z: MID + (random() - 0.5) * 1.66,
        delay: random() * 0.22, speed: 5.57 + random() * 4.56, size: random(),
        vx: random() * 3.26 * sign + (sign === 1 ? 1.1 : 0.17), vz: random() * 2 + 0.07,
        angle: random() * 19, spin: 9 + random() * 7,
      };
    }),
    (p, at, age) => {
      const dt = age - p.delay;
      const y = HIGH - dt * p.speed - 5.1 * dt * dt;
      if (dt < 0 || y < 0.04) return false;
      at.position.set(p.x + p.vx * dt, y, p.z + p.vz * dt);
      at.rotation.set(p.angle + dt * p.spin, p.angle * -2 + dt * 23, dt * 16);
      if (brick) at.scale.set(p.size * 0.14 + 0.06, p.size * 0.102 + 0.046, 0.133);
      else at.scale.setScalar(0.009 + p.size * 0.019);
      at.scale.multiplyScalar(1 - smoothstep(age, 0.58, 0.86));
      return true;
    }));
  const sparks = particles(parent, new OctahedronGeometry(1), ["#ffb753", "#fb803d", "#ffd994", "#ffe79f", "#fa728c"],
    Array.from({ length: 68 }, (_, i) => ({
      sign: i % 2 ? -1 : 1, duration: 0.175 + random() * 0.28, speed: random() * 2.15 + 0.58,
      x: (wide ? 0.73 : 0.32) + random() * 0.39, z: random() * 0.13, vz: random() - 0.52,
      height: random() ** 1.8 * 0.49 + 0.04, size: 0.008 + random() * 0.016, angle: random() * 6,
    })),
    (p, at, age) => {
      const f = age / p.duration;
      if (f <= 0 || f >= 1) return false;
      at.position.set(p.sign * (p.x + age * p.speed), p.height * 4 * f * (1 - f) + 0.026, p.z + p.vz * age);
      at.rotation.set(age * 11, p.angle + f * 6, p.angle + f * 1.8);
      at.scale.set(1, 1.72, 1).multiplyScalar(p.size * (1 - f * f));
      return true;
    });

  return (sinceRoof: number, sinceFloor: number) => {
    const burn = 1 - smoothstep(sinceRoof, 0.133, 0.416);
    core.material.opacity = 0.85 * burn;
    halo.material.opacity = 0.084 + 0.49 * burn;
    shadow.material.opacity = 0.87 * smoothstep(sinceFloor, -0.385, 0) * (1 - smoothstep(sinceFloor, 0.1, 0.371));
    contact.material.opacity = sinceFloor < 0 ? 0 : 0.94 * Math.exp(-14 * sinceFloor);
    for (const swing of lamps) swing(sinceRoof);
    for (const fall of shards) fall(sinceRoof);
    sparks(sinceFloor);
  };
}
