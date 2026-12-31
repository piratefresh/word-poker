import { MathUtils, Quaternion, Vector3, type Object3D } from "three";

import { fitArms, BRIM_OFFSET } from "./dealer-arms";
import { cueTrack, dealLean, gestureTrack, pointing, REST_WRIST } from "./dealer-motion";
import { BRING, CONTACT, DOWN, LAND, RELEASE, SLOT, UP, type SoloClock } from "./solo-clock";

const { smoothstep, smootherstep, lerp, degToRad, clamp } = MathUtils;
const { sin, PI, min, max } = Math;
const X = new Vector3(1, 0, 0),
  Y = new Vector3(0, 1, 0),
  Z = new Vector3(0, 0, 1);
const CHEST = new Vector3(0.19, 0.985, -4.13);
const TOUCH = BRIM_OFFSET.clone().applyQuaternion(pointing);

function path(...keys: [number, number, number, number][]) {
  const track = (i: number) => cueTrack(...keys.map((k): [number, number] => [k[0], k[i]]));
  const x = track(1),
    y = track(2),
    z = track(3);
  return (t: number, p: Vector3) => p.set(x(t), y(t), z(t));
}

const flick = path(
  [0, CHEST.x, CHEST.y, CHEST.z],
  [0.27, 0.25, 0.975, -4.2],
  [RELEASE, 0.2, 0.9, -4.02],
  [0.56, 0.2, 0.89, -4],
  [0.72, 0.335, 0.87, -4.31],
  [0.84, 0.36, 0.79, -4.51],
  [1.08, 0.32, 0.59, -4.59],
  [1.32, 0.32, 0.54, -4.58],
);
const turnHand = cueTrack([0, 0], [0.3, -53], [RELEASE, 38], [0.6, 86], [0.96, -8]);
const tiltHand = cueTrack([0, 34], [0.3, 16], [RELEASE, 8], [0.78, 0]);
const pullAway = path(
  [0.18, REST_WRIST.x, REST_WRIST.y, REST_WRIST.z],
  [0.4, -0.39, 0.85, -4.23],
  [0.57, -0.37, 0.79, -4.5],
  [0.82, -0.315, 0.57, -4.58],
  [1.02, -0.32, 0.54, -4.58],
);

const releaseTilt = degToRad(tiltHand(RELEASE)),
  releaseTurn = degToRad(turnHand(RELEASE));
const launch = flick(RELEASE, new Vector3())
  .addScaledVector(new Vector3(-1, 0, 0).applyAxisAngle(Y, releaseTurn).applyAxisAngle(X, releaseTilt), 0.15)
  .addScaledVector(Y.clone().applyAxisAngle(X, releaseTilt), 0.05);

/** One piece throughout. Its bottom edge rolls about the palm until the wrist releases it. */
export function dealerPose(part: (name: string) => Object3D) {
  const { reach, bend } = fitArms(part);
  const torso = part("torso"),
    head = part("head"),
    visor = part("visor"),
    smile = part("smile");
  const eyes = part("eyes"),
    pupils = part("pupils"),
    brows = part("brows"),
    tile = part("tile");
  const palmShade = part("palmShade");
  const home = torso.position.clone(),
    gaze = pupils.position.clone(),
    lid = brows.position.y,
    smileAt = smile.position.clone();
  const gesture = gestureTrack();
  const wrist = new Vector3(),
    forward = new Vector3(),
    normal = new Vector3(),
    support = new Vector3();
  const lie = new Quaternion(),
    spin = new Quaternion();
  const temp = new Vector3(),
    rest = new Vector3(),
    look = new Vector3();
  function flipAt(t: number) {
    const g = gesture("flip", t, 1);
    return {
      x: g.tileAt.x - 0.078 * Math.cos(degToRad(90 + g.wristTurn)),
      y: g.tileAt.y + 0.128 - 0.078 * sin(g.tiltPalm),
    };
  }
  const start = flipAt(UP),
    end = flipAt(DOWN);

  return (clock: SoloClock, land: Vector3) => {
    const { time, idle, bring, deal, unwind } = clock;
    const down = smootherstep(bring, 0, BRING),
      dealing = deal >= 0;
    const g = gesture(clock.kind, max(0, idle), dealing ? 0 : 1 - unwind, clock.length - SLOT);
    const breath = lerp(g.breathe, sin(time * 1.8), smootherstep(clock.seat, 0, 0.85));
    const out = smoothstep(deal, RELEASE + 0.07, 1.03);
    torso.rotation.set(g.lean + 0.017 * breath + dealLean(deal), g.twist, g.bank, "YXZ");
    torso.position.set(
      home.x + g.balance,
      home.y + 0.008 * breath - 0.016 * g.wind - 0.011 * g.weight + 0.007 * g.examine,
      home.z + 0.017 * g.weight - 0.075 * smootherstep(deal, RELEASE, 1.14),
    );
    torso.updateWorldMatrix(true, false);

    if (dealing) flick(deal, wrist);
    else {
      wrist.copy(g.tileAt).lerp(CHEST, down);
      wrist.z += 0.1 * sin(down * PI);
    }
    wrist.y += 0.004 * breath * down * (1 - smoothstep(deal, 0, 0.24));
    const yawHand = degToRad(dealing ? turnHand(deal) : lerp(90 + g.wristTurn, 0, down));
    lie.setFromAxisAngle(X, dealing ? degToRad(tiltHand(deal)) : lerp(g.tiltPalm, degToRad(34), down));
    normal.copy(Y).applyQuaternion(lie);
    forward.set(-1, 0, 0).applyQuaternion(spin.setFromAxisAngle(Y, yawHand)).applyQuaternion(lie);
    if (out) {
      forward.lerp(temp.set(-0.25, -1, 0.15), out);
      normal.lerp(temp.set(-0.7, 0, 0.6), out);
    }
    reach(1, wrist, forward, normal, out, g);

    if (deal <= RELEASE) {
      const stand = tile.position.copy(wrist).addScaledVector(forward, 0.078);
      stand.y += 0.128;
      if (g.air > 0) {
        stand.x = lerp(start.x, end.x, g.air);
        stand.y = lerp(start.y, end.y, g.air) + 0.62 * 4 * g.air * (1 - g.air);
      }
      support.copy(stand).add(temp.set(0, -0.099, 0.01));
      const rotation = tile.quaternion
        .setFromAxisAngle(Y, g.turn)
        .multiply(spin.setFromAxisAngle(X, g.tilt))
        .multiply(
          spin.setFromAxisAngle(Z, -0.1 * g.lift - 0.036 * g.examine + 0.048 * g.weight - 0.018 * g.breathe),
        );
      stand.sub(support).applyQuaternion(rotation).add(support);
      rotation.multiply(spin.setFromAxisAngle(X, PI / 2 - 0.1 - g.air * PI * 4));
      if (down) {
        stand.lerp(temp.copy(wrist).addScaledVector(forward, 0.15).addScaledVector(normal, 0.05), down);
        rotation.slerp(lie.multiply(spin.setFromAxisAngle(Y, dealing ? yawHand : 0)), down);
      }
    } else {
      // A low throw, one tiny bounce, then friction brings the spin and slide to rest together.
      const s = deal - RELEASE,
        u = 1 - (1 - min(1, s / (LAND - RELEASE))) ** 2.3;
      const fall = s / (CONTACT - RELEASE);
      const hop =
        fall < 1
          ? (1 - fall) * (launch.y - land.y + 4.905 * s * (CONTACT - RELEASE))
          : 0.008 * sin(clamp((deal - CONTACT) / 0.1, 0, 1) * PI);
      tile.position.lerpVectors(launch, land, u);
      tile.position.x += 0.07 * sin(u * PI);
      tile.position.y = land.y + hop;
      tile.quaternion
        .setFromAxisAngle(X, releaseTilt * max(0, 1 - fall))
        .multiply(spin.setFromAxisAngle(Y, lerp(releaseTurn, 4 * PI, u)));
    }

    const flying = g.skyward * (1 - down);
    const glance = smoothstep(bring, 0, 0.2) * (1 - smoothstep(bring, 0.65, 1));
    const follow = smoothstep(deal, 0.3, 0.6) * (1 - smoothstep(deal, 1.1, 1.6));
    const mind = max(glance, follow);
    head.getWorldPosition(look);
    look.y += 0.2;
    const d = look.subVectors(tile.position, look);
    const yaw = Math.atan2(d.x, d.z),
      dip = -Math.atan2(d.y, Math.hypot(d.x, d.z));
    const nod = 0.13 * sin(clamp((bring - 0.85) / 0.4, 0, 1) * PI);
    const aim = (1 - mind) * (1 - down);
    head.rotation.set(
      0.03 +
        nod +
        0.012 * breath +
        g.perk +
        clamp(dip, -0.4, 0.45) * (0.6 * max(glance, follow * 0.45) + 0.46 * g.look * aim) -
        0.39 * g.lean,
      clamp(yaw, -0.91, 0.91) * (0.55 * mind + 0.6 * g.look * aim + 0.48 * flying * aim) -
        0.77 * g.twist -
        0.055 * g.weight +
        0.037 * g.wind,
      -0.48 * g.bank - 0.023 * breath + 0.078 * g.weight - 0.096 * g.examine - 0.046 * g.look - 0.06 * flying,
      "YXZ",
    );
    const eyesOn = min(1, mind + flying + g.see);
    pupils.position.copy(gaze);
    pupils.position.x += clamp(yaw, -1, 1) * 0.011 * eyesOn - 0.005 * g.wind;
    pupils.position.y -= clamp(dip, -0.6, 0.6) * 0.016 * eyesOn;
    const blink =
      (1 - 0.94 * g.wink) * (0.96 - 0.1 * g.perkUp - 0.135 * g.examine + 0.075 * g.wind + 0.06 * flying);
    eyes.scale.y = pupils.scale.y = blink;
    brows.position.y = lid - 0.006 + 0.01 * max(flying, nod * 5, g.brow) - 0.006 * g.wink - 0.005 * g.examine;
    brows.rotation.z = 0.078 * g.brow - 0.033 * g.perkUp;
    brows.scale.y = 1 - 0.19 * g.brow - 0.1 * g.perkUp;
    smile.scale.set(1 + g.perkUp * 0.21, 1 + g.perkUp * 0.49, 1);
    smile.position.y = smileAt.y + 0.002 * g.perkUp;
    smile.rotation.z = 0.063 * g.perkUp;
    visor.rotation.x = -g.brim;
    bend(g, down);
    if (dealing) {
      const fold = smoothstep(deal, 0.24, 0.85);
      pullAway(deal, rest);
      forward.set(0.075 * (1 - fold) + 0.88 * sin(fold * PI) + fold * 0.3, -0.194 - fold, 1 - 0.94 * fold);
      normal.set(0.7 * fold, -1 + fold, -0.1);
      reach(0, rest, forward, normal, fold, g);
    } else {
      rest.copy(g.wrist);
      if (g.tip > 0) {
        // The target is on the hinged visor, in the nodding head's coordinate frame.
        const contact = visor.localToWorld(temp.set(-0.105, 0.014, 0.092));
        rest.addScaledVector(contact.sub(TOUCH).sub(REST_WRIST), g.tip);
        const lift = sin(PI * unwind) * min(1, g.tip * 3);
        rest.x -= lift * 0.106;
        rest.z += lift * 0.14;
      }
      reach(0, rest, g.palmF, g.palmN, 0, g);
    }
    palmShade.position.set(rest.x - 0.012, 0.758, rest.z + 0.106);
    return g;
  };
}
