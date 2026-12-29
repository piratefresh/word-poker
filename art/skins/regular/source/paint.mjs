// Draw the material swatches at authoring time. Nothing here runs in the game.
// UV space is in pixels, measured from the top left of each 2K sheet.
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const work = resolve(
  process.env.WORD_POKER_ART_WORK || fileURLToPath(new URL("../../../../.tmp/regular", import.meta.url)),
);
mkdirSync(work, { recursive: true });

function studio() {
  const { sin, cos, PI, min, max, exp, hypot, floor } = Math;
  const tau = 2 * PI,
    N = 2048;
  let seed = 5171;
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const between = (a, b) => a + (b - a) * rand();
  const clamp = (x) => min(max(x, 0), 1);
  const lerp = (a, b, u) => a + (b - a) * u;
  const fade = (t) => t * t * (3 - 2 * t);
  const smooth = (a, b, x) => fade(clamp((x - a) / (b - a)));
  const bell = (x) => exp(-x * x);
  const field = Float32Array.from({ length: 65536 }, () => rand() * 2 - 1);
  const v = (x, y) => field[(x & 255) | ((y & 255) << 8)];
  function noise(x, y) {
    const a = floor(x),
      b = floor(y),
      s = fade(x - a),
      t = fade(y - b);
    return lerp(lerp(v(a, b), v(a + 1, b), s), lerp(v(a, b + 1), v(a + 1, b + 1), s), t);
  }
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = N;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.lineJoin = ctx.lineCap = "round";
  function area(x, y, w, h, fn) {
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    fn(w, h);
    ctx.restore();
  }
  function rect(fill, x, y, w, h, r = 0) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
  }
  function path(fill, stroke, width, p) {
    const curve = new Path2D(p);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill(curve);
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke(curve);
    }
  }
  function oval(x, y, rx, ry, color, rot = 0) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rot, 0, tau);
    ctx.fillStyle = color;
    ctx.fill();
  }
  function circle(x, y, r, fill, stroke, width = 1) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, tau);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }
  function star(x, y, r, inner, points = 5, a = -PI / 2) {
    let d = "";
    for (let j = 0; j < points * 2; j++) {
      const p = a + (PI * j) / points,
        s = j % 2 ? inner : r;
      d += (j ? " L" : "M") + (x + cos(p) * s) + "," + (y + sin(p) * s);
    }
    return d + "Z";
  }
  function paint(w, h, fn) {
    const pic = ctx.createImageData(w, h);
    for (let y = 0, p = 0; y < h; y++)
      for (let x = 0; x < w; x++, p += 4) {
        const c = fn(x, y);
        pic.data[p] = c[0];
        pic.data[p + 1] = c[1];
        pic.data[p + 2] = c[2];
        pic.data[p + 3] = 255;
      }
    const p = ctx.getTransform();
    ctx.putImageData(pic, p.e, p.f);
  }
  function flecks(w, h, n, swatches, ax = 1, ay = 1) {
    for (let i = 0; i < n; i++) {
      const r = between(0.3, 1.5);
      oval(
        rand() * w,
        rand() * h,
        r * ax,
        r * ay,
        swatches[floor(rand() * swatches.length)],
        between(-0.2, 0.2),
      );
    }
  }
  // Long, broken planes of colour follow the grain through the knots. Each
  // board has its own irregular growth rings, with a few dry-brush strokes.
  function walnut(w, h) {
    const tint = [0.98, 1.04, 0.89, 1.03, 0.92, 1.1, 0.97, 1.06];
    const knots = Array.from({ length: 8 }, (_, i) =>
      Array.from({ length: (i % 3) + 1 }, () => [
        between(200, 1850),
        between(15, 113),
        between(28, 76),
        between(6, 17),
        rand() * tau,
      ]),
    );
    paint(w, h, (x, y) => {
      const k = floor(y / 128),
        t = y - k * 128;
      let q = y + noise(x / 310, y / 68) * 8 + noise(x / 133, y / 53) * 3 + noise(x / 42, y / 36) * 0.7;
      let spot = 0;
      for (const [cx, cy, rx, ry, a] of knots[k]) {
        const dx = (x - cx) / rx,
          dy = (t - cy + sin(x * 0.024 + a) * 3) / ry;
        const d = hypot(dx, dy) + noise(x / 21, y / 6) * 0.09;
        q += dy * exp(-0.18 * d * d) * 12;
        spot +=
          bell(d) * (-37 + 20 * sin(7 * d + a)) + bell((d - 1.2) * 4) * 10 - 14 * bell((d - 1.48) * 9);
      }
      const curl =
        noise(x / 140, q / 33) * 7 + noise(x / 67, q / 18) * 1.4 + noise(x / 12, q / 16) * 0.34;
      const e = q + curl;
      const ring = sin(e * 0.33 + sin(e * 0.16) + x / 82);
      const crack = noise(x / 112, e / 2.9) + noise(x / 47, e / 1.3) * 0.29;
      const broad =
        noise(x / 740, q / 40) * 13 + noise(x / 232, q / 29) * 9 + noise(x / 110, e / 13) * 6;
      const thin = noise(x / 75, e / 3) * 9.9 + noise(x / 12, e / 0.93) * 3.3;
      const tone =
        broad +
        thin +
        spot +
        ring * 2 -
        9 * smooth(0.72, 1, ring) -
        26 * smooth(0.71, 1.1, crack) +
        23 * smooth(-0.79, -1.06, crack) +
        between(-2.4, 2.4);
      const wood = [(182 + tone) * tint[k], (85 + tone * 0.86) * tint[k], (52 + tone * 0.47) * tint[k]];
      if (k >= 4) return wood;
      // The original table's old green paint remains on the near-left rail.
      const X = (x / w - 0.5) * 870,
        Y = (k + 2.5 + t / 128) * 75 - 9;
      const wash =
        Y -
        348 -
        X * 0.59 +
        noise(x / 135, q / 8) * 12 +
        noise(x / 52, q / 4) * 8 +
        noise(x / 14, e / 3) * 5;
      const flake =
        noise(x / 46, e / 7) * 0.53 + noise(x / 22, e / 5) * 0.29 + noise(x / 11, e / 3) * 0.32;
      const coverage = smooth(-13, 5, wash + flake * 25) * (1 - smooth(0.73, 0.948, flake));
      const exposed = 19 * smooth(0.62, 0.74, flake);
      const green = [9 + tone * 0.37, 53 + tone * 0.57, 51 + tone * 0.5];
      return wood.map((v, j) => lerp(v + exposed, green[j], coverage));
    });
    for (let i = 0; i < 740; i++) {
      const x = rand() * w,
        y = rand() * h,
        a = between(-0.04, 0.04),
        l = between(16, 245),
        s = between(1, 3);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a);
      path(
        rand() < 0.48 ? "#ffd28447" : "#300e2359",
        null,
        0,
        "M0 0Q" + l * 0.43 + " " + -s * 2 + " " + l + " 0 L" + l * 0.6 + " " + -s * 0.38 + "Z",
      );
      ctx.restore();
    }
    for (let i = 0; i < 125; i++) {
      const x = rand() * w,
        y = rand() * h,
        d = between(3, 35),
        a = between(-0.78, 0.79);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a);
      path("#3a0d2164", null, 0, "M0 0Q5 -4 " + d + " 0L5 1Z");
      path("#ffcf8560", null, 0, "M1 1Q7 0 " + d + " 0L4 2Z");
      ctx.restore();
    }
    flecks(w, h, 4200, ["#3a0c201a", "#ffd19920", "#46162130"], 3, 0.65);
  }

  function felt(w, h) {
    paint(w, h, (x, y) => {
      const u = x / w - 0.5,
        v = y / h - 0.5,
        dist = hypot(u * 1.45, v * 1.68);
      const raised = bell((u + v * 0.32 - 0.04) * 6) * 0.37 + bell((u + v * 0.87 - 0.42) * 8) * 0.25;
      const rub =
        bell((hypot((x - 333) / 106, (y - 171) / 102) - 1) * 24) *
        smooth(-1, 0.36, noise(x / 56, y / 47));
      const clouds =
        noise(x / 285, y / 240) * 4 + noise(x / 120, y / 84) * 2.6 + noise(x / 40, y / 39) * 1.2;
      const weave = noise((x + y) / 1.8, (x - y) / 2.5) * 3 + between(-3.7, 3.7);
      const pool = 1 - smooth(0.15, 1.15, dist);
      const t = clouds + weave + rub * 8 + raised * 15;
      const a = u * 0.73 + v;
      const scuff =
        noise(x / 86, y / 66) * 0.49 + noise(x / 35, y / 72) * 0.39 + noise(x / 15, y / 51) * 0.22;
      const spill = bell((a - 0.17) * 3.7) * smooth(-0.94, 0.73, scuff) * 6;
      const patina = bell((v - 0.3 + sin(x / 120) * 0.04) * 16) * bell((u - 0.49) * 9) * 11;
      return [
        5 + pool * 7 + t * 0.79 + spill + patina,
        68 + pool * 69 + t + spill + patina,
        50 + pool * 32 + t * 0.84 + spill,
      ];
    });
    for (let i = 0; i < 16000; i++) {
      const x = rand() * w,
        y = rand() * h,
        a = between(-0.7, 0.7);
      oval(x, y, between(0.5, 2.7), 0.44, rand() < 0.6 ? "#ffdfad12" : "#042e2a28", a);
    }
    // A blind-pressed diamond and four leaves. Keep the centre quiet under the labels.
    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    for (const dy of [2, 0]) {
      ctx.save();
      ctx.translate(0, dy);
      const ink = dy ? "#afe19d0f" : "#001b231a";
      circle(0, 0, 161, null, ink, 5);
      circle(0, 0, 151, null, ink, 1.8);
      for (let k = 0; k < 4; k++) {
        ctx.rotate(PI / 2);
        path(ink, null, 0, "M0 -131 Q77 -82 37 -45 Q13 -32 0 -66 Q-17 -31 -39 -47 Q-74 -77 0 -131Z");
        path(ink, null, 0, "M-86 -86 L-59 -77 L-77 -59Z");
      }
      path(ink, null, 0, star(0, 0, 46, 19, 4));
      ctx.restore();
    }
    ctx.restore();
    // Slim stitched border. The outer edge is rolled in geometry.
    for (const [d, width, ink, dash] of [
      [14, 10, "#00141050"],
      [17, 2.6, "#c1f7a34a"],
      [19, 2.5, "#06281fc4"],
      [34, 6, "#00120ecd", [17, 11]],
      [33, 4.4, "#d9ac59b2", [17, 11]],
      [32, 1.6, "#ffe3a898", [13, 15]],
      [45, 1.2, "#d9b36938"],
    ]) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = width;
      ctx.setLineDash(dash || []);
      ctx.beginPath();
      ctx.roundRect(d, d, w - 2 * d, h - 2 * d, 88 - d);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.translate(i % 2 ? w : 0, i > 1 ? h : 0);
      ctx.scale(i % 2 ? -1 : 1, i > 1 ? -1 : 1);
      path(
        null,
        "#e4b76189",
        3,
        "M59 155 Q57 108 76 110 C94 114 77 129 74 115 M59 155 L59 91 Q61 61 91 59 L155 59 Q108 57 110 76 C114 94 129 77 115 74",
      );
      path("#e7bd718f", null, 0, star(86, 86, 19, 7, 4));
      circle(103, 103, 3, "#e7bd71af");
      ctx.restore();
    }
  }

  rect("#583023", 0, 0, N, N);
  area(0, 0, 2048, 1024, walnut);
  area(0, 1024, 2048, 1024, felt);
  const room = canvas.toDataURL("image/png").split(",")[1];
  rect("#361c25", 0, 0, N, N);
  return {
    ctx,
    canvas,
    room,
    area,
    path,
    oval,
    circle,
    rect,
    paint,
    flecks,
    rand,
    between,
    noise,
    clamp,
    smooth,
    bell,
    tau,
  };
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.addScriptTag({ content: "window.studio = (" + studio.toString() + ")()" });
  await page.addScriptTag({ path: fileURLToPath(new URL("tankard.js", import.meta.url)) });
  for (const k of ["room", "props"]) {
    const bytes = await page.evaluate((k) => window.studio[k], k);
    writeFileSync(resolve(work, k + ".png"), Buffer.from(bytes, "base64"));
  }
} finally {
  await browser.close();
}
