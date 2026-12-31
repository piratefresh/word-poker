// Project actual exported vertices, including changes to the camera or animation,
// against the practice game's transparent foreground at twice its layout resolution.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { gzipSync, gunzipSync } from "node:zlib";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { PNG } from "pngjs";
import {
  bare,
  captures,
  json,
  launch,
  model,
  phases,
  review,
  screens,
  source,
  win,
  work,
} from "./studio.mjs";

const file = readFileSync(model);
const gltf = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)));
const count = gltf.meshes
  .flatMap((m) => m.primitives)
  .reduce((n, p) => n + gltf.accessors[p.indices].count / 3, 0);
const asset = {
  bytes: file.length,
  uniqueTriangles: count,
  sha256: createHash("sha256").update(file).digest("hex"),
  clips: gltf.animations.map((a) => a.name),
};
assert.ok(count <= 40_000 && file.length <= 4_000_000);
assert.equal(gltf.images.length, 2);
assert.equal(gltf.scenes.length, 2);
assert.equal(gltf.cameras.length, 2);
assert.ok(gltf.materials.every((m) => m.extensions.KHR_materials_unlit));

const linear = (v) => (v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const light = (rgba, i) =>
  0.2126 * linear(rgba[i]) + 0.7152 * linear(rgba[i + 1]) + 0.0722 * linear(rgba[i + 2]);

function collect({ width, height, name }) {
  const w = width * 2,
    h = height * 2;
  const ui = [0, 1, 2].map(() => new Uint8Array(w * h));
  const glyphs = new Map();
  let total = 0,
    panel;
  function add(path, mode, bounds) {
    const { data, width, height } = PNG.sync.read(readFileSync(path));
    assert.equal(width, w);
    assert.equal(height, h);
    total++;
    const mask = ui[mode];
    for (let i = 0; i < mask.length; i++) mask[i] = Math.max(mask[i], data[4 * i + 3]);
    if (bounds) {
      const [x, y, dx, dy] = bounds;
      for (let py = Math.floor(y * 2); py < (y + dy) * 2; py++)
        for (let px = Math.floor(x * 2); px < (x + dx) * 2; px++) {
          const p = py * w + px;
          if (data[4 * p + 3] < 250) continue;
          const l = light(data, 4 * p);
          if (l >= 0.68) glyphs.set(p, Math.min(l, glyphs.get(p) ?? 1));
        }
    }
  }
  for (const sub of ["", "hand371", "wild178"]) {
    const base = join(captures, sub, name + "-");
    const boxes = json(base + "ui.json");
    // The panel background extends 6pt to the left of its rail, with a
    // 109pt preset column and a raised amount label above the rail.
    const [left, top, , span] = boxes.raise["wager-slider"];
    const rect = [left - 6, top - 34, left + 109, top + span + 10];
    if (panel) assert.deepEqual(rect, panel);
    panel = rect;
    for (const phase of phases.slice(0, -1))
      add(base + phase + "-mask.png", phase === "raise" ? 1 : 0, boxes[phase]["felt-blinds"]);
  }
  for (const sub of ["results-win", "results-loss"]) {
    add(join(captures, sub, name + "-next.png"), 0);
    add(join(captures, sub, name + "-sit.png"), 2);
  }
  const box = json(join(win, name + "-blinds.json"));
  add(join(win, name + "-win-mask.png"), 0, [box.x, box.y, box.width, box.height]);
  assert.ok(glyphs.size > 200);
  return { ui, glyphs, w, h, total, panel };
}

// Ship the union of foreground alpha masks, plus the luminance of the
// opaque Blinds glyphs. Only a refresh needs the original capture folders.
const fixture = join(source, "hud-masks.json.gz");
if (process.argv.includes("--refresh-masks")) {
  const combined = {};
  for (const screen of screens) {
    const { ui, glyphs, ...info } = collect(screen);
    combined[screen.name] = {
      ...info,
      ui: ui.map((m) => Buffer.from(m.map((a) => (a >= 96 ? 255 : 0))).toString("base64")),
      glyphs: [...glyphs],
    };
  }
  writeFileSync(fixture, gzipSync(JSON.stringify(combined), { level: 9 }));
}
const reference = JSON.parse(gunzipSync(readFileSync(fixture)));
function masks({ name, width, height }) {
  const { ui, glyphs, ...info } = reference[name];
  assert.equal(info.w, 2 * width);
  assert.equal(info.h, 2 * height);
  assert.equal(info.total, 23);
  const layers = ui.map((data) => Buffer.from(data, "base64"));
  assert.ok(layers.length === 3 && layers.every((m) => m.length === info.w * info.h));
  return { ...info, ui: layers, glyphs: new Map(glyphs) };
}

// Exercise the shipping view separately from the optional jug sweep. The
// hearth moves across a hand but the camera, seats and table stay anchored.
function playingRoom(index) {
  const { scene, camera } = table.views[index];
  const part = (name) => scene.getObjectByName((index ? "Wide" : "Tall") + name);
  const jug = part("Jug");
  jug.visible = false;
  try {
    const { calls, triangles } = table.draw(0, 0, 0, 0);
    const room = part("Room");
    const lens = camera.matrixWorld.clone(), deck = room.matrixWorld.clone();
    const flame = part("Fire"), glow = part("Firelight");
    const first = flame.morphTargetInfluences.slice();
    const size = glow.scale.x;
    let moving = false, lit = false;
    for (const [i, street] of [0, 1.2, 3, 4.8, 6.6].entries()) {
      table.draw(i * 0.23, 0, 0, street);
      if (!deck.equals(room.matrixWorld) || !lens.equals(camera.matrixWorld)) {
        throw new Error("The room moved between streets");
      }
      moving ||= first.some((v, j) => Math.abs(v - flame.morphTargetInfluences[j]) > 0.1);
      lit ||= Math.abs(glow.scale.x / size - 1) > 0.04;
    }
    if (!moving || !lit) throw new Error("The hearth or its light is still");
    return { calls, triangles, parts: Object.keys(room.userData.parts) };
  } finally {
    jug.visible = true;
  }
}

function sweep({ index, width, height, mode }) {
  const screen = table.views[index];
  const { scene, camera, mixer, idle, hand, win, layout } = screen;
  const { calls, triangles } = table.draw(0, 0, mode);
  const vp = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse);
  const vec = camera.position.clone();
  const textures = new Set();
  const parts = [];
  let edgePt = Infinity,
    nearestEdgePart;
  const flightFrames = [];
  scene.traverse((ob) => {
    if (!ob.isMesh) return;
    if (ob.material.map) textures.add(ob.material.map.image);
    const key = ob.name.slice(4);
    if (["Contact", "Shadow", "Umbra", "Room", "Fire", "Firelight"].includes(key)) return;
    const geo = ob.geometry;
    const regions = ob.userData.parts || { [key]: [0, geo.index.count / 3] };
    for (const [name, [from, size]] of Object.entries(regions)) {
      const c = document.createElement("canvas");
      c.width = 2 * width;
      c.height = 2 * height;
      const ctx = c.getContext("2d");
      const vertices = new Set(geo.index.array.subarray(from * 3, (from + size) * 3));
      parts.push({ name, ob, vertices, ctx });
    }
  });

  // Each prop's convex outline is intentionally conservative at corners.
  function half(points) {
    const stack = [];
    for (const p of points) {
      while (stack.length > 1) {
        const b = stack.at(-1),
          a = stack.at(-2);
        if ((b[0] - a[0]) * (p[1] - a[1]) > (b[1] - a[1]) * (p[0] - a[0])) break;
        stack.pop();
      }
      stack.push(p);
    }
    return stack;
  }
  function project(time, progress, street) {
    hand.time = street;
    idle.time = time;
    win.time = progress;
    if (layout) layout.time = mode;
    mixer.update(0);
    scene.updateMatrixWorld(true);
    // The exit through the outer edge is intentional. Check its whole
    // path against the UI. Enforce screen margins during the vertical
    // shaft, contact, foam, held poses and toast.
    const body = scene.getObjectByName((index ? "Wide" : "Tall") + "Arrival");
    const flight = Math.hypot(body.position.x, body.position.y) > 0.00001;
    for (const part of parts) {
      const { ob, vertices, ctx } = part;
      if (part.name === "Ring" && ob.position.z < 0) continue;
      if (
        Math.abs(ob.scale.x) < 0.001 ||
        (!ob.morphTargetInfluences && ob.matrixWorld.equals(part.prev || vp))
      )
        continue;
      part.prev = ob.matrixWorld.clone();
      const m = vp.clone().multiply(ob.matrixWorld);
      const pts = [];
      for (const v of vertices) {
        ob.getVertexPosition(v, vec).applyMatrix4(m);
        const clearance = Math.min(width * (1 - Math.abs(vec.x)), height * (1 - Math.abs(vec.y))) / 2;
        if (!flight && clearance < edgePt) {
          edgePt = clearance;
          nearestEdgePart = part.name;
        }
        pts.push([(1 + vec.x) * width, (1 - vec.y) * height]);
      }
      if (part.name === "Tankard" && progress === 0) {
        const right = Math.max(...pts.map((p) => p[0]));
        const left = Math.min(...pts.map((p) => p[0]));
        flightFrames.push({
          frame: Math.round(street * 60),
          inside: index ? right : width * 2 - left,
          far: index ? left : width * 2 - right,
          flight,
        });
      }
      pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      ctx.beginPath();
      for (const p of half(pts).concat(half(pts.reverse()))) ctx.lineTo(...p);
      ctx.fill();
    }
  }
  const idleFrames = Math.round(idle.getClip().duration * 30);
  const winFrames = Math.round(win.getClip().duration * 60);
  const handFrames = Math.round(hand.getClip().duration * 60);
  const begins = mode === 1 ? 72 : 0;
  for (let i = 0; i <= idleFrames; i++) project(i / 30, 0, 1.2);
  for (let i = begins; i <= handFrames; i++) project(i / 60, 0, i / 60);
  const starts = mode === 0 ? 1 : 0;
  if (!mode)
    for (let i = 0; i <= winFrames; i++) project((handFrames + i) / 60, i / 60, handFrames / 60);
  const exits = [];
  for (const p of flightFrames.sort((a, b) => a.frame - b.frame)) {
    if (p.inside > 0) continue;
    const prev = exits.at(-1);
    if (prev && prev[1] + 1 === p.frame) prev[1] = p.frame;
    else exits.push([p.frame, p.frame]);
  }
  return {
    calls,
    triangles,
    offscreenFrames: exits,
    edgePt: +edgePt.toFixed(2),
    nearestEdgePart,
    textures: [...textures].map((t) => [t.width, t.height]),
    poses: idleFrames + 1 + (winFrames + 1) * starts + handFrames - begins + 1,
    masks: parts.map(({ name, ctx }) => [name, ctx.canvas.toDataURL().split(",")[1]]),
  };
}

const gapLimit = 40;
function clearance(pixels, ui, w, h) {
  // Distances between pixel centres at 2x resolution.
  let best = (2 * gapLimit) ** 2,
    overlap = 0,
    at;
  const on = (i) => pixels[4 * i + 3] >= 96;
  for (let i = 0; i < ui.length; i++) {
    if (!on(i)) continue;
    const x = i % w,
      y = Math.floor(i / w);
    if (ui[i] >= 96) {
      if (!overlap) at = [x / 2, y / 2];
      overlap++;
      best = 0;
    }
    if (!best || (on(i - 1) && on(i + 1) && on(i - w) && on(i + w))) continue;
    const r = Math.floor(Math.sqrt(best));
    for (let v = Math.max(0, y - r); v <= Math.min(h - 1, y + r); v++)
      for (let u = Math.max(0, x - r); u <= Math.min(w - 1, x + r); u++) {
        const d = (v - y) ** 2 + (u - x) ** 2;
        if (d < best && ui[v * w + u] >= 96) {
          best = d;
          at = [x / 2, y / 2];
        }
      }
  }
  return { overlap, gapPt: +(Math.sqrt(best) / 2).toFixed(2), at };
}

async function measure(browser, screen) {
  const { ui, glyphs, total, w, h, panel } = masks(screen);
  const page = await bare(browser, screen);
  const room = await page.evaluate(playingRoom, screen.index);
  assert.ok(room.calls <= 4 && room.triangles <= 8000);
  assert.deepEqual(room.parts.sort(), ["Felt", "Rail", "Seats", "Tavern", "Walnut"]);
  const result = { huds: total, opaqueBlindsPixels: glyphs.size, room };
  for (const [mode, full] of ui.entries()) {
    const mask = Buffer.from(full);
    // Inside the wager card keep checking the underlying gameplay HUD.
    // Count covered pixels separately and assert that the card overlaps
    // the full-size jug only in the portrait view.
    const covered = new Uint8Array(w * h);
    if (mode === 1) {
      const [left, top, right, bottom] = panel;
      for (let y = Math.floor(top * 2); y < bottom * 2; y++)
        for (let x = Math.floor(left * 2); x < right * 2; x++) {
          const p = y * w + x;
          mask[p] = ui[0][p];
        }
    }
    const key = ["play", "raise", "watch"][mode];
    const { masks, ...stats } = await page.evaluate(sweep, { ...screen, mode });
    assert.ok(stats.calls <= 20 && stats.triangles <= 40_000);
    const hidden = stats.offscreenFrames;
    const windows =
      mode === 1
        ? [
            [105, 120],
            [213, 228],
            [321, 336],
          ]
        : [
            [0, 0],
            [105, 120],
            [213, 228],
            [321, 336],
          ];
    assert.equal(hidden.length, windows.length, JSON.stringify(hidden));
    assert.ok(
      windows.every(([from, to], i) => hidden[i][0] <= from && hidden[i][1] >= to),
      JSON.stringify(hidden),
    );
    assert.deepEqual(stats.textures, [
      [2048, 2048],
      [2048, 2048],
    ]);
    const details = {};
    const image = new PNG({ width: w, height: h });
    for (const [name, base64] of masks) {
      const { data } = PNG.sync.read(Buffer.from(base64, "base64"));
      const item = clearance(data, mask, w, h);
      if (item.gapPt < gapLimit) details[name] = item;
      for (let i = 0; i < mask.length; i++) {
        if (mode === 1 && full[i] && !mask[i] && data[4 * i + 3] >= 96) covered[i] = 1;
        image.data[4 * i] = mask[i];
        image.data[4 * i + 2] = covered[i] * 255;
        image.data[4 * i + 1] = Math.max(image.data[4 * i + 1], data[4 * i + 3]);
        image.data[4 * i + 3] = 255;
      }
    }
    writeFileSync(join(work, screen.name + "-zones-" + key + ".png"), PNG.sync.write(image));
    await page.evaluate((m) => table.draw(0, 0, m), mode);
    const scene = PNG.sync.read(await page.screenshot()).data;
    const minContrast = Math.min(
      ...[...glyphs].map(([i, fg]) => (fg + 0.05) / (light(scene, 4 * i) + 0.05)),
    );
    const nearest = Math.min(gapLimit, ...Object.values(details).map((d) => d.gapPt));
    result[key] = { ...stats, minBlindsContrast: +minContrast.toFixed(2), minGapPt: nearest, details };
    if (mode === 1) {
      const count = covered.reduce((n, v) => n + v, 0);
      assert.ok(screen.index ? count === 0 : count > 1000, "Unexpected wager overlap");
      result[key].wagerOverlay = { boundsPt: panel, coveredSweepPixels: count };
    }
    console.log(
      screen.name,
      key,
      stats.calls,
      stats.triangles,
      stats.nearestEdgePart,
      stats.edgePt,
      nearest,
      minContrast.toFixed(2),
      Object.fromEntries(Object.entries(details).filter(([, v]) => v.gapPt < 6)),
    );
  }
  await page.close();
  return result;
}

const browser = await launch();
const results = { asset };
try {
  for (const screen of screens) results[screen.name] = await measure(browser, screen);
} finally {
  await browser.close();
}
const draft = process.argv.includes("--draft");
writeFileSync(join(draft ? work : review, "measurements.json"), JSON.stringify(results, null, 2) + "\n");
for (const { name } of screens)
  for (const key of ["play", "raise", "watch"]) {
    assert.ok(results[name][key].minBlindsContrast >= 4.5);
    assert.ok(results[name][key].minGapPt >= 5, name + " " + key);
    assert.ok(
      results[name][key].edgePt >= 5,
      name + " " + key + " narrow screen margin for " + results[name][key].nearestEdgePart,
    );
  }
