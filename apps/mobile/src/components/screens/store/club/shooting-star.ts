import { createRng } from "@wordpoker/game-rules";
import {
  AdditiveBlending, BackSide, BoxGeometry, BufferGeometry, Color, DataTexture, DoubleSide, Float32BufferAttribute,
  Group, LinearFilter, MathUtils, Mesh, MeshBasicMaterial, OctahedronGeometry, type PerspectiveCamera, PlaneGeometry,
  Points, PointsMaterial, SphereGeometry,
} from "three";

import { blocks, disposeArt, glow, particles, sparkle, type Block } from "./arrival-art";

const { smoothstep } = MathUtils;
const EMBERS = ["#fff597", "#ed4673", "#ff9851", "#ffdc73"];

/** The club is normally only seen head-on. Give the export a back, vents and feet for the low angle. */
function housing(cabinet: Group, wide: boolean) {
  const trim = new Group();
  const parts: Block[] = [
    [0, 2.52, -0.88, 5.33, 5.02, 1.76, "#451530"],
    [0, 4.78, -0.92, 5.34, 0.57, 1.82, "#9a2351"],
    [0, 0.064, -0.88, 5.36, 0.11, 1.78, "#673041"],
    [0, 0.018, -0.85, 5.21, 0.04, 1.66, "#1b1028"],
  ];
  for (const side of [-1, 1]) {
    for (const z of [-0.18, -1.63]) {
      parts.push([side * 2.67, 2.5, z, 0.03, 4.97, 0.048, "#db8248"]);
      parts.push([side * 2.45, 0.017, z, 0.32, 0.094, 0.23, "#180e25"]);
      parts.push([0, 0.009, z, 5.16, 0.04, 0.076, "#81443c"]);
    }
    parts.push([side * 2.67, 2.58, -0.94, 0.024, 2.85, 1.24, "#2b1031"]);
    for (let i = 0; i < 7; i++) parts.push([side * 2.69, 1.34 + i * 0.07, -0.94, 0.022, 0.027, 0.83, "#b4574c"]);
  }
  for (let i = 0; i < 8; i++) parts.push([0, -0.02, -0.46 - i * 0.1, 2.81, 0.03, 0.052, "#4a2942"]);
  blocks(trim, parts);
  if (!wide) trim.scale.set(2.9 / 5.45, 1, 0.95 / 1.78);
  // A sliding diagonal reflection that works on both WebGL and native WebGPU.
  const pixels = new Uint8Array(256 * 4).fill(255);
  for (let i = 0; i < 256; i++) {
    const x = (i / 255 - 0.5) * 3;
    const stripe = 1 - smoothstep(Math.abs(x), 0.04, 0.21);
    const edge = 1 - smoothstep(Math.abs(x - 0.25), 0.012, 0.04);
    pixels[i * 4 + 3] = 58 * (stripe + 0.55 * edge);
  }
  const band = new DataTexture(pixels, 256, 1);
  band.minFilter = band.magFilter = LinearFilter;
  band.needsUpdate = true;
  const glass = new PlaneGeometry(wide ? 4.92 : 2.46, 3.49);
  const uv = glass.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setX(i, 0.5 + (uv.getX(i) - 0.46 * uv.getY(i)) / 3);
  const sheen = new Mesh(glass, new MeshBasicMaterial({
    color: "#efbdd1", transparent: true, depthWrite: false, map: band,
  }));
  sheen.position.set(0, 2.515, 0.037);
  cabinet.add(trim, sheen);
  return {
    sweep: (x: number) => { band.offset.x = -x / 3; },
    dispose() {
      band.dispose();
      sheen.removeFromParent();
      glass.dispose();
      sheen.material.dispose();
      disposeArt(trim);
    },
  };
}

/** All the tapering streaks form a single translucent mesh. */
function streaks(parent: Group, random: () => number) {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  function ray(hex: string, strength: number, width: number, length: number, x: number, y: number, bend: number, z: number) {
    const c = new Color(hex);
    for (let i = 0; i <= 10; i++) {
      const f = i / 10;
      const a = positions.length / 3;
      for (const side of [-1, 0, 1]) {
        positions.push(x + bend * f * f + side * width * (1 - f) ** 1.35, y + length * f, z);
        colors.push(c.r, c.g, c.b, side ? 0 : strength * smoothstep(f, 0, 0.22) * (1 - f) ** 0.88);
      }
      if (i < 10) indices.push(a, a + 1, a + 4, a, a + 4, a + 3, a + 1, a + 2, a + 5, a + 1, a + 5, a + 4);
    }
  }
  ray("#fe1253", 0.9, 1.91, 9, 0, 1.32, 0.39, -0.97);
  ray("#ff6628", 1, 1.53, 8.53, 0, 0.8, 0.64, -0.96);
  ray("#ffb748", 0.84, 0.99, 7.42, 0, 1.49, 0.41, -0.94);
  ray("#fff4a4", 0.71, 0.64, 7.37, 0, 1.44, 0.42, -0.92);
  for (let i = 0; i < 24; i++) {
    const offset = (i % 2 ? 1 : -1) * (0.33 + random() * 0.89);
    ray(EMBERS[i % 4], 0.72, 0.026 + 0.115 * random(), 2.1 + random() * 6.21, offset,
      1.72 + random() * 0.54, 0.28 + random() * 0.63, -0.85 + i * 0.004);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 4));
  geometry.setIndex(indices);
  parent.add(new Mesh(geometry, new MeshBasicMaterial({
    vertexColors: true, transparent: true, side: DoubleSide, forceSinglePass: true,
    depthWrite: false, blending: AdditiveBlending,
  })));
}

function nightSky(parent: Group, random: () => number) {
  const sky = new Group();
  const dome = new SphereGeometry(54, 48, 32);
  const position = dome.getAttribute("position");
  const colors = [];
  const night = new Color("#0a0929");
  const violet = new Color("#663577");
  const color = new Color();
  for (let i = 0; i < position.count; i++) {
    const height = position.getY(i) / 54;
    color.copy(night).lerp(violet, (1 - smoothstep(height, -0.05, 0.87)) ** 3);
    colors.push(color.r, color.g, color.b);
  }
  dome.setAttribute("color", new Float32BufferAttribute(colors, 3));
  sky.add(new Mesh(dome, new MeshBasicMaterial({ vertexColors: true, side: BackSide })));
  const points = [];
  for (let i = 0; i < 580; i++) {
    const a = random() * 1.9 - 0.67;
    const elevation = random() * 0.87 + 0.155;
    const d = 22 + random() * 7;
    points.push(Math.sin(a) * Math.cos(elevation) * d, Math.sin(elevation) * d, -Math.cos(a) * Math.cos(elevation) * d);
  }
  const stars = new BufferGeometry();
  stars.setAttribute("position", new Float32BufferAttribute(points, 3));
  sky.add(new Points(stars, new PointsMaterial({ color: "#f4d2f1", size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.76 })));
  parent.add(sky);
  return sky;
}

export function shootingStar(street: Group, cabinet: Group, roofX: number, roofY: number, wide: boolean) {
  const random = createRng(82769);
  const outside = new Group();
  const sky = nightSky(outside, random);
  const tail = new Group();
  const glass = housing(cabinet, wide);
  const breadth = wide ? 1 : 0.78;
  tail.scale.x = breadth;
  streaks(tail, random);
  const glowRing = glow(tail, "#ff7a34", 4.85, 4.85);
  glowRing.position.set(0, 1.04, -0.64);
  glowRing.material.opacity = 0.77;
  const hot = glow(tail, "#ffc961", 4.04, 2.35);
  hot.position.set(0, 0.7, -0.61);
  const crown = sparkle(tail, "#ffc355");
  crown.position.set(0, 1.93, -0.58);
  crown.scale.set(1.58, 1.68, 1);
  crown.material.opacity = 0.66;
  const sparks = particles(tail, new OctahedronGeometry(1), EMBERS,
    Array.from({ length: 91 }, (_, i) => ({
      phase: random(), size: random() * 0.1 + 0.024, speed: random() * 1.1 + 1.2,
      offset: (i % 2 ? 1 : -1) * (0.8 + random() * 0.85),
    })),
    (p, at, t) => {
      const r = (p.phase + Math.max(0, t - 0.71) * p.speed) % 1;
      at.position.set(p.offset * (0.7 + 0.58 * r) + 0.55 * r * r, 0.3 + 6.7 * r, -0.22 - 0.22 * r);
      at.rotation.z = -0.18 * r;
      at.scale.set(1, 2.83, 1).multiplyScalar(p.size * (1 - 0.78 * r));
      return true;
    });

  const dust = glow(outside, "#ff954a", 7, 4);
  dust.position.set(roofX, roofY + 0.08, 0.21);
  const flash = sparkle(outside, "#ffe893");
  flash.position.set(roofX, roofY + 0.03, 0.28);
  const rubble = [true, false].map((big) => particles(outside,
    big ? new BoxGeometry() : new OctahedronGeometry(1),
    big ? ["#823446", "#56283c", "#d3764b", "#342037"] : EMBERS,
    Array.from({ length: big ? 28 : 84 }, () => {
      const sign = random() < 0.5 ? 1 : -1;
      return {
        sign, size: random(), offset: random() * 0.022, spin: random() * 9 + 4,
        dx: sign * (0.4 + random() * 0.93), vx: (random() * 12 + 1.4) * sign,
        vy: (big ? 2.18 : 1.81) + random() * (big ? 9 : 17), vz: random() * 2.1 - 0.55,
      };
    }),
    (p, at, impact) => {
      const age = impact - p.offset;
      if (age <= 0) return false;
      at.position.set(roofX + p.dx + p.vx * age, roofY + p.vy * age - age * age * 5, 0.032 + p.vz * age);
      at.rotation.set(p.spin * age, p.size * 3 + age * 22, p.spin * age + p.sign * p.size);
      if (big) at.scale.set(0.135 + 0.214 * p.size, 0.083 + 0.079 * p.size, 0.11 + 0.05 * p.size);
      else at.scale.setScalar(0.018 + p.size * 0.045);
      return true;
    }));

  street.add(outside);
  outside.add(tail);
  outside.visible = false;

  return {
    fly(camera: PerspectiveCamera, t: number, impact: number) {
      outside.visible = true;
      sky.position.copy(camera.position);
      glass.sweep(MathUtils.lerp(-0.83, 1.42, smoothstep(t, 0.89, 1.32)));
      tail.position.copy(cabinet.position);
      tail.position.x += 0.13;
      tail.position.y += 0.14;
      tail.position.z -= 0.28;
      tail.rotation.z = Math.atan2(6.16, 13.78 + 11.16 * impact);
      crown.rotation.z = -tail.rotation.z;
      hot.material.opacity = 0.83 + 0.14 * Math.sin(t * 49);
      const power = impact > 0 ? Math.exp(-impact * 11) : smoothstep(impact, -0.058, 0);
      dust.material.opacity = power * 0.89;
      flash.material.opacity = power * 0.18;
      flash.scale.set(1.9 + impact * 8, 0.18 + impact * 1.8, 1);
      flash.quaternion.copy(camera.quaternion);
      sparks(t);
      for (const scatter of rubble) scatter(impact);
    },
    inside(interior: Group, unit: number, t: number) {
      if (tail.parent !== interior) interior.add(tail);
      const burn = 1 - smoothstep(t, 1.451, 1.734);
      tail.position.copy(cabinet.position).multiplyScalar(1 / unit);
      tail.position.x -= 0.06;
      tail.position.y += 0.33;
      tail.position.z -= 0.22;
      tail.rotation.z = 0.245;
      tail.scale.set(breadth * (0.71 * burn + 0.01), 0.81 * burn + 0.01, 1);
      tail.visible = burn > 0;
      glass.sweep(MathUtils.lerp(-0.87, 1.37, smoothstep(t, 1.532, 2.012)));
    },
    dispose() {
      disposeArt(tail);
      glass.dispose();
      disposeArt(outside);
    },
  };
}
