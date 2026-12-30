// A short physical sound effect. A felt-damped strike excites the table,
// staves and metal bands. The empty barrel rings more than the full one.
// Both the offline viewer and close-up movie use these exact impact samples.
import { cues, hammer, landing } from "./hand.mjs";

export const rate = 48000;
export const offsets = [hammer, landing, landing, landing, 0.7];
export const drinkLead = landing - 0.54;
export const contact = offsets.map((t, i) => t + cues[i + 1].at);

export const soundTimes = [...contact, ...contact.slice(1, 4).map((t) => t - drinkLead)];

export function drink(index) {
  // Small cavities close in the moving liquid. Pitch rises briefly as
  // each one collapses, with a softer wash against the wooden interior.
  const out = new Float32Array(0.28 * rate);
  let bits = 6547 + index,
    lo = 0,
    hi = 0;
  function random() {
    bits = (Math.imul(bits, 1664525) + 1013904223) >>> 0;
    return bits / 4294967296;
  }
  for (let i = 0; i < out.length; i++) {
    lo += 0.11 * (random() * 2 - 1 - lo);
    hi += 0.025 * (lo - hi);
    out[i] = (lo - hi) * 0.124 * Math.sin((Math.PI * i) / out.length) ** 2;
  }
  for (let b = 0; b < 55; b++) {
    const main = b < 4;
    const start = main ? [0.02, 0.065, 0.101, 0.19][b] + 0.012 * random() : 0.005 + random() * 0.216;
    const hz = main ? [315, 165, 286, 225][b] + 18 * index + random() * 50 : 345 + 1980 * random();
    const decay = main ? 0.015 : 0.002 + 0.007 * random();
    const gain = main ? [0.044, 0.109, 0.052, 0.061][b] : 0.032 * random();
    const n = Math.floor(start * rate);
    let phase = 0;
    for (let j = n; j < out.length; j++) {
      const t = (j - n) / rate;
      phase += (2 * Math.PI * hz * (1 + (0.38 + 0.33 * (b % 2)) * (1 - Math.exp(-t / 0.013)))) / rate;
      const envelope = gain * Math.exp(-t / decay) * (1 - Math.exp(-t / 0.0025));
      out[j] += envelope * (Math.sin(phase) + 0.29 * Math.sin(phase * 2.08));
    }
  }
  return out.map((x) => 0.76 * x);
}

export function knock(index) {
  const samples = new Float32Array((index === 0 ? 0.81 : 0.55) * rate);
  const empty = Math.min(1, index / 3);
  let seed = 3670 + index;
  function noise() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  }
  function strike(delay, gain, scale) {
    const start = Math.round(rate * delay);
    const bands = [
      [62, 0.051, 0.48],
      [99, 0.048, 0.61],
      [152, 0.04, 0.54],
      [217, 0.028, 0.42],
      [(264 + 83 * empty) * scale, 0.029 + empty * 0.009, 0.3],
      [393, 0.014, 0.29],
      [(514 + 168 * empty) * scale, 0.012 + empty * 0.006, 0.158],
      [772, 0.012, 0.165],
      [1097 * scale, 0.009, 0.16],
      [1743, 0.013, 0.139],
      [2487 * scale, 0.017, 0.072],
      [3876, 0.013, 0.035],
    ];
    for (const [freq, decay, weight] of bands) {
      const a = (2 * Math.PI * (freq * (1 + 0.026 * noise()))) / rate;
      const pole = Math.exp(-1 / (rate * decay));
      const c = 2 * pole * Math.cos(a);
      let y0 = 0,
        y1 = 0;
      const peak = Math.round(rate * 0.0025);
      for (let i = 0; i < Math.min(samples.length - start, Math.ceil(decay * rate * 8)); i++) {
        const hit = i === 0 ? 1 : i < peak ? noise() * 0.2 * (1 - i / peak) : 0;
        const y = c * y1 - pole * pole * y0 + hit * Math.sin(a);
        y0 = y1;
        y1 = y;
        samples[start + i] += gain * weight * y;
      }
    }
    let dull = 0;
    for (let i = 0; i < 0.04 * rate; i++) {
      dull = 0.67 * dull + 0.33 * noise();
      samples[start + i] += gain * dull * 1.4 * Math.exp(-i / (0.0065 * rate));
    }
  }
  if (index === 0) {
    // Full-weight blow. The leading edge is the hard foot of the jug.
    // The panel underneath flexes and rings out a little later.
    // The small oak cavity carries through phone speakers. The slow
    // resonance of the table arrives underneath it, rather than leading.
    for (const [hz, decay, strength, lag] of [
      [57, 0.103, 0.067, 0.009],
      [84, 0.098, 0.133, 0.003],
      [117, 0.09, 0.137, 0.0047],
      [173, 0.048, 0.22, 0.001],
      [227, 0.057, 0.67, 0],
      [296, 0.045, 0.55, 0.0007],
      [354, 0.041, 0.48, 0.0015],
      [396, 0.043, 0.39, 0.003],
      [456, 0.034, 0.84, 0.0001],
      [567, 0.03, 0.43, 0.0015],
      [708, 0.027, 0.28, 0.0025],
      [893, 0.018, 0.42, 0.0008],
      [1080, 0.019, 0.325, 0.00045],
      [1250, 0.015, 0.255, 0.0003],
      [1776, 0.011, 0.13, 0.0011],
    ]) {
      const start = Math.round(lag * rate);
      for (let i = start; i < samples.length; i++) {
        const t = (i - start) / rate;
        const phase = 2 * Math.PI * hz * (t + 0.00038 * (1 - Math.exp(-t / 0.009)));
        samples[i] += strength * Math.sin(phase) * Math.exp(-t / decay);
      }
    }
    let lo = 0,
      mid = 0,
      hi = 0;
    for (let i = 0; i < samples.length; i++) {
      const t = i / rate;
      hi += 0.48 * (noise() - hi);
      mid += 0.14 * (hi - mid);
      lo += 0.046 * (mid - lo);
      samples[i] +=
        (mid - lo) * 2.55 * Math.exp(-t / 0.019) +
        (hi - mid) * 0.9 * Math.exp(-t / 0.005) +
        lo * 1.36 * Math.exp(-t / 0.061);
      samples[i] = 1.71 * Math.tanh(samples[i] / 1.71);
    }
  } else {
    strike(0, 1, 1);
    strike(0.005, 0.48, 1.08);
    strike(0.014, 0.22, 0.98);
    strike(0.027, 0.094, 1.12);
    strike(index === 4 ? 0.133 : 0.1, 0.115, 1.16);
    strike(index === 4 ? 0.216 : 0.167, 0.025, 1.32);
  }
  // The first, full jug throws a short spray. Filtered noise follows
  // the breaking crest, with individual drops landing a little later.
  if (index === 0) {
    let fast = 0,
      slow = 0;
    for (let i = 0; i < rate * 0.42; i++) {
      const t = i / rate;
      fast += 0.55 * (noise() - fast);
      slow += 0.092 * (fast - slow);
      const head = Math.exp(-(((t - 0.096) / 0.054) ** 2));
      const tail = Math.exp(-(((t - 0.226) / 0.084) ** 2));
      samples[i] += (fast - slow) * (0.039 * head + 0.011 * tail);
    }
    // Short, irregular wet ticks. The earliest droplets strike the lip,
    // the last ones patter onto felt. Keep the slam in front of the spill.
    for (const [delay, strength, width] of [
      [0.103, 0.074, 0.0044],
      [0.132, 0.1, 0.0052],
      [0.173, 0.31, 0.007],
      [0.178, 0.125, 0.005],
      [0.232, 0.085, 0.0042],
      [0.294, 0.042, 0.005],
      [0.342, 0.03, 0.006],
    ]) {
      const base = Math.round(delay * rate);
      let body = 0,
        lip = 0;
      for (let j = 0; j < width * rate * 6; j++) {
        const t = j / rate;
        lip += 0.54 * (noise() - lip);
        body += 0.093 * (lip - body);
        const tick = 0.22 * Math.sin(2 * Math.PI * (826 + 11500 * t) * t);
        samples[base + j] +=
          strength * (lip - body + tick) * Math.exp(-t / width) * Math.min(1, t / 0.0011);
      }
    }
    // Very short room tail, filtered on every reflection.
    for (const ms of [15.23, 23.67, 37.7, 58.2, 87.4]) {
      const span = Math.round(0.001 * ms * rate);
      let reflection = 0;
      const feedback = Math.exp(-ms / 88);
      const echo = new Float32Array(span);
      for (let i = 0; i < samples.length; i++) {
        const j = i % span;
        reflection += 0.14 * (echo[j] - reflection);
        echo[j] = samples[i] + feedback * reflection;
        samples[i] += (0.117 - 0.00097 * ms) * reflection;
      }
    }
  }
  // Low-level room reflections, followed by fixed headroom for browser playback.
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    if (i > 2312) samples[i] += 0.073 * samples[i - 2312] + 0.085 * samples[i - 1329];
    peak = Math.max(peak, Math.abs(samples[i]));
  }
  const amp = [0.822, 0.52, 0.5, 0.5, 0.37][index] / peak;
  return samples.map((v) => v * amp);
}
