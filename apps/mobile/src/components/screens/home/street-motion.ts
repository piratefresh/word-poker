import {
  type BufferAttribute,
  type BufferGeometry,
  DynamicDrawUsage,
  MathUtils,
  type Mesh,
  type MeshBasicMaterial,
} from "three";

/** The street's idle loop. Every wave below fits it a whole number of times, so the ends meet. */
export const STREET_LOOP_SECONDS = 12;

export type StreetPart = Mesh<BufferGeometry, MeshBasicMaterial>;

const { smoothstep, clamp, lerp } = MathUtils;

/** Ease in, hold, then ease out. */
const beat = (s: number, from: number, inEnd: number, outStart: number, to: number) =>
  smoothstep(s, from, inEnd) * (1 - smoothstep(s, outStart, to));

/** Gives a part its own geometry and paint, as the loader shares both between views and visits. */
function own(part: StreetPart) {
  part.geometry = part.geometry.clone();
  part.material = part.material.clone();
  return part;
}

/** Something about each vertex that never changes, worked out once. */
function perVertex({ geometry }: StreetPart, of: (x: number, y: number, z: number) => number) {
  const at = geometry.getAttribute("position");
  return Float32Array.from({ length: at.count }, (_, i) => of(at.getX(i), at.getY(i), at.getZ(i)));
}

/**
 * Scales a part's painted light, vertex by vertex, from its value at rest. `key` is all that the
 * levels depend on: while it holds still, nothing is worked out or uploaded.
 */
function lightField(part: StreetPart, channels: "alpha" | "colour", level: (i: number, key: number) => number) {
  const tint = part.geometry.getAttribute("color") as BufferAttribute;
  tint.setUsage(DynamicDrawUsage);
  const light = tint.array;
  const rest = light.slice();
  const full = 65535;
  let last: number | undefined;
  return (key: number) => {
    if (key === last) return;
    last = key;
    for (let i = 0; i < tint.count; i++) {
      const k = level(i, key);
      const at = i * 4;
      if (channels === "alpha") light[at + 3] = Math.min(full, rest[at + 3] * k);
      else {
        light[at] = Math.min(full, rest[at] * k);
        light[at + 1] = Math.min(full, rest[at + 1] * k * k);
        light[at + 2] = Math.min(full, rest[at + 2] * k * k);
      }
    }
    tint.needsUpdate = true;
  };
}

/** Distance clockwise around the sign's edge, from 0 to 1. */
function signLap(part: StreetPart) {
  part.geometry.computeBoundingBox();
  const { min, max } = part.geometry.boundingBox!;
  const w = max.x - min.x;
  const h = max.y - min.y;
  return perVertex(part, (x, y) => {
    const a = (x - min.x) / w;
    const b = (y - min.y) / h;
    const sides = [1 - b, 1 - a, b, a];
    const side = sides.indexOf(Math.min(...sides));
    return [a * w, w + (1 - b) * h, w + h + (1 - a) * w, 2 * w + h + b * h][side] / (2 * (w + h));
  });
}

/**
 * Sets one view of the street moving: returns what poses it at a time. `part` finds a mesh by its
 * short name. The camera, sign and buildings never move, so Home's controls stay lined up.
 */
export function streetMotion(part: (name: string) => StreetPart, hasWindows: boolean) {
  const { sin, cos, exp, abs, PI } = Math;
  const cloud = part("cloud");
  const chest = part("chest");
  const head = part("head");
  // The head turns with the shoulders while the feet stay planted.
  chest.attach(head);

  // The awning's strip hangs from a seam; the sloping roof above it is another part.
  const valance = own(part("valance"));
  const hem = valance.geometry.getAttribute("position");
  const hemRest = hem.clone();

  const neon = own(part("neon"));
  const halo = own(part("neon_glow"));
  const lightE = perVertex(neon, (x) => (x > 0.005 && x < 0.21 ? 0.68 : 0));
  const lightLetters = lightField(neon, "colour", (i, fault) => 1 - lightE[i] * fault);

  // Two soft crests travel around the billboard, one lap every 6 seconds.
  const bulbs = own(part("bulbs_glow"));
  const lap = signLap(bulbs);
  const lightBulbs = lightField(bulbs, "alpha", (i, phase) => {
    const crest = 0.5 + 0.5 * cos(4 * (PI * lap[i] - phase));
    return 0.35 + 2.2 * crest ** 4;
  });

  // Someone crosses the room from the left. Their shadow passes each window, then the doorway,
  // where it sweeps over the light on the cobbles.
  // They walk on into the doorway: stopping short would leave their shadow on the last window's
  // light until the loop starts over, and it would vanish in one frame.
  const walkerAt = (s: number) => Math.min(0.6, -7.6 + (6.6 / 3.6) * Math.max(0, s - 0.6));
  const crossingAt = (s: number) => lerp(-0.45, 1.45, clamp((s - 4.1) / 1.7, 0, 1));
  const room = own(part("spill_glow"));
  const COBBLES = 0;
  const DOORWAY = 1;
  const WINDOW = 2;
  const surface = perVertex(room, (x, y) => (y < 0.02 ? COBBLES : x > -1 ? DOORWAY : WINDOW));
  // Across the light on the cobbles, which fans out from the door; along the wall for a window.
  const across = perVertex(room, (x, y, z) => {
    if (y >= 0.02) return x;
    const v = (z - 0.25) / 2.04;
    return (x - lerp(-0.4, -1.56, v)) / lerp(0.43, 1.88, v);
  });
  const lightRoom = lightField(room, "alpha", (i, s) => {
    if (surface[i] === COBBLES) return 1 - 0.88 * exp(-(((across[i] - crossingAt(s)) / 0.2) ** 2));
    if (surface[i] === DOORWAY) return 1 - 0.6 * exp(-(((crossingAt(s) - 0.5) / 0.3) ** 2));
    return 1 - 0.72 * exp(-(((across[i] - walkerAt(s)) / 0.42) ** 2));
  });

  // Only the wide view has windows. The shadow is shoulders, neck and head, softened by the glass.
  const panes = hasWindows ? own(part("panes")) : undefined;
  const paneX = panes && perVertex(panes, (x) => x);
  const reach = panes && perVertex(panes, (_, y) =>
    y < 1.92 ? 0.25 : y < 2.02 ? 0.1 : y < 2.32 ? 0.135 * Math.sqrt(Math.max(0, 1 - ((y - 2.17) / 0.17) ** 2)) : 0,
  );
  const lightPanes = panes && lightField(panes, "colour", (i, walker) =>
    reach![i] ? 1 - 0.5 * (1 - smoothstep(abs(paneX![i] - walker), reach![i] * 0.7, reach![i] * 1.25)) : 1,
  );

  return (seconds: number) => {
    const s = seconds % STREET_LOOP_SECONDS;
    const phase = (s * 2 * PI) / STREET_LOOP_SECONDS;

    cloud.position.x = 1.16 * sin(phase) + 0.12 * sin(2 * phase);

    // A small gust rolls along the cloth. Each free vertex keeps its distance to the seam.
    const gust = 0.19 * beat(s, 0.07, 1.06, 1.48, 3.15) + 0.25 * beat(s, 7.04, 8.77, 9.32, 11.47);
    for (let i = 0; i < hem.count; i++) {
      const x = hemRest.getX(i);
      const y = hemRest.getY(i);
      if (y > -0.001) continue;
      const angle = 0.07 * sin(phase * 3) + gust * (0.9 + 0.55 * sin(phase * 5 - 3 * x));
      hem.setXYZ(i, x, y * cos(angle), -y * sin(angle));
    }
    hem.needsUpdate = true;

    // The E loses contact twice, then the whole sign surges and settles. Never more than three
    // changes in a second, and the other letters stay lit so OPEN remains readable.
    const fault = Math.max(beat(s, 7.3, 7.38, 7.5, 7.62), beat(s, 7.92, 8, 8.3, 8.42));
    const surge = beat(s, 8.4, 8.55, 8.65, 10.2);
    const hum = 0.86 + 0.07 * cos(phase * 3) + 0.14 * surge - 0.16 * fault;
    lightLetters(fault);
    neon.material.color.setScalar(Math.min(1, hum + 0.08));
    halo.material.opacity = hum;

    // The room's flicker is the same everywhere, so it goes on the paint and not each vertex.
    const flame = 0.95 + 0.06 * sin(phase * 5) + 0.04 * sin(phase * 11 + 1);
    room.material.opacity = flame;
    // The room is still outside the walk, so hold the time there.
    lightRoom(clamp(s, 0.6, 5.8));
    if (panes) {
      const glass = 0.93 + 0.07 * flame;
      panes.material.color.setRGB(glass, glass * glass, glass * glass);
      lightPanes!(walkerAt(s));
    }

    lightBulbs(phase);

    // The doorway is on the doorman's right in both views.
    const glance = beat(s, 2.43, 3.34, 4.17, 5.45);
    const nod = beat(s, 3.36, 3.69, 3.78, 4.27);
    const shift = beat(s, 8.1, 9.52, 10.63, 11.97);
    const breath = sin(3 * phase) + 0.18 * sin(6 * phase);
    chest.scale.y = 1 + 0.018 * breath;
    chest.rotation.z = 0.021 * glance - 0.045 * shift + 0.007 * sin(2 * phase);
    head.rotation.set(0.1 * nod - 0.022 * breath, -0.54 * glance + 0.13 * shift, -0.034 * sin(phase * 2), "YXZ");
  };
}
