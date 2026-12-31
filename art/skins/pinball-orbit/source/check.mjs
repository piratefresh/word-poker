// Project the shipped 3D parts into the same 2x foreground masks as the other skins.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { PNG } from "pngjs";
import { bare, here, launch, model, review, screens } from "./studio.mjs";

const file = readFileSync(model);
const gltf = JSON.parse(file.subarray(20, 20 + file.readUint32LE(12)));
const unique = gltf.meshes
  .flatMap((mesh) => mesh.primitives)
  .reduce((sum, p) => sum + gltf.accessors[p.indices].count / 3, 0);
const report = { bytes: file.length, triangles: unique };
assert(file.length <= 4_000_000 && unique <= 40_000);
assert(gltf.materials.every((m) => m.extensions.KHR_materials_unlit));
assert.equal(gltf.images.length, 2);
assert.equal(gltf.scenes.length, 2);
const hud = JSON.parse(gunzipSync(readFileSync(join(here, "../regular/source/hud-masks.json.gz"))));

function sweep({ wide, width, height, layout }) {
  const { table, camera, pose, hit } = machine.views[Number(wide)];
  const { calls, triangles } = machine.draw();
  const vp = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse);
  const screens = new Map();
  const textures = new Set();
  const parts = [];
  table.traverse((obj) => {
    if (!obj.isMesh) return;
    const name = obj.name.slice(4);
    if (obj.material.map) textures.add(obj.material.map.image);
    // The edge extrusion, lamp diffusers and contact shadows are surface lighting.
    if (/^(Field|Cabinet|Diffuser|.*Shadow|.*Shade|Flash)$/.test(name)) return;
    const c = document.createElement("canvas");
    c.width = 2 * width;
    c.height = 2 * height;
    const ctx = c.getContext("2d");
    screens.set(name, ctx);
    parts.push({ name, ctx, obj, matrix: null });
  });
  const v = camera.position.clone();
  const point = (name) => {
    const obj = parts.find((part) => part.name === name).obj;
    obj.getWorldPosition(v).applyMatrix4(vp);
    return [((1 + v.x) * width) / 2, ((1 - v.y) * height) / 2];
  };
  for (const [name, target] of [
    ["Ball", "allIn"],
    ["Solar", "solar"],
    ["Ice", "ice"],
  ]) {
    const [x, y] = point(name);
    if (hit(x / width, y / height) !== target) throw Error("Missed " + name);
    if (hit(x / width, (y - 17) / height) !== target) throw Error("Small touch target " + name);
    if (hit(x / width, (y - 27) / height) === target) throw Error("Oversized touch target " + name);
  }
  // The timed lights should correspond to a physical hit on each side.
  function checkContact(name) {
    const [x, y] = point("Ball");
    const [cx, cy] = point(name);
    const distance = Math.hypot(x - cx, y - cy);
    const contact = wide ? 31 : 23;
    if (Math.abs(distance - contact) > 5) throw Error("Ball missed " + name + " at " + distance);
  }
  function draw(at) {
    pose({
      hand: 0,
      kick: 0,
      flick: 0,
      bet: 0,
      raise: 0,
      allIn: 0,
      orbit: 0,
      bump: 0,
      solar: 0,
      ice: 0,
      win: 0,
      layout,
      ...at,
    });
    table.updateMatrixWorld();
    if (at.raise === 18 / 60 || at.allIn === 28 / 60) checkContact("Solar");
    if (at.allIn === 79 / 60) checkContact("Ice");
    for (const part of parts) {
      const { obj, ctx, name } = part;
      if (name === "Circuit" && (layout || at.win !== 84 / 60)) continue;
      // The lock targets and flipper inlays move even when their housing stays put.
      const weights = obj.morphTargetInfluences?.join(",");
      if (obj.scale.x < 0.001 || (part.matrix?.equals(obj.matrixWorld) && weights === part.weights))
        continue;
      part.matrix = obj.matrixWorld.clone();
      part.weights = weights;
      const matrix = vp.clone().multiply(part.matrix);
      const geo = obj.geometry,
        points = [];
      // A pinball scoop carries the ball below the hardwood for a few
      // frames. Project it whenever any part of the chrome is above the deck.
      if (name === "Ball") {
        const radius = obj.getWorldScale(v).y * 0.1135;
        if (obj.matrixWorld.elements[13] + radius < 0) continue;
      }
      for (let i = 0; i < geo.attributes.position.count; i++) {
        obj.getVertexPosition(i, v).applyMatrix4(matrix);
        const x = (1 + v.x) * width,
          y = (1 - v.y) * height;
        points.push([x, y]);
      }
      const index = geo.index.array;
      // Keep concavities, particularly at the return guide beside the star.
      // Wind all triangles the same way to form the union even on backfaces.
      ctx.beginPath();
      for (let j = 0; j < index.length; j += 3) {
        // The coloured light pools use the same draw as their solid bumper.
        if (geo.attributes.color.itemSize === 4 && geo.attributes.color.getW(index[j]) < 1)
          continue;
        const a = points[index[j]],
          b = points[index[j + 1]],
          c = points[index[j + 2]];
        ctx.moveTo(...a);
        if ((b[0] - a[0]) * (c[1] - a[1]) > (b[1] - a[1]) * (c[0] - a[0])) {
          ctx.lineTo(...b);
          ctx.lineTo(...c);
        } else {
          ctx.lineTo(...c);
          ctx.lineTo(...b);
        }
        ctx.closePath();
      }
      ctx.fill();
    }
  }
  let samples = 0;
  for (const [track, frames] of [
    ["hand", 72],
    ["flick", 35],
    ["bet", 40],
    ["raise", 52],
    ["allIn", 136],
    ["orbit", 45],
    ["bump", 26],
    ["solar", 22],
    ["ice", 22],
    ["kick", 20],
    ["win", 84],
  ]) {
    if (layout && track !== "hand") continue;
    const levels = ["orbit", "win", "raise", "allIn"].includes(track) ? [0, 0.4, 0.8, 1.2] : [0];
    for (const hand of levels)
      for (let i = 0; i <= frames; i++) {
        draw({ hand, [track]: i / 60 });
        samples++;
      }
  }
  return {
    calls,
    triangles,
    samples,
    atlases: [...textures].map((t) => [t.width, t.height]),
    masks: [...screens].map(([name, ctx]) => [name, ctx.canvas.toDataURL().split(",")[1]]),
  };
}

function gap(data, mask, w, h) {
  let best = 80 ** 2,
    overlap = 0,
    at;
  for (let i = 0; i < w * h; i++) {
    if (data[4 * i + 3] < 96) continue;
    const x = i % w,
      y = Math.floor(i / w);
    if (mask[i]) {
      if (!overlap) at = [x / 2, y / 2];
      overlap++;
      best = 0;
    }
    if (!best || [i - 1, i + 1, i + w, i - w].every((j) => data[4 * j + 3] >= 96)) continue;
    const r = Math.floor(Math.sqrt(best));
    for (let yy = Math.max(0, y - r); yy <= Math.min(y + r, h - 1); yy++) {
      for (let xx = Math.max(0, x - r); xx <= Math.min(x + r, w - 1); xx++) {
        if (!mask[yy * w + xx]) continue;
        const d = (x - xx) ** 2 + (y - yy) ** 2;
        if (d < best) {
          best = d;
          at = [x / 2, y / 2];
        }
      }
    }
  }
  return { gap: +(Math.sqrt(best) / 2).toFixed(2), overlap, at };
}

const browser = await launch();
let pass = true;
try {
  for (const screen of screens) {
    const { w, h, total, ui, glyphs } = hud[screen.name];
    assert.equal(total, 23);
    const page = await bare(browser, screen);
    const row = (report[screen.name] = { captures: total, glyphs: glyphs.length });
    for (const layout of [0, 1]) {
      const { masks, ...stats } = await page.evaluate(sweep, { ...screen, layout });
      assert(stats.calls <= 20 && stats.triangles <= 40000);
      assert(stats.atlases.every(([w, h]) => w <= 2048 && h <= 2048));
      const layers = layout ? [1] : [0, 2];
      for (const layer of layers) {
        const key = ["play", "raise", "sit"][layer];
        const mask = Buffer.from(ui[layer], "base64");
        const details = {};
        for (const [name, data] of masks) {
          const pixels = PNG.sync.read(Buffer.from(data, "base64"));
          const d = gap(pixels.data, mask, w, h);
          if (d.at) details[name] = d;
          if (d.overlap) pass = false;
        }
        const nearest = Object.entries(details).sort((a, b) => a[1].gap - b[1].gap);
        console.log(screen.name, key, nearest.slice(0, 4));
        row[key] = { ...stats, closest: nearest[0], details };
      }
    }
    // Sample the Blinds glyphs under each light change, including the all-in chase.
    row.minBlinds = await page.evaluate(
      ({ glyphs, w, h }) => {
        const gl = machine.gl.getContext();
        const pixels = new Uint8Array(w * h * 4);
        let worst = Infinity;
        const linear = (x) => (x <= 10 ? x / 3294.6 : ((x / 255 + 0.055) / 1.055) ** 2.4);
        const flipped = glyphs.map(([i, c]) => [(h - 1 - Math.floor(i / w)) * w + (i % w), c]);
        for (const [clip, frames] of [
          ["win", 84],
          ["allIn", 136],
          ["raise", 52],
          ["bet", 40],
          ["hand", 72],
        ]) {
          for (let f = 0; f <= frames; f++) {
            machine.draw({ hand: 1.2, [clip]: f / 60 });
            gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
            for (const [i, white] of flipped) {
              const c = [0.2126, 0.7152, 0.0722].reduce(
                (s, t, k) => s + t * linear(pixels[4 * i + k]),
                0,
              );
              worst = Math.min(worst, (white + 0.05) / (c + 0.05));
            }
          }
        }
        return +worst.toFixed(3);
      },
      { w, h, glyphs },
    );
    console.log("Blinds", row.minBlinds);
    if (row.minBlinds < 4.5 || !Number.isFinite(row.minBlinds)) pass = false;
    await page.close();
  }
} finally {
  await browser.close();
}
writeFileSync(join(review, "measurements.json"), JSON.stringify(report, null, 2) + "\n");
assert(pass, "Check gaps or contrast");
