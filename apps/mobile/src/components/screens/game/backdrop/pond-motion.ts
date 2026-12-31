import { createRng } from "@wordpoker/game-rules";
import { CatmullRomCurve3, MathUtils, Mesh, type Object3D, type PerspectiveCamera, Vector3 } from "three";

type Waypoint = [x: number, y: number, spreadX?: number, spreadY?: number];
export type PondLayout = "regular" | "inset" | "narrow";

// In camera points. Each route starts deep under the pad, crosses open water and
// comes back under the rim. The little gold fish has its own bank by the lotus.
function bank(wide: boolean, gold: boolean, long: boolean): Waypoint[] {
  if (gold) {
    return wide
      ? [[177, 147], [181, 110, 8, 8], [135, 98, 10, 2], [79, 96, 8, 2],
         [long ? 34 : 56, 113, 5, 6], [62, 157, 9, 8], [123, 168, 12, 9]]
      : [[108, 310], [88, 294, 4, 4], [57, 282, 3, 3], [33, 269, 4, 6],
         [22, 301, 2, 7], [31, long ? 356 : 325, 4, 7], [74, 359, 9, 11]];
  }
  if (wide) {
    return [[506, 218], [613, 148, 13, 7], [681, 105, 14, 10],
            [long ? 724 : 701, long ? 46 : 79, 12, 7], [long ? 778 : 762, long ? 89 : 110, 9, 8],
            [long ? 753 : 724, long ? 132 : 149, 11, 7], [long ? 684 : 637, 164, 13, 5]];
  }
  return [[253, 353], [268, 301, 14, 18], [301, long ? 282 : 302, 10, 6],
          [343, long ? 291 : 317, 5, 9], [354, long ? 350 : 377, 3, 10],
          [344, long ? 406 : 429, 8, 9], [294, 430, 11, 10]];
}

// A shallower strip of open water remains under the Practice badge and Help button.
function compactBank(gold: boolean, long: boolean): Waypoint[] {
  return gold
    ? [[170, 146], [153, 124, 8, 2], [121, 121, 8, 1], [87, 121, 5, 1],
       [long ? 45 : 58, 112, 4, 2], [long ? 28 : 39, 123, 2, 4], [65, 153, 8, 7], [123, 168, 12, 9]]
    : [[520, 208], [642, 174, 7, 5], [683, 113, 7, 6],
       [long ? 704 : 709, long ? 82 : 98, 6, 4], [long ? 755 : 740, long ? 109 : 119, 5, 4],
       [long ? 764 : 736, 131, 6, 2], [long ? 682 : 654, 160, 8, 2]];
}

function swimmer(root: Object3D, camera: PerspectiveCamera, gold: boolean, seed: number, compact: boolean) {
  const wide = root.name === "Wide";
  const name = root.name + (gold ? "Gold" : "Koi");
  const fish = root.getObjectByName(name);
  const body = fish?.getObjectByName(name + "Body");
  if (!fish || !(body instanceof Mesh) || !body.morphTargetInfluences) {
    throw new Error(`Missing swimming rig for ${name}`);
  }
  const weights = body.morphTargetInfluences;
  const halfWidth = wide ? 422 : 195;
  const halfHeight = wide ? 195 : 422;
  const focal = halfHeight / Math.tan(MathUtils.degToRad(camera.fov / 2));
  const depth = fish.position.z - camera.position.z;
  if (compact) fish.scale.multiplyScalar(0.7);
  const size = fish.scale.x;

  // Project the waypoints onto the submerged plane once per pass. The rendered
  // leaf, including the notch and the little pads, occludes the fish and its wake.
  function route(pass: number) {
    const random = createRng(seed + pass);
    const long = pass === 0 || random() < 0.61;
    const [start, ...rest] = compact ? compactBank(gold, long) : bank(wide, gold, long);
    const reverse = pass === 0 ? gold && !wide : pass > 1 && random() < 0.5;
    if (reverse) rest.reverse();
    const points = [start, ...rest].map(([x, y, sx = 0, sy = 0]) => {
      const ray = new Vector3(x + (2 * random() - 1) * sx - halfWidth,
        halfHeight - y - (2 * random() - 1) * sy, -focal).applyQuaternion(camera.quaternion);
      return ray.multiplyScalar(depth / ray.z).add(camera.position);
    });
    const curve = new CatmullRomCurve3(points, true);
    const length = curve.getLength();
    const speed = (gold ? 0.66 : wide ? 1.32 : 1.01) * (0.86 + 0.28 * random());
    return { curve, length, duration: length / speed };
  }

  let pass = 0;
  let path = route(pass);
  // The first glimpse is in open water, already swimming towards the notch.
  const firstGlimpse = gold ? (wide ? 0.25 : 0.44) : compact ? 0.62 : wide ? 0.65 : 0.68;
  const initialStart = -path.duration * firstGlimpse;
  let start = initialStart;
  const phase = createRng(seed)() * 2 * Math.PI;
  const behind = new Vector3();
  const ahead = new Vector3();

  return (seconds: number) => {
    if (seconds < start) {
      pass = 0;
      path = route(pass);
      start = initialStart;
    }
    while (seconds >= start + path.duration) {
      start += path.duration;
      path = route(++pass);
    }
    const { curve, length, duration } = path;
    const progress = (seconds - start) / duration;
    // Dart into cover, then coast in the open. Sample by distance so the
    // spacing of the waypoints doesn't set the tempo of the strokes.
    const lap = progress * 2 * Math.PI;
    const beat = 3 * lap + phase;
    const u = progress + 0.059 * Math.sin(lap) + 0.011 * (Math.sin(beat) - Math.sin(phase));
    const span = size * 0.85 / length;
    curve.getPointAt(u, fish.position);
    curve.getPointAt((u + 1 - span) % 1, behind);
    curve.getPointAt((u + span) % 1, ahead);
    behind.sub(fish.position).normalize();
    ahead.sub(fish.position).normalize();
    const bend = behind.y * ahead.x - behind.x * ahead.y;
    const stroke = seconds * (gold ? 7.8 : 5.7) + phase + 0.42 * Math.sin(beat);
    const force = 0.74 + 0.19 * Math.cos(beat);
    fish.rotation.z = Math.atan2(ahead.x - behind.x, behind.y - ahead.y);
    weights[0] = force * Math.sin(stroke);
    weights[1] = force * Math.cos(stroke);
    weights[2] = MathUtils.clamp(bend * 1.8, -1, 1);
    weights[3] = weights[2] ** 2;
  };
}

/** The table's idle clock is independent of the flower, the deal and the game RNG. */
export function pondMotion(
  root: Object3D, camera: PerspectiveCamera, random = Math.random, layout: PondLayout = "regular",
) {
  // Separate streams keep both paths stable through skipped frames and seeks.
  const compact = layout !== "regular";
  const koi = swimmer(root, camera, false, random() * 2 ** 32, compact);
  const gold = swimmer(root, camera, true, random() * 2 ** 32, compact);
  const regular = root.getObjectByName(root.name + "Raise");
  const narrow = root.getObjectByName("WideNarrowRaise");
  const reflection = layout === "narrow" ? narrow : regular;
  if (!reflection) throw new Error("Missing pond reflection");
  if (regular) regular.visible = false;
  if (narrow) narrow.visible = false;
  reflection.scale.setScalar(1);
  return (seconds: number, raising = false) => {
    reflection.visible = raising;
    koi(seconds);
    gold(seconds);
  };
}
