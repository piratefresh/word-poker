// Render the cabinet's mechanical contacts at the animation's impact frames.
// The real wager buttons keep their own sound. Nothing loops.
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { root } from "./studio.mjs";

const rate = 48000;
const output = join(root, "apps/mobile/assets/sounds");
let seed = 1345;
const noise = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2147483648 - 1;

function render(name, duration, contacts) {
  const out = new Float32Array(Math.ceil(rate * duration));
  function hit(frame, part, gain, scale = 1) {
    const start = Math.round((frame / 60) * rate);
    const resonances = {
      coil: [
        [158, 0.026, 0.62],
        [371, 0.018, 0.61],
        [1050, 0.008, 0.41],
        [3085, 0.005, 0.19],
      ],
      rail: [
        [281, 0.017, 0.5],
        [823, 0.014, 0.39],
        [1795, 0.009, 0.25],
        [4511, 0.006, 0.1],
      ],
      cap: [
        [186, 0.025, 0.43],
        [580, 0.031, 0.35],
        [1271, 0.092, 0.29],
        [2357, 0.06, 0.18],
        [3524, 0.034, 0.05],
      ],
    }[part];
    let low = 0;
    for (let i = start; i < out.length; i++) {
      const t = (i - start) / rate;
      if (t > 0.43) break;
      const snap = (1 - Math.exp(-t * 4400)) * Math.exp(-t * 186);
      low += 0.42 * (noise() - low);
      let v = 1.35 * low * snap;
      for (const [frequency, decay, amp] of resonances) {
        const phase = frequency * scale * (t + 0.00011 * (1 - Math.exp(-t * 160)));
        v += amp * Math.exp(-t / decay) * Math.sin(2 * Math.PI * phase);
      }
      out[i] += gain * v * (1 - Math.exp(-t * 3100));
    }
  }
  contacts(hit);
  for (let i = out.length - 1; i >= 0; i--) {
    const echo =
      (out[i - 610] || 0) * 0.065 + (out[i - 911] || 0) * 0.045 + (out[i - 1411] || 0) * 0.027;
    out[i] = 0.74 * Math.tanh((out[i] + echo) * 0.92) * Math.min(1, (out.length - i) / 800);
  }
  execFileSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-y",
      "-f",
      "f32le",
      "-ar",
      String(rate),
      "-ac",
      "1",
      "-i",
      "pipe:0",
      "-c:a",
      "libmp3lame",
      "-b:a",
      "128k",
      join(output, "pinball-" + name + ".mp3"),
    ],
    { windowsHide: true, input: Buffer.from(out.buffer) },
  );
}
function flip(hit) {
  hit(0, "coil", 0.77);
  hit(0.75, "rail", 0.39, 0.94);
  hit(8, "coil", 0.27, 0.83);
}
function bump(hit) {
  hit(0, "cap", 0.72);
  hit(3, "rail", 0.19, 0.85);
}
render("flipper", 0.26, flip);
render("bumper", 0.44, bump);
render("shot", 0.98, (hit) => {
  hit(2, "coil", 0.86);
  hit(4.3, "rail", 0.45, 1.19);
  hit(8, "rail", 0.3);
  hit(15, "cap", 1.15);
  hit(17, "coil", 0.56, 0.9);
  hit(31, "rail", 0.42, 0.88);
  hit(43, "rail", 0.21, 0.91);
  hit(50, "rail", 0.1, 0.95);
});
