import { MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import { DOWN, SLOT, UP, type Gesture } from "./solo-clock";

const { smoothstep, smootherstep, clamp } = MathUtils;
const { sin, cos, PI } = Math;
const v = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);

/** Cubic Hermite keys with flat tangents at reversals. No filtering history to rewind. */
export function cueTrack(...keys: [number, number][]) {
  const end = keys.length - 1;
  const grade = (i: number) => (keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]);
  const slopes = keys.map((_, i) => {
    if (i === 0 || i === end) return 0;
    const a = grade(i - 1),
      b = grade(i);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return (t: number) => {
    if (t <= keys[0][0]) return keys[0][1];
    if (t >= keys[end][0]) return keys[end][1];
    let i = 0;
    while (keys[i + 1][0] <= t) i++;
    const [t0, a] = keys[i],
      [t1, b] = keys[i + 1],
      d = t1 - t0,
      u = (t - t0) / d,
      w = 1 - u;
    return (
      a * (1 + 2 * u) * w * w +
      slopes[i] * d * u * w * w +
      b * u * u * (3 - 2 * u) -
      slopes[i + 1] * d * u * u * w
    );
  };
}

export const REST_WRIST = v(-0.344, 0.8107, -3.998);

function palmFrame(forward: Vector3, normal: Vector3) {
  const up = forward.negate().normalize(),
    back = normal.negate();
  back.addScaledVector(up, -back.dot(up)).normalize();
  return new Quaternion().setFromRotationMatrix(
    new Matrix4().makeBasis(v().crossVectors(up, back), up, back),
  );
}
const relaxed = palmFrame(v(0.075, -0.194, 1), v(0, -1, -0.1));
const preparing = palmFrame(v(-0.13, 0.26, 0.96), v(0.96, -0.3, 0.16));
export const pointing = palmFrame(v(0.747, 0.606, -0.271), v(0.51, -0.791, -0.45));
const returning = palmFrame(v(0.5, 0.22, 0.82), v(0.799, -0.52, -0.21));

const bill = cueTrack([2.3, 0], [2.48, 0.147], [2.58, 0.14], [2.79, 0]);
const acknowledge = cueTrack(
  [0.91, 0],
  [1.32, -0.043],
  [1.83, -0.017],
  [2.29, -0.024],
  [2.565, 0.114],
  [2.91, -0.013],
  [3.17, 0.006],
  [3.57, 0],
);
const roll = cueTrack(
  [0.88, 0],
  [1.24, -0.076],
  [1.62, -0.203],
  [2.02, -0.291],
  [2.52, 0.032],
  [2.88, -0.066],
  [3.44, -0.085],
  [4.15, -0.062],
  [4.49, 0.027],
  [4.77, 0],
);
const angle = cueTrack(
  [0.9, 0],
  [1.45, -0.136],
  [1.9, -0.175],
  [2.48, -0.03],
  [2.96, -0.074],
  [3.78, -0.126],
  [4.44, 0.029],
  [4.73, 0],
);
const curiosity = cueTrack(
  [1.19, 0],
  [1.65, -0.028],
  [2.47, -0.051],
  [2.843, 0.006],
  [3.16, -0.018],
  [3.59, 0.086],
  [3.91, -0.012],
  [4.25, 0],
);
const shift = cueTrack(
  [0.74, 0],
  [1.24, 0.04],
  [1.8, -0.013],
  [2.45, 0.026],
  [3.17, 0.019],
  [3.65, 0.051],
  [4.45, 0],
);
const saluteLean = cueTrack(
  [0.85, 0],
  [1.274, -0.047],
  [1.83, -0.013],
  [2.29, 0.026],
  [2.61, 0.069],
  [3.256, -0.008],
  [4.13, 0],
);
// Lead into the impulse and keep the catching hand moving down through contact.
const give = cueTrack(
  [0.61, 0],
  [1.08, -0.077],
  [UP - 0.05, -0.036],
  [UP, 0.044],
  [UP + 0.07, 0.119],
  [1.645, 0.044],
  [DOWN - 0.13, 0.088],
  [DOWN - 0.05, 0.071],
  [DOWN, 0.012],
  [DOWN + 0.05, -0.051],
  [DOWN + 0.13, -0.075],
  [2.7, 0.006],
  [3.17, 0],
);
const flipPitch = cueTrack(
  [0.74, 0],
  [1.08, 0.158],
  [UP, -0.071],
  [UP + 0.15, -0.278],
  [1.646, -0.127],
  [DOWN - 0.05, -0.028],
  [DOWN, 0],
  [DOWN + 0.13, 0.113],
  [2.7, -0.022],
  [3.17, 0],
);
const flipLean = cueTrack(
  [0.61, 0],
  [1.08, 0.051],
  [1.45, -0.061],
  [1.878, -0.024],
  [DOWN + 0.13, 0.054],
  [2.91, -0.008],
  [3.57, 0],
);
const sky = cueTrack(
  [0.85, 0],
  [1.13, 0.102],
  [1.49, -0.151],
  [1.739, -0.176],
  [1.923, -0.056],
  [DOWN + 0.13, 0.183],
  [2.565, 0.11],
  [3.17, 0],
);
export const dealLean = cueTrack([0, 0], [0.3, -0.035], [0.56, 0.09], [1.2, 0]);

/** Allocate the scratch transforms once per dealer. The sample is valid until the next call. */
export function gestureTrack() {
  const q = new Quaternion(),
    viaPoint = new Quaternion();
  const palmF = v(),
    palmN = v(),
    wrist = v(),
    tileAt = v();
  return function gesture(k: Gesture, t: number, mix: number, rest = 0) {
    const hold = (a: number, b: number, c: number, d: number) =>
      smootherstep(t, a, b) * (1 - smootherstep(t, c, d));
    const blink = (at: number) => hold(at - 0.075, at, at + 0.025, at + 0.153);
    const visor = k === "visor" ? mix : 0,
      read = k === "lamp" ? mix : 0,
      toss = k === "flip" ? mix : 0;
    let breathe = mix * (0.9 * sin((2 * PI * t) / SLOT) + 0.1 * sin((4 * PI * t) / SLOT));
    const quiet = rest > 0 && t > SLOT ? clamp((t - SLOT) / rest, 0, 1) : 0;
    if (quiet) {
      t = SLOT;
      breathe = ((1.1 * rest) / SLOT) * sin(quiet * 2 * PI) * mix;
    }
    const breathWeight = mix * (cos((t * 2 * PI) / SLOT) - cos((t * 4 * PI) / SLOT));
    const raise = hold(1.096, 2.314, 2.774, 4.23);
    const tip = visor * raise;
    const nod = visor * acknowledge(t),
      brim = visor * bill(t);
    const wind = visor * hold(0.85, 1.274, 1.274, 1.878);
    const lead = visor * hold(0.91, 2.064, 2.774, 4.031);
    const downstroke = t >= 2.774;
    const sweep = visor * sin(PI * raise),
      weight = visor * hold(1.13, 2.29, 2.91, 4.246);
    const curl = visor * hold(1.274, 2.136, 3.206, 4.031);
    // Interpolate complete hand frames. Independent normal and finger tracks
    // used to become almost parallel as the hand passed the dealer's ear.
    q.copy(relaxed);
    if (tip > 0) {
      const via = downstroke ? returning : preparing;
      const amount = smoothstep(t, 1.13, 2.316) * (1 - smoothstep(t, 2.783, 4.142));
      q.slerp(via, amount).slerp(viaPoint.copy(via).slerp(pointing, amount), amount);
      if (mix < 1) q.slerp(relaxed, 1 - mix);
    }
    palmF.set(0, -1, 0).applyQuaternion(q);
    palmN.set(0, 0, -1).applyQuaternion(q);
    wrist.copy(REST_WRIST);
    // A broad outward arc on the lift, a smaller arc toward us on the return.
    wrist.x -= (downstroke ? 0.139 : 0.231) * sweep;
    wrist.y += (downstroke ? 0.052 : -0.022) * sweep;
    wrist.z += (downstroke ? 0.204 : 0.145) * sweep;

    const lift = read * hold(0.88, 1.84, 3.68, 4.72);
    const gather = read * hold(0.61, 1.017, 1.017, 1.49);
    const look = read * hold(0.749, 1.54, 3.14, 3.91);
    const examine = read * hold(1.49, 2.47, 2.86, 3.91);
    const settle = read * hold(4.22, 4.57, 4.57, 4.83);
    const see = read * hold(0.61, 0.83, 3.14, 3.46);
    const flick = toss * hold(0.61, 1.274, DOWN, 2.7);
    const skyward = toss * hold(0.88, 1.45, DOWN + 0.45, 3.17);
    const pulse = toss * give(t);
    const air = toss && t >= UP && t <= DOWN ? (t - UP) / (DOWN - UP) : 0;
    const swing = lift + 0.19 * examine;
    tileAt.set(0.584, 1.084, -4.023);
    tileAt.x +=
      -0.128 * lift -
      0.038 * examine +
      0.02 * gather -
      0.028 * weight +
      0.008 * wind +
      0.006 * breathWeight -
      0.028 * flick;
    tileAt.y +=
      0.253 * lift +
      0.034 * examine -
      0.022 * gather -
      0.009 * settle -
      0.028 * weight +
      0.011 * wind +
      0.01 * breathe +
      pulse;
    tileAt.z += 0.048 * sin(lift * PI) - 0.024 * examine + 0.037 * weight + 0.005 * breathe + 0.024 * flick;
    const turn = read * roll(t) + 0.09 * weight + 0.02 * breathe;
    const tilt = read * angle(t) - 0.021 * weight + 0.016 * breathe;
    const tiltPalm = toss * flipPitch(t) + 0.026 * weight - 0.042 * lift;
    const wristTurn = -9 * swing + 5 * weight + 2 * breathe + 4 * flick;

    // Scapula, rib cage, neck and eyes lead or settle on different beats.
    const shrug = 0.036 * lead - 0.017 * wind + 0.023 * sweep;
    const rightLift = 0.024 * lift + 0.011 * examine - 0.008 * weight - 0.011 * gather + 0.31 * pulse;
    const twist =
      0.133 * look + 0.052 * examine + 0.118 * lead - 0.086 * wind + 0.055 * flick + 0.011 * breathWeight;
    const bank =
      -0.047 * lead +
      0.042 * wind +
      0.057 * lift +
      0.021 * examine +
      0.015 * gather -
      0.017 * weight +
      0.013 * breathe +
      0.16 * pulse;
    const lean = read * shift(t) + visor * saluteLean(t) + toss * flipLean(t);
    const balance =
      0.042 * wind -
      0.044 * weight +
      0.034 * look +
      0.014 * examine -
      0.013 * gather +
      0.009 * breathWeight +
      0.021 * flick;
    const perk = read * curiosity(t) + nod + toss * sky(t);
    const brow = read * hold(1.96, 2.33, 3.03, 3.515) + visor * hold(0.85, 1.121, 1.84, 2.48);
    const wink =
      quiet && rest > 1.9
        ? mix * (smoothstep(quiet, 0.315, 0.35) - smoothstep(quiet, 0.36, 0.416))
        : visor * (blink(2.561) + blink(4.401)) + read * (blink(0.715) + blink(3.468)) + toss * blink(3.45);
    const perkUp =
      visor * hold(2.128, 2.583, 3.315, 4.026) +
      read * hold(2.76, 3.551, 3.964, 4.433) +
      toss * hold(DOWN, 2.565, 3.206, 4.026);
    return {
      breathe,
      brim,
      tip,
      lead,
      wind,
      sweep,
      weight,
      curl,
      palmF,
      palmN,
      wrist,
      lift,
      examine,
      look,
      see,
      flick,
      skyward,
      tileAt,
      turn,
      tilt,
      tiltPalm,
      wristTurn,
      shrug,
      rightLift,
      twist,
      bank,
      lean,
      balance,
      perk,
      brow,
      wink,
      perkUp,
      air,
    };
  };
}
export type Body = ReturnType<ReturnType<typeof gestureTrack>>;
