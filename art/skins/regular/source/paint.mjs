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

  // Old baize. Moss-coloured wear spreads in from the sides, the stitching has
  // gaps and a few threads have come loose. The middle stays dark for the labels.
  function felt(w, h) {
    const wear = (x, y) => {
      const u = x / w - 0.5,
        v = y / h - 0.5;
      const broad = noise(x / 190 + 9, y / 165 + 31) * 0.62 + noise(x / 82 + 50, y / 74) * 0.36;
      const nap = noise(x / 31, y / 28 + 70) * 0.1 + noise(x / 5, y / 5 + 12) * 0.1;
      const quiet = 1 - 0.95 * bell(hypot(u * 2.7, v * 3.1)) - 0.45 * bell(v * 6.5);
      return smooth(-0.04, 0.94, broad + nap + 0.08) * clamp(quiet + 0.12);
    };
    paint(w, h, (x, y) => {
      const u = x / w - 0.5,
        v = y / h - 0.5;
      const clouds =
        noise(x / 285, y / 240) * 7 + noise(x / 120, y / 84) * 5 + noise(x / 40, y / 39) * 2.4;
      const weave = noise((x + y) / 1.8, (x - y) / 2.5) * 3.4 + between(-4.6, 4.6);
      const qx = Math.abs(x - w / 2) - w / 2 + 84,
        qy = Math.abs(y - h / 2) - h / 2 + 84;
      const rim = 84 - hypot(max(qx, 0), max(qy, 0)) - min(max(qx, qy), 0);
      // The cloth stops short of the mesh in ragged bites. Shadow shows through.
      const bite =
        6 + noise(x / 58 + 20, y / 58) * 4.5 + noise(x / 15, y / 15 + 90) * 4 + noise(x / 4, y / 4) * 3.5;
      const cloth = smooth(-1, 1.4, rim - max(bite, 0));
      // Fibres rub pale where the cloth folds over the edge.
      const rubbed =
        (1 - smooth(6, 34, rim + noise(x / 17, y / 17) * 13)) * smooth(-0.5, 0.7, noise(x / 46, y / 46));
      const pool = 1 - smooth(0.1, 1.1, hypot(u * 1.45, v * 1.68));
      const t = clouds + weave;
      const m = wear(x, y);
      const baize = [
        lerp(26 + pool * 5 + t * 0.7, 124 + t * 1.5, m * 0.8) + rubbed * 62,
        lerp(66 + pool * 11 + t, 147 + t * 1.5, m * 0.8) + rubbed * 60,
        lerp(48 + pool * 5 + t * 0.8, 84 + t, m * 0.8) + rubbed * 45,
      ];
      return baize.map((c, j) => lerp([27, 13, 20][j], c, cloth));
    });
    for (let i = 0; i < 16000; i++) {
      const x = rand() * w,
        y = rand() * h,
        a = between(-0.7, 0.7);
      oval(x, y, between(0.5, 2.7), 0.44, rand() < 0.6 ? "#e8efb01c" : "#04231d38", a);
    }
    // One faded row of hand stitching. Threads are missing along worn stretches.
    ctx.save();
    ctx.lineCap = "butt";
    const d = 37,
      line = new Path2D();
    line.roundRect(d, d, w - 2 * d, h - 2 * d, 88 - d);
    ctx.strokeStyle = "#04201a30";
    ctx.lineWidth = 7;
    ctx.stroke(line);
    ctx.restore();
    const stitch = (x, y, a) => {
      const keep = noise(x / 88 + 4, y / 88 + 60) + noise(x / 13, y / 13) * 0.35;
      if (keep < -0.3) return;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a + noise(x / 7, y / 7) * 0.09);
      ctx.globalAlpha = 0.4 + 0.42 * smooth(-0.3, 0.6, keep);
      rect("#03150fb0", -10, 0, 20, 4, 2);
      rect("#b5a566", -9, -2, 18, 3.8, 2);
      ctx.restore();
    };
    for (let x = 100; x < w - 92; x += 30) for (const y of [d, h - d]) stitch(x, y, 0);
    for (let y = 100; y < h - 92; y += 30) for (const x of [d, w - d]) stitch(x, y, PI / 2);
    for (let i = 0; i < 4; i++)
      for (const a of [0.25, 0.79, 1.32]) {
        const r = 88 - d,
          sx = i % 2 ? 1 : -1,
          sy = i > 1 ? 1 : -1;
        const cx = sx < 0 ? 88 : w - 88,
          cy = sy < 0 ? 88 : h - 88;
        stitch(cx + sx * r * cos(a), cy + sy * r * sin(a), sx * sy * (a + PI / 2));
      }
    // Loose threads, away from the tiles, pot and labels in both orientations.
    for (const p of [
      "M1190 905 C1238 934 1290 890 1338 842",
      "M1402 236 C1424 212 1410 176 1416 132",
      "M330 852 C352 812 398 884 436 846 C452 828 440 808 424 818",
      "M1786 712 C1800 742 1846 738 1858 776",
    ]) {
      ctx.save();
      ctx.translate(2, 4);
      path(null, "#03150f7a", 4.5, p);
      ctx.restore();
      path(null, "#a8ab6c9c", 2.6, p);
      path(null, "#dcd79a50", 1, p);
    }
  }

  // The planks use rows 4–7. Reuse the four unused rows for the masonry,
  // carved furniture and the view through the window. Paint after the baize
  // so its seeded wear pattern and stitches stay identical.
  function masonry(w, h, brick) {
    paint(w, h, (x, y) => {
      const grit = noise(x / 3, y / 3) * 0.5 + noise(x / 11, y / 12);
      const wash = noise(x / 84, y / 81) + noise(x / 29, y / 31) * 0.5;
      const chisel = grit * 2 + wash * 4;
      const v = y + chisel, row = floor(v / 64);
      const u = x + 67 * row + 3 * noise(y / 29, x / 77) + chisel;
      const dx = 65 - Math.abs(u - 136 * Math.round(u / 136));
      const dy = v - row * 64 - 32;
      const bevel = min(dx, 30 - Math.abs(dy));
      const flat = 12 * grit + 14 * wash + between(-5, 5);
      const facet = noise(floor((u + 68) / 136) * 2, row) * 23;
      const edge = (dy < 0 ? 42 : -23) * bell((bevel - 3) / 2) - 16 * bell(bevel / 3);
      const t = flat + (brick ? facet + edge : noise(x / 10, y / 76) * 9);
      const k = brick ? 0.38 + 0.62 * smooth(-3, 1.5, bevel) : 1;
      return [(165 + t) * k, (131 + 0.9 * t) * k, (115 + 0.9 * t) * k];
    });
    flecks(w, h, 530, ["#160b1f33", "#ffe6ab40", "#39213836"], 1.6);
  }

  function evening(w, h) {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "#1b2252");
    sky.addColorStop(0.42, "#4b6ba6");
    sky.addColorStop(0.69, "#86b5ce");
    sky.addColorStop(1, "#e59976");
    rect(sky, 0, 0, w, h);
    for (let i = 0; i < 66; i++) {
      circle(rand() * w, rand() * 250, between(0.65, 2.1), "#e5fcffb8");
    }
    const halo = ctx.createRadialGradient(210, 104, 16, 210, 104, 102);
    halo.addColorStop(0, "#a5f7ff8e");
    halo.addColorStop(1, "#95d6ff00");
    rect(halo, 0, 0, w, h);
    path("#fff4c5", null, 0, "M226 63A42 42 0 1 0 249 123Q190 138 226 63");
    for (let i = 0; i < 17; i++) {
      const x = rand() * w, y = between(136, 295);
      oval(x, y, between(18, 90), between(2, 7), "#d3ecfa2c", -0.09);
    }
    path("#526795", null, 0, "M0 329L92 241 141 276 211 214 320 300V512H0Z");
    path("#354169", null, 0, "M0 317L49 285 103 327 189 255 229 299 320 262V512H0Z");
    for (let i = 0; i < 9; i++) {
      const x = i * 42, y = 334 + 30 * sin(i * 3.4 + 1);
      rect("#202447", x - 21, y, 43, h);
      path("#272c50", null, 0, `M${x - 30} ${y}l30 -43 31 43Z`);
      if (i % 2) rect("#282542", x + 8, y - 42, 7, 42);
      for (let j = 0; j < 4; j++) {
        if (rand() < 0.62) rect("#ffc87e", x - 12 + (j % 2) * 15, y + 7 + 23 * floor(j / 2), 8, 12, 2);
      }
    }
    path("#15182b", null, 0, "M0 423L51 399 117 447 232 361 320 402V512H0Z");
  }

  function crest(w, h) {
    ctx.drawImage(canvas, 253, 646, 633, 115, 0, 0, w, h);
    rect("#380f1b75", 0, 0, w, h);
    rect("#4a1c17bf", 12, 15, w - 24, h - 31, 42);
    // Paired acanthus leaves, chased into the wood around a brass lozenge.
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.scale(side, 1);
      for (const [offset, light] of [[7, "#210f1a"], [0, "#d48441"], [-3, "#ffd381"]]) {
        ctx.save();
        ctx.translate(0, offset);
        path(null, light, offset < 0 ? 2 : 7, "M45 12Q88 -39 151 -8Q189 11 200 -11Q211 -37 180 -34Q162 -30 178 -18");
        path(light, null, 0, "M59 6Q90 -12 140 11Q109 42 59 6 M85 -28Q99 -52 152 -42Q148 -23 85 -28");
        path(null, light, 4, "M35 38H179Q215 38 219 6 M32 -55H184");
        ctx.restore();
      }
      ctx.restore();
    }
    path("#2d1317", "#d48847", 7, "M256 27L304 95 256 164 208 95Z");
    path("#f7bd67", null, 0, "M256 51L284 95 256 142 228 95Z");
    path("#9f4118", null, 0, "M228 95H284L256 142Z");
  }

  function joinery() {
    area(0, 0, 640, 512, (w, h) => masonry(w, h, true));
    area(640, 0, 320, 512, evening);
    area(960, 0, 512, 192, crest);
    area(960, 192, 512, 320, (w, h) => {
      masonry(w, h, true);
      const glow = ctx.createRadialGradient(w / 2, h, 8, w / 2, h, 328);
      for (const [t, color] of [[0, "#ff8a25"], [0.36, "#c84910ed"], [0.75, "#520f0ceb"], [1, "#0e0712fa"]]) {
        glow.addColorStop(t, color);
      }
      rect(glow, 0, 0, w, h);
      for (let i = 0; i < 110; i++) {
        const x = between(30, w - 30), y = h - rand() ** 3 * 85;
        oval(x, y, between(2, 16), between(2, 6), rand() < 0.4 ? "#ffac34" : "#60201a");
      }
    });
    area(1472, 0, 576, 136, (w, h) => {
      ctx.drawImage(canvas, 814, 778, 910, 106, 0, 0, w, h);
      rect("#390e11a1", 0, 0, w, h);
      for (const y of [27, h - 29]) {
        rect("#240811", 0, y, w, 12);
        rect("#cf8548", 0, y + 3, w, 4);
      }
      for (const x of [54, w - 54]) {
        circle(x + 2, 72, 21, "#210d11");
        circle(x, 68, 17, "#bc622a");
        circle(x - 2, 64, 11, "#f2a652");
        oval(x - 6, 60, 7, 3, "#ffe8a9", -0.62);
      }
      path("#582315", "#d39355", 5, "M204 68L288 43 372 68 288 94Z");
      path("#ffcd76", null, 0, "M262 68L288 53 314 68 288 83Z");
    });
    rect("#fff", 1472, 136, 576, 120);
    area(1472, 256, 576, 256, (w, h) => masonry(w, h, false));
  }

  rect("#583023", 0, 0, N, N);
  area(0, 0, 2048, 1024, walnut);
  area(0, 1024, 2048, 1024, felt);
  const propsSeed = seed;
  joinery();
  seed = propsSeed;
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
