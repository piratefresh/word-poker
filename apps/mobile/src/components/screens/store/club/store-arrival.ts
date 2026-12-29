import { Group, MathUtils, PerspectiveCamera, type Scene } from "three";

import { disposeArt } from "./arrival-art";
import { bouncer } from "./bouncer";
import type { Club } from "./club";
import { clubCeiling } from "./club-ceiling";
import { shootingStar } from "./shooting-star";
import { CABINET_HEIGHT, type Cabinet } from "../store-frame";
import { ALIGNED } from "../store-stage";

const { lerp, smoothstep } = MathUtils;
const SKY = 0.775;
const CRASH = 1.318;
const INSIDE = 1.433;
export const LAND = 1.817;

// The machine is 2.18 metres tall on the street. The interior uses the cabinet export's units.
const UNIT = CABINET_HEIGHT / 2.18;
const ROOF_Y = 3.534;

interface Arrival {
  at: (seconds: number) => { scene: Group | Scene; camera: PerspectiveCamera };
  dispose: () => void;
}

function viewOffset({ view }: PerspectiveCamera) {
  if (!view) throw new Error("The Store camera needs its view offset.");
  return view;
}

/** Pose the street, then the room, on one clock. Either shot can be left between any two frames. */
export function createArrival(
  street: Group, club: Club, home: PerspectiveCamera, target: PerspectiveCamera, { clearTop, clearBottom }: Cabinet,
): Arrival {
  const { room, cabinet, wide } = club;
  const portrait = street.name === "portrait";
  const roofX = portrait ? -2.54 : -3.49;
  const cut = viewOffset(target);
  const aspect = cut.width / cut.height;
  const camera = new PerspectiveCamera(30, aspect, 0.025, 230);
  // Use the whole scene for the flight. Move to the cabinet's final position on the dolly.
  const lift = (cut.height - clearTop - clearBottom) / 2;
  const space = (clearBottom - clearTop) / cut.height;
  const fit = MathUtils.clamp(space / (wide ? 0.71 : 0.63), 0.46, 1);
  const skyLift = wide ? 0 : Math.min(0, lift - cut.height * 0.1);
  const floorLift = lift + cut.height * (clearTop ? 0.042 : 0.1) * fit;
  camera.setViewOffset(cut.fullWidth, cut.fullHeight, 0, lift, cut.width, cut.height);
  camera.zoom = Math.max(fit, 0.82);
  const interior = new Group();
  interior.scale.setScalar(UNIT);
  const ceiling = clubCeiling(interior, wide);
  const guard = bouncer(street);
  const star = shootingStar(street, cabinet, roofX, ROOF_Y, wide);
  room.add(interior);
  const streetShot = { scene: street, camera };
  const clubShot = { scene: room, camera };
  const settled = { scene: room, camera: target };

  function fly(t: number) {
    const left = CRASH - t;
    const up = smoothstep(t, SKY, 0.984);
    const back = smoothstep(t, 0.995, 1.395);
    const approach = smoothstep(t, 0.852, 1.486);
    const impact = Math.max(0, -left);
    const shake = Math.sin(65 * impact) * 0.075 * Math.exp(-6 * impact);
    const start = portrait ? -1.3 : -1.72;
    const x = lerp(lerp(start, roofX - (portrait ? 1.37 : 1.25), up), roofX + (portrait ? 0.34 : 0.9), back);
    const y = lerp(lerp(4.48, 6.74, up), 3.08, back);
    camera.position.set(
      lerp(portrait ? -3.87 : -5.9, roofX - 1.73, approach),
      1.54 + 0.42 * approach + shake,
      lerp(portrait ? 9.89 : 10.43, portrait ? 7.61 : 8.48, approach),
    );
    camera.lookAt(x, y - shake * 0.76, -0.45);
    camera.fov = (portrait ? 45 : 36) + (portrait ? 2 : 3.4) * up * (1 - back);
    camera.setViewOffset(cut.fullWidth, cut.fullHeight, 0, skyLift, cut.width, cut.height);
    camera.zoom = Math.max(fit, 0.9);
    if (cabinet.parent !== street) street.add(cabinet);
    cabinet.scale.setScalar(1 / UNIT);
    cabinet.position.set(roofX - 6.16 * left, ROOF_Y + 13.78 * left - 5.58 * left * left, -0.48);
    cabinet.rotation.set(-0.12 - 0.05 * back, 0.22 - 0.14 * back, 0.27 - 0.18 * back);
    star.fly(camera, t, -left);
  }

  function land(t: number) {
    const strike = t - LAND;
    const remain = Math.max(0, -strike);
    const impact = Math.max(0, strike);
    const descent = smoothstep(t, 1.502, 1.855);
    const arrive = smoothstep(t, INSIDE, 1.897);
    const dolly = smoothstep(t, 1.915, ALIGNED);
    const shake = 0.073 * Math.sin(impact * 51) * Math.exp(-16 * impact);
    camera.position.set(
      lerp(-1.15, -0.83, arrive), lerp(0.706, 1.31, arrive) + shake, lerp(5.03, wide ? 5.35 : 5.65, arrive),
    ).multiplyScalar(UNIT).lerp(target.position, dolly);
    camera.lookAt(
      lerp(-0.83, -0.039, descent) * UNIT * (1 - dolly),
      lerp((lerp(4.22, 1.31, descent) - shake * 0.66) * UNIT, target.position.y, dolly),
      -0.34 * UNIT * (1 - dolly),
    );
    camera.fov = lerp(lerp(wide ? 43 : 47, wide ? 37 : 39, descent), target.fov, dolly);
    const floor = lerp(lift, floorLift, descent);
    camera.zoom = lerp(lerp(Math.max(fit, 0.9), fit, descent), 1, dolly);
    camera.setViewOffset(
      cut.fullWidth, cut.fullHeight, cut.offsetX * dolly, lerp(floor, cut.offsetY, dolly),
      cut.width, cut.height,
    );
    camera.aspect = lerp(aspect, target.aspect, dolly);
    const recoil = Math.min(1, impact / 0.141);
    const flight = Math.min(1, remain / 0.39);
    const y = 12.12 * remain - 4.1 * remain * remain + 0.284 * recoil * (1 - recoil);
    const bump = Math.sin(Math.PI * recoil);
    if (cabinet.parent !== room) room.add(cabinet);
    cabinet.scale.setScalar(1);
    cabinet.position.set(-2.19 * remain, y, -0.091 * flight).multiplyScalar(UNIT);
    cabinet.rotation.set(-0.093 * flight, 0.2 * flight - 0.021 * bump, 0.132 * flight + 0.018 * bump);
    star.inside(interior, UNIT, t);
    ceiling(t - CRASH, strike);
  }

  function reset() {
    if (cabinet.parent !== room) room.add(cabinet);
    cabinet.scale.setScalar(1);
    cabinet.position.set(0, 0, 0);
    cabinet.rotation.set(0, 0, 0);
  }

  return {
    at(t) {
      if (t >= INSIDE) club.players?.(0, t - LAND);
      if (t >= ALIGNED) {
        reset();
        return settled;
      }
      if (t < INSIDE) {
        guard.pose(t, camera);
        if (t < 0.141) return { scene: street, camera: home };
        if (t >= SKY) fly(t);
      } else land(t);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      return t < INSIDE ? streetShot : clubShot;
    },
    dispose() {
      reset();
      club.players?.(0);
      guard.dispose();
      star.dispose();
      disposeArt(interior);
    },
  };
}
