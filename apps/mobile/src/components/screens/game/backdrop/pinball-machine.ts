import {
  AnimationMixer,
  Group,
  LoopOnce,
  MathUtils,
  OrthographicCamera,
  Raycaster,
  Vector2,
  type AnimationClip,
  type Object3D,
} from "three";

type MachineModel = { scenes: Object3D[]; animations: AnimationClip[] };

// Blend into a detour and back out before the next physical contact.
function stretch(frame: number, enter: number, from: number, to: number, leave: number) {
  return MathUtils.smoothstep(frame, enter, from) * (1 - MathUtils.smoothstep(frame, to, leave));
}

const TARGETS = {
  LeftPaddle: "flick",
  Ball: "allIn",
  RightPaddle: "kick",
  Saturn: "orbit",
  Moons: "orbit",
  Star: "bump",
  Lock: "bump",
} as const;

export type PinballHit = (typeof TARGETS)[keyof typeof TARGETS] | "solar" | "ice";

export interface PinballPose {
  hand: number;
  win: number;
  layout: number;
  hideRight?: boolean;
  kick: number;
  flick: number;
  bet: number;
  raise: number;
  allIn: number;
  orbit: number;
  bump: number;
  solar: number;
  ice: number;
}

/** Each camera has its own cabinet. Their enamel, lamps and moving parts use the same clocks. */
export function pinballMachine(model: MachineModel, wide: boolean) {
  const table = model.scenes[wide ? 1 : 0].clone();
  const prefix = wide ? "Wide" : "Tall";
  function part(name: string) {
    const node = table.getObjectByName(prefix + name);
    if (!node) throw new Error("Missing pinball part " + name);
    return node;
  }
  const lens = part("Camera");
  if (!(lens instanceof OrthographicCamera)) throw new Error("Missing pinball camera");
  // Keep the camera's authored gate when Fiber resizes the drawing buffer.
  const camera = Object.assign(lens, { manual: true });
  // The deck bleeds to the edges. Scale the two assemblies uniformly about their
  // own sockets so the ball stays round and the flippers still meet their guides.
  function assembly(anchor: Object3D, ...other: Object3D[]) {
    const group = new Group();
    const center = anchor.position.clone();
    anchor.parent!.add(group);
    group.add(anchor, ...other);
    return (x: number, y: number, safeHeight: number, top: number, dx = 0, dy = 0) => {
      group.scale.set(x, y, y);
      group.position.set(center.x * (1 - x) + dx, center.y * (safeHeight - y) - top + dy, 0);
    };
  }
  const left = assembly(part("Lane"));
  const planet = part("Orrery");
  const right = assembly(planet, part("Return"));
  const goldCap = part("Solar");
  const blueCap = part("Ice");
  const solar = assembly(goldCap);
  const ice = assembly(blueCap);
  const ball = part("Ball");
  const viewport = new Vector2();
  let bumperRadius = 0;
  // Motion between sockets follows the whole playfield. Local bounces and
  // contacts stay in the same units as the flippers on every aspect ratio.
  const runner = part("Runner");
  const unit = runner.scale.x;
  const track = new Group();
  runner.parent!.add(track);
  track.add(runner);
  let followOrbit: ((frame: number) => void) | undefined;
  function fit(width: number, height: number, top = 0, bottom = 0) {
    const x = width / (camera.right - camera.left);
    const y = height / (camera.top - camera.bottom);
    const safeHeight = (height - top - bottom) / height;
    const inset = top / (y * Math.cos(camera.rotation.x));
    // Short phones and near-square tablets reserve proportionally more of
    // each side for seat labels. Keep the same scale on both flippers.
    const clearance = wide ? Math.min(1, width / 720, width / (height * 2)) : 1;
    const k = Math.min(x, y * safeHeight) * clearance;
    viewport.set(width, height);
    // The glow shares the cap mesh. Keep its outer ring out of the touch target.
    bumperRadius = MathUtils.clamp(22, 0.17 * unit * k, 0.26 * unit * k);
    left(k / x, k / y, safeHeight, inset);
    right(k / x, k / y, safeHeight, inset);
    solar(k / x, k / y, safeHeight, inset);
    const playHeight = height - top - bottom;
    const vertical = y * Math.cos(camera.rotation.x);
    // A low landscape table brings the hero badge up under the blue socket.
    const lift = wide ? MathUtils.clamp((358 - playHeight) / 38, 0, 1) : 0;
    const dx = (lift * 14) / x;
    const dy = (lift * 30) / vertical;
    ice(k / x, k / y, safeHeight, inset, dx, dy);
    track.scale.y = safeHeight;
    track.position.set(0, -inset, 0);
    const base = runner.scale
      .set((unit * k) / x, (unit * k) / (y * safeHeight), (unit * k) / y)
      .clone();
    followOrbit = undefined;
    if (!wide && playHeight < 844) {
      // Above the names on short phones, between the names and tiles otherwise.
      const high = playHeight < 800;
      const extraHeader = Math.max(0, width - 720) * 0.06;
      const lane = high ? 82 + extraHeader : Math.max(playHeight / 4, 208 - 2 * extraHeader);
      const altitude = ((playHeight * 208) / 844 - lane) / vertical;
      const narrow = high ? Math.min(1, 5 / (0.1135 * unit * k)) : 1;
      followOrbit = (frame) => {
        const crest = stretch(frame, 42, 49, 73, 80);
        track.position.y = -inset + altitude * crest;
        runner.scale.copy(base).multiplyScalar(1 - (1 - narrow) * crest);
      };
    } else if (wide) {
      // The practice badge covers the entrance to the top rail on short
      // screens. On a square tablet the opponent seat reaches further left.
      const tunnel = width < 810;
      const square = MathUtils.clamp((1.38 - width / height) / 0.26, 0, 1);
      followOrbit = (frame) => {
        const dock = stretch(frame, 73, 79, 79, 85) + stretch(frame, 85, 90, 93, 99);
        const cover = tunnel ? stretch(frame, 36, 39, 48, 50) : 0;
        track.position.set(
          dx * dock - ((square * 26) / x) * stretch(frame, 35, 39, 43, 46),
          dy * dock - inset,
          -0.32 * unit * cover,
        );
      };
    }
  }
  const ray = new Raycaster();
  const targets = Object.keys(TARGETS).map(part);
  const center = ball.position.clone();
  function hit(x: number, y: number): PinballHit | undefined {
    ray.setFromCamera(new Vector2(2 * x - 1, 1 - 2 * y), camera);
    const [contact] = ray.intersectObjects(targets, false);
    if (contact) return TARGETS[contact.object.name.slice(prefix.length) as keyof typeof TARGETS];
    // Allow a thumb to land beside the chrome, but give a direct flipper hit priority.
    function near(object: Object3D, radius: number) {
      object.getWorldPosition(center).project(camera);
      return (
        Math.hypot(((1 + center.x) / 2 - x) * viewport.x, ((1 - center.y) / 2 - y) * viewport.y) <=
        radius
      );
    }
    if (near(ball, 22)) return "allIn";
    if (near(goldCap, bumperRadius)) return "solar";
    if (near(blueCap, bumperRadius)) return "ice";
  }

  const mixer = new AnimationMixer(table);
  function clip(name: string) {
    const data = model.animations.find((entry) => entry.name === prefix + name);
    if (!data) throw new Error("Missing pinball animation " + name);
    const action = mixer.clipAction(data);
    action.setLoop(LoopOnce, 1);
    action.clampWhenFinished = true;
    action.paused = true;
    return action.play();
  }
  const hand = clip("Hand");
  const layout = clip("Layout");
  const kick = clip("Kick");
  const orbit = clip("Orbit");
  const bump = clip("Bump");
  const strokes = [
    ["flick", clip("Flick")],
    ["bet", clip("Bet")],
    ["raise", clip("Raise")],
    ["allIn", clip("AllIn")],
    ["win", clip("Win")],
    ["solar", clip("Solar")],
    ["ice", clip("Ice")],
  ] as const;

  function pose(at: PinballPose) {
    planet.parent!.visible = !at.hideRight;
    hand.time = at.hand;
    layout.time = at.layout;
    kick.time = at.kick;
    orbit.time = at.orbit;
    bump.time = at.bump;
    // One lane, one ball. A paused action would still pull the ball toward
    // its initial position, so only the current shot gets a mixer weight.
    for (const [key, action] of strokes) {
      action.enabled = at[key] > 0;
      if (action.enabled) action.time = at[key];
    }
    mixer.update(0);
    followOrbit?.(at.allIn * 60);
  }
  return { camera, table, pose, hit, fit };
}
