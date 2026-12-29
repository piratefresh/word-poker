import { Group, MathUtils, Mesh, Quaternion, Vector3, type PerspectiveCamera } from "three";

import { disposeArt, glow, pivotPart, sparkle } from "./arrival-art";

const { smoothstep, clamp } = MathUtils;
const turn = (pivot: Vector3, end: Vector3, to: Vector3) =>
  new Quaternion().setFromUnitVectors(end.clone().sub(pivot).normalize(), to.normalize());

/** Home has just a chest and a head. Give the folded arms, cap and glasses their own pivots
 * for the close-up without altering the mesh shared by later visits to Home. */
export function bouncer(street: Group) {
  const portrait = street.name === "portrait";
  const body = street.getObjectByName(`${street.name}_chest`);
  const face = street.getObjectByName(`${street.name}_head`);
  if (!(body instanceof Mesh) || !(face instanceof Mesh)) throw new Error("Missing street bouncer");
  const chest = new Group();
  const head = new Group();
  const at = body.position;
  const shoulder = new Vector3(0.194, 0.337, 0.121);
  const elbow = new Vector3(0.252, 0.014, 0.237);
  const left = new Vector3(-0.228, 0.338, 0.014);
  const cap = new Vector3(-0.007, 0.237, 0.01);
  const torso = pivotPart(body, new Vector3(), [0, 88], [208, 212]);
  const upper = pivotPart(body, shoulder, [212, 236], [308, 332]);
  const lower = pivotPart(body, elbow, [236, 308]);
  const loose = pivotPart(body, left, [88, 208]);
  const glasses = pivotPart(face, new Vector3(), [0, 20], [60, 88]);
  const hat = pivotPart(face, cap, [20, 60], [88, 112]);
  const parts = [torso, upper, lower, loose, glasses, hat];
  head.position.copy(face.position);
  head.add(glasses.joint, hat.joint);
  chest.add(torso.joint, upper.joint, lower.joint, loose.joint, head);

  const raise = turn(shoulder, elbow, new Vector3(0.095, 0.132, 0.311));
  const shield = turn(elbow, new Vector3(-0.16, 0.166, 0.291), new Vector3(-0.403, 0.191, 0.02));
  const lowerLeft = turn(left, new Vector3(-0.35, 0.013, 0.1), new Vector3(-0.215, -0.249, 0.13));
  const rest = new Quaternion();
  const lenses = [[-0.097, 0.129], [0.023, 0.159]].map(([x, z]) => {
    const lens = new Group();
    lens.rotation.y = -0.247;
    head.add(lens);
    const light = glow(lens, "#ff8e37", 0.144, 0.128);
    const star = sparkle(lens, "#fffacf");
    star.position.z = 0.003;
    return { lens, light, star, x, z };
  });

  street.add(chest);
  body.visible = false;
  return {
    pose(t: number, camera: PerspectiveCamera) {
      const look = smoothstep(t, 0.225, 0.482);
      const reach = smoothstep(t, 0.52, 0.716);
      const duck = smoothstep(t, 0.584, 0.749);
      const angle = look * (1 - reach);
      const bob = Math.sin(clamp((t - 0.561) / 0.23, 0, 1) * Math.PI);
      const startle = Math.sin(clamp((t - 0.248) / 0.29, 0, 1) * Math.PI);
      const flash = smoothstep(t, 0.14, 0.41) * (1 - smoothstep(t, 0.555, 0.74));
      const light = Math.max(flash, 0.81 * smoothstep(t, 1.24, 1.3) * (1 - smoothstep(t, 1.32, 1.46)));
      chest.position.copy(at);
      chest.position.y += -0.114 * duck + 0.023 * startle;
      chest.rotation.set(-0.093 * angle + 0.32 * duck, -0.158 * look + 0.018 * duck, 0.073 * angle - 0.18 * duck, "YXZ");
      head.rotation.set(-0.526 * angle + 0.24 * duck, -0.378 * angle + 0.1 * duck, -0.064 * angle + 0.122 * duck, "YXZ");
      upper.joint.quaternion.slerpQuaternions(rest, raise, reach);
      lower.joint.position.copy(elbow).sub(shoulder).applyQuaternion(upper.joint.quaternion).add(shoulder);
      lower.joint.quaternion.slerpQuaternions(rest, shield, reach);
      loose.joint.quaternion.slerpQuaternions(rest, lowerLeft, reach * 0.61);
      hat.joint.position.y = cap.y + 0.043 * bob;
      hat.joint.rotation.set(-0.052 * bob, 0.04 * bob, 0.08 * bob);
      for (const part of parts) part.material.color.setRGB(1 + 0.73 * light, 1 + 0.3 * light, 1 + 0.05 * light);
      lenses.forEach(({ lens, light, star, x, z }, i) => {
        const r = clamp((t - 0.211 + 0.039 * i) / 0.31, 0, 1);
        const power = Math.sin(r * Math.PI) ** 0.73;
        lens.position.set(x - 0.002 + (r - 0.52) * 0.074, 0.148 + (0.5 - r) * 0.042, z + 0.007 + (r - 0.5) * 0.019);
        lens.visible = power > 0.001;
        star.scale.set(0.02 * power, 0.034 * power, 1);
        star.rotation.z = 0.18 * Math.sin(r * Math.PI * 2);
        light.material.opacity = 0.84 * power;
      });

      const push = smoothstep(t, 0.105, 0.773);
      const follow = smoothstep(t, 0.54, 0.75);
      camera.position.set(-0.68 - 0.56 * push, 0.325 - 0.145 * push, portrait ? 3.375 : 2.85).add(at);
      camera.lookAt(at.x - 0.066 - 0.016 * push + 0.148 * follow, at.y + 0.42 - 0.058 * follow, at.z + 0.035);
      camera.fov = portrait ? 33 : 24;
    },
    dispose() {
      body.visible = true;
      disposeArt(chest);
    },
  };
}
