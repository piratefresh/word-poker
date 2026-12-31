import { MathUtils, Matrix4, Vector3, type Object3D } from "three";
import type { Body } from "./dealer-motion";

const SCALE = 0.145;
const UPPER = 2.75 * SCALE;
const FORE = 2.95 * SCALE;
const GLOVE = 1.38;

export function fitArms(part: (name: string) => Object3D) {
  const torso = part("torso");
  const arms = [0, 1].map((i) => {
    const upper = part(`upper_${i}`),
      fore = part(`fore_${i}`),
      palm = part(`palm_${i}`);
    // The model stores the original sleeve axes and individual knuckle hinges.
    const a = new Vector3().fromArray(upper.userData.axis);
    const b = new Vector3().fromArray(fore.userData.axis);
    const side = i ? 1 : -1;
    palm.scale.set(-side * GLOVE, GLOVE, GLOVE);
    return { upper, fore, palm, a, b, side };
  });
  const shoulder = new Vector3(),
    dir = new Vector3(),
    upperAxis = new Vector3(),
    foreAxis = new Vector3();
  const pole = new Vector3(),
    up = new Vector3(),
    back = new Vector3(),
    across = new Vector3();
  const basis = new Matrix4();

  /** Two-bone reach. Let the shoulder lead, then swing the elbow toward the player. */
  function reach(i: number, wrist: Vector3, fingers: Vector3, normal: Vector3, away: number, g: Body) {
    const { upper, fore, palm, a, b, side } = arms[i];
    shoulder.set(
      side * 2.07 * SCALE,
      3.29 * SCALE + (i ? g.rightLift : g.shrug),
      i ? 0.019 * g.lift : 0.036 * g.lead,
    );
    shoulder.applyMatrix4(torso.matrixWorld);
    dir.subVectors(wrist, shoulder);
    const far = MathUtils.clamp(dir.length(), Math.abs(UPPER - FORE) + 0.001, (UPPER + FORE) * 0.995);
    dir.normalize();
    if (i) pole.set(0.34 + 0.19 * g.lift + 0.07 * g.flick, -1, -0.12 + 0.16 * g.lift);
    else pole.set(-0.36 - 0.24 * g.lead - 0.17 * g.sweep, -0.84, 0.03 + 0.36 * g.lead + 0.16 * g.sweep);
    if (away) pole.lerp(across.set(side * 0.8, -0.6, -0.9), away);
    pole.addScaledVector(dir, -pole.dot(dir)).normalize();
    const along = (far * far + UPPER * UPPER - FORE * FORE) / (2 * far);
    const elbow = fore.position;
    elbow
      .copy(shoulder)
      .addScaledVector(dir, along)
      .addScaledVector(pole, Math.sqrt(Math.max(0, UPPER * UPPER - along * along)));
    upper.position.copy(shoulder);
    upper.quaternion.setFromUnitVectors(a, upperAxis.subVectors(elbow, shoulder).normalize());
    palm.position.copy(dir).multiplyScalar(far).add(shoulder);
    fore.quaternion.setFromUnitVectors(b, foreAxis.subVectors(palm.position, elbow).normalize());
    up.copy(fingers).normalize().negate();
    back.copy(normal).negate();
    back.addScaledVector(up, -back.dot(up)).normalize();
    palm.quaternion.setFromRotationMatrix(basis.makeBasis(across.crossVectors(up, back), up, back));
  }

  const tip = part("finger_0_0"),
    ring = part("finger_0_1"),
    little = part("finger_0_2"),
    cup = part("finger_1_0");
  function bend(g: Body, down: number) {
    const relax = 0.119 * (1 - g.tip);
    tip.rotation.x = relax + 0.28 * g.sweep;
    ring.rotation.x = relax + 2.65 * g.curl;
    little.rotation.x = relax + 0.063 * (1 - g.tip) + 2.86 * g.curl;
    const cradle = (1 - down) * (0.156 + 0.084 * g.lift + 0.031 * g.weight);
    cup.rotation.x = cradle * (1 - g.flick) + g.flick * g.tiltPalm * 0.55;
  }
  return { reach, bend };
}

export const BRIM_OFFSET = new Vector3(0.022, -0.161, 0).multiplyScalar(GLOVE / 1.2);
