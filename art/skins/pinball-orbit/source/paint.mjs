// Print the two playfields onto one sheet. The other holds the baked glass,
// enamel and reflected light sampled by the raised parts of the machine.
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const work = fileURLToPath(new URL("../../../../.tmp/pinball-orbit/", import.meta.url));
mkdirSync(work, { recursive: true });

function paint() {
  let state = 1345;
  const random = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296;
  const { PI, sin, cos, min, max, sqrt, exp, abs, hypot, atan2 } = Math;
  const tau = 2 * PI;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 2048;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  const gradients = (grad, stops) => {
    for (const [t, c] of stops) grad.addColorStop(t, c);
    return grad;
  };
  function oval(x, y, a, b, color, theta = 0) {
    g.beginPath();
    g.ellipse(x, y, a, b, theta, 0, tau);
    g.fillStyle = color;
    g.fill();
  }
  function path(ink, line, width, d) {
    const p = new Path2D(d);
    if (ink) {
      g.fillStyle = ink;
      g.fill(p);
    }
    if (line) {
      g.lineWidth = width;
      g.strokeStyle = line;
      g.stroke(p);
    }
  }
  function star(x, y, r, ink, theta = 0) {
    g.save();
    g.translate(x, y);
    g.scale(r, r);
    g.rotate(theta);
    path(ink, null, 0, "M0 -1.25 Q.12 -.12 1 0 Q.12 .1 0 1.25 Q-.12 .1 -1 0 Q-.12 -.12 0 -1.25Z");
    g.restore();
  }
  function light(x, y, a, b, hex, opacity = 1, theta = 0) {
    g.save();
    g.translate(x, y);
    g.rotate(theta);
    g.scale(a, b);
    g.globalAlpha *= opacity;
    const grad = gradients(g.createRadialGradient(0, 0, 0, 0, 0, 1), [
      [0, hex],
      [0.23, hex + "bb"],
      [0.54, hex + "51"],
      [1, hex + "00"],
    ]);
    oval(0, 0, 1, 1, grad);
    g.restore();
  }
  function orbit(w, h, wide) {
    g.save();
    g.translate(w / 2, h * (wide ? 0.49 : 0.48));
    g.rotate(-0.32);
    const r = wide ? 106 : 98;
    g.scale(r, r);
    const disk = gradients(g.createLinearGradient(-0.2, -0.92, 0.55, 1.12), [
      [0, "#473074"],
      [0.54, "#281c53"],
      [1, "#18123d"],
    ]);
    g.globalAlpha = 0.62;
    oval(0, 0, 1, 1, disk);
    g.save();
    g.clip();
    g.fillStyle = "#85549c2b";
    g.fillRect(-1, -0.86, 2, 0.05);
    g.fillRect(-1, -0.765, 2, 0.1);
    for (let y = -1; y < 1; y += 0.041) {
      for (let x = -1; x < 1; x += 0.041) {
        const q = abs(x * 0.65 + y * 0.7);
        oval(x, y, 0.002 + 0.01 * q, 0.002 + 0.01 * q, "#9a65bc3c");
      }
    }
    g.restore();
    for (const [a, b, weight, color, start, end] of [
      [0.969, 0.969, 0.021, "#94559c55", 2.98, 5.44],
      [1.68, 0.34, 0.042, "#80569899", -1.04, PI + 1.04],
      [1.81, 0.399, 0.013, "#a6608888", -1.01, PI + 1.01],
      [2.12, 0.478, 0.009, "#8060bc88", 1.52, 4.09],
      [2.12, 0.478, 0.009, "#8060bc88", -0.97, 0.91],
    ]) {
      g.beginPath();
      g.ellipse(0, 0, a, b, 0, start, end);
      g.strokeStyle = color;
      g.lineWidth = weight;
      g.stroke();
    }
    star(1.46, -0.51, 0.12, "#db86b599");
    star(-1.12, 0.59, 0.094, "#bb84bf99");
    star(-0.49, -1.03, 0.061, "#bf97e488");
    g.restore();
  }
  function board(wide) {
    const w = wide ? 844 : 390,
      h = wide ? 390 : 844;
    g.save();
    if (wide) {
      g.translate(1984, 12);
      g.rotate(PI / 2);
    } else g.translate(64, 12);
    g.scale(2.4, 2.4);
    g.beginPath();
    g.rect(-4, -4, w + 8, h + 8);
    g.clip();
    g.fillStyle = gradients(g.createLinearGradient(0, 0, w, h), [
      [0, "#100b2a"],
      [0.25, "#221544"],
      [0.53, "#26164f"],
      [0.79, "#1b1150"],
      [1, "#0d0924"],
    ]);
    g.fillRect(-5, -5, w + 10, h + 10);
    light(w * 0.06, h * 0.43, w * 0.48, h * 0.37, "#97245f", 0.44, -0.11);
    light(w * 0.98, h * 0.43, w * 0.45, h * 0.37, "#2634a5", 0.66);
    light(w * 0.51, h * 0.38, w * 0.52, h * 0.46, "#703295", 0.32);
    orbit(w, h, wide);
    for (let i = 0; i < 260; i++) {
      const x = random() * w,
        y = random() * h;
      const k = abs(x / w - 0.5);
      const a = (0.1 + random() * 0.4) * (k < 0.28 ? 0.38 : 0.72);
      g.globalAlpha = a;
      const r = 0.12 + random() ** 3 * 1.05;
      oval(x, y, r, r, i % 2 ? "#ffafa9" : "#aa99fd");
    }
    g.globalAlpha = 1;
    for (const s of [-1, 1]) {
      g.save();
      g.translate(s === 1 ? 0 : w, 0);
      g.scale(s, 1);
      const warm = s === 1;
      const mist = warm ? "#fa1f73" : "#12b4ff";
      const ribbon = warm ? ["#ff397a", "#ff703d", "#ffbd55"] : ["#734bfe", "#557bff", "#42e1ff"];
      const y = wide ? 146 : 347;
      const x = wide ? (warm ? 109 : 100) : 45;
      light(x, y, wide ? 147 : 92, wide ? 156 : 140, mist, 0.28);
      light(3, y + 25, 44, h * 0.43, mist, 0.28);
      // An elongated shooting star on the apron. The three bands repeat
      // in the ivory flippers. Keep the type and community row on dark ink.
      g.save();
      g.translate(x, y);
      g.scale(wide ? 1.36 : 0.83, wide ? 0.92 : 1.05);
      for (let i = 0; i < 3; i++) {
        g.save();
        g.translate(i * 6, i * 4);
        const trail = gradients(g.createLinearGradient(0, -170, 0, -14), [
          [0, ribbon[i] + "00"],
          [0.49, ribbon[i] + "56"],
          [1, ribbon[i] + "dc"],
        ]);
        path(
          trail,
          null,
          0,
          "M-31 -9 L-31 -56 Q-31 -79 -18 -92 L39 -156 L-14 -91 Q-26 -77 -26 -56 L-26 -9Z",
        );
        g.restore();
      }
      for (let j = 0; j < 12; j++) {
        for (let i = 0; i < 9; i++) {
          const l = min(1, j / 8) * (1 - i / 10);
          oval(6 + i * 3.8, -98 + j * 4 - i * 3.2, l * 1.29, l * 1.29, ribbon[1] + "55");
        }
      }
      for (const [a, b, r] of [
        [24, -68, 6],
        [31, -80, 2.4],
        [48, 31, 4],
        [40, 39, 1.75],
        [-13, -122, 2.1],
      ]) {
        star(a, b, r, warm ? "#ffae8b99" : "#75ebff99", 0.15 * s);
      }
      g.restore();
      // Subdued screen-printed scallops and speed lines at the drain.
      for (let i = 0; i < 3; i++) {
        const by = h - 24 - 6 * i;
        const t = wide ? 155 : 94;
        path(
          null,
          ribbon[i] + (i ? "50" : "84"),
          i === 0 ? 2 : 1,
          "M" +
            (t + i * 14) +
            " " +
            by +
            " H51 Q" +
            (22 + i * 5) +
            " " +
            by +
            " " +
            (22 + i * 5) +
            " " +
            (by - 29) +
            " v-34",
        );
      }
      g.restore();
    }
    g.fillStyle = gradients(g.createLinearGradient(0, 0, 0, h), [
      [0, "#05041ab9"],
      [0.22, "#07052576"],
      [0.35, "#11072f00"],
      [0.64, "#18072a00"],
      [0.84, "#090b2a6b"],
      [1, "#09061ca9"],
    ]);
    g.fillRect(0, 0, w, h);
    g.restore();
  }
  const url = () => canvas.toDataURL("image/jpeg", 0.964).split(",")[1];
  g.fillStyle = "#09051c";
  g.fillRect(0, 0, 2048, 2048);
  board(false);
  board(true);
  const image = g.getImageData(0, 0, 2048, 2048);
  for (let j = 0; j < image.data.length; j += 4) {
    const v = (random() + random() - 1) * 5.2;
    for (let c = 0; c < 3; c++) image.data[j + c] += v;
  }
  g.putImageData(image, 0, 0);
  // Flat swatch for the mouldings that share the playfield material.
  g.fillStyle = "#fff";
  g.fillRect(2016, 0, 32, 32);
  const playfield = url();
  canvas.width = canvas.height = 1024;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, 1024, 1024);
  const map = g.getImageData(0, 0, 1024, 1024);
  const blend = (c, d, a) => c.map((v, i) => v + (d[i] - v) * min(1, max(0, a)));
  function sample(stops, t) {
    for (let i = 1; i < stops.length; i++) {
      const [a, c] = stops[i - 1],
        [b, d] = stops[i];
      if (t <= b) return blend(c, d, (t - a) / (b - a));
    }
    return stops.at(-1)[1];
  }
  const sky = [
    [-1, [21, 7, 68]],
    [-0.77, [96, 38, 130]],
    [-0.73, [254, 122, 119]],
    [-0.62, [75, 49, 145]],
    [-0.13, [21, 16, 46]],
    [0.045, [11, 5, 39]],
    [0.055, [255, 227, 176]],
    [0.082, [159, 111, 231]],
    [0.12, [58, 45, 113]],
    [0.44, [133, 154, 229]],
    [0.56, [241, 249, 255]],
    [1, [253, 247, 255]],
  ];
  const planet = [
    [-1, [125, 23, 93]],
    [-0.63, [244, 65, 77]],
    [-0.57, [255, 145, 70]],
    [-0.54, [246, 73, 75]],
    [-0.48, [229, 55, 82]],
    [-0.44, [254, 150, 58]],
    [-0.32, [255, 183, 73]],
    [-0.28, [255, 131, 61]],
    [-0.2, [253, 105, 70]],
    [-0.1, [253, 162, 57]],
    [0.037, [255, 187, 73]],
    [0.048, [255, 226, 124]],
    [0.066, [255, 195, 78]],
    [0.14, [255, 180, 62]],
    [0.18, [249, 110, 65]],
    [0.3, [255, 120, 64]],
    [0.37, [255, 165, 62]],
    [0.69, [255, 197, 83]],
    [0.72, [255, 222, 115]],
    [1, [255, 249, 184]],
  ];
  const gauss = (x, y) => exp(-x * x - y * y);
  function swatch(isBall, u, v) {
    const a = (u - 0.5) * tau,
      b = (0.5 - v) * PI;
    const x = sin(a) * cos(b),
      y = sin(b),
      z = cos(a) * cos(b);
    const dot = -0.51 * x + 0.69 * y + 0.514 * z;
    let c;
    if (isBall) {
      // Reflect the curved cabinet, the opposite rail and the light box.
      const rx = 2 * x * z,
        ry = 2 * y * z,
        rz = 2 * z * z - 1;
      c = sample(sky, ry + 0.16 * rx + 0.2 * rz);
      c = blend(c, [255, 72, 132], 0.94 * gauss((rx + 0.89) * 4.3, (rz + 0.15) * 1.6));
      c = blend(c, [52, 229, 255], 0.98 * gauss((rx - 0.9) * 4, (rz + 0.3) * 1.4));
      c = blend(c, [255, 229, 162], 0.94 * gauss((ry + 0.74 - 0.22 * rx) * 20, (rx - 0.25) * 1.85));
      c = blend(
        c,
        [255, 253, 244],
        1.4 * gauss((x + 0.32 - 0.23 * y) * 4, (y - 0.49 + 0.13 * x) * 7),
      );
      c = blend(c, [251, 251, 255], 2 * gauss((x + 0.53) * 13, (y - 0.325) * 14));
      c = blend(c, [246, 246, 255], 0.8 * max(0, 1 - abs(z)) ** 3);
    } else {
      const lat = -0.264 * x + 0.85 * y + 0.432 * z;
      const stripe =
        lat + 0.012 * sin(11 * x + 7 * lat) + 0.03 * sin(4 * x + 4 * z) + 0.006 * cos(lat * 60 + x);
      c = sample(planet, stripe);
      c = blend([105, 11, 98], c, 0.31 + 0.77 * max(0, (dot + 0.32) / 1.32) ** 0.79);
      c = blend(c, [255, 243, 179], 0.29 * gauss((x + 0.31) * 2.3, (y - 0.58) * 4));
      c = blend(c, [255, 253, 231], 0.68 * gauss((x + 0.34) * 6, (y - 0.55 + 0.26 * x) * 12));
      c = blend(c, [74, 234, 255], 0.92 * max(0, x * 0.84 - y * 0.53) ** 5);
      c = blend(c, [255, 233, 176], 0.49 * (1 - abs(z)) ** 3);
    }
    return c;
  }
  for (const [ball, x0, y0, w, h] of [
    [false, 8, 8, 1008, 492],
    [true, 8, 520, 732, 496],
  ]) {
    for (let y = -5; y < h + 5; y++)
      for (let x = -5; x < w + 5; x++) {
        const color = swatch(ball, (x + 0.5) / w, (y + 0.5) / h);
        map.data.set(color, 4 * ((y + y0) * 1024 + x + x0));
      }
  }
  g.putImageData(map, 0, 0);
  return { playfield, enamel: url() };
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const result = await page.evaluate(paint);
  for (const [key, image] of Object.entries(result)) {
    writeFileSync(work + key + ".jpg", Buffer.from(image, "base64"));
  }
} finally {
  await browser.close();
}
