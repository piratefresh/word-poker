// Check the exported geometry, including the splash morph, against real offline UI captures.
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import { webkit } from "playwright";
import { launch, screens, hands, openModel } from "../../hologram-table/source/pack.mjs";
import { archive, captures, json, model, open, work } from "./pack.mjs";

const bytes = readFileSync(model);
const glb = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)));
assert.equal(archive().glb, bytes.toString("base64"), "Repack the viewer");
assert.ok(bytes.length < 4_000_000);
assert.equal(glb.scenes.length, 2);
assert.equal(glb.cameras.length, 2);
assert.equal(glb.images.length, 2);
assert.ok(glb.materials.every((m) => m.extensions.KHR_materials_unlit));
const stored = glb.meshes.flatMap((m) => m.primitives)
  .reduce((sum, p) => sum + glb.accessors[p.indices].count / 3, 0);
assert.ok(stored <= 40_000);
console.log(bytes.length, "bytes,", stored, "unique triangles");

const linear = (n) => n <= 10 ? n / 3294.6 : ((n / 255 + 0.055) / 1.055) ** 2.4;
const luminance = (p, i) => 0.2126 * linear(p[i]) + 0.7152 * linear(p[i+1]) + 0.0722 * linear(p[i+2]);

function masks({ name, width, height }) {
  const w = width * 2, h = height * 2;
  const ui = Array.from({length: 3}, () => new Uint8Array(w * h));
  const cores = new Map();
  let count = 0;
  function add(path, layout, blinds) {
    const image = PNG.sync.read(readFileSync(path));
    assert.equal(image.width, w);
    assert.equal(image.height, h);
    count++;
    const pixels = image.data, mask = ui[layout];
    for (let i = 0; i < mask.length; i++) mask[i] = Math.max(mask[i], pixels[i * 4 + 3]);
    if (!blinds) return;
    const [x, y, dx, dy] = blinds;
    for (let r = Math.floor(y*2); r < (y+dy)*2; r++) {
      for (let c = Math.floor(x*2); c < (x+dx)*2; c++) {
        const i = r * w + c;
        const fg = luminance(pixels, i*4);
        if (pixels[i*4+3] >= 250 && fg >= 0.68) cores.set(i, Math.min(cores.get(i) ?? 1, fg));
      }
    }
  }
  for (const dir of ["", "hand371", "wild178"]) {
    const key = join(captures, dir, name + "-");
    const boxes = json(key + "ui.json");
    for (const phase of hands.slice(0, -1)) {
      add(key + phase + "-mask.png", phase === "raise" ? 1 : 0, boxes[phase]["felt-blinds"]);
    }
  }
  for (const dir of ["results-win", "results-loss"]) {
    add(join(captures, dir, name + "-next.png"), 0);
    add(join(captures, dir, name + "-sit.png"), 2);
  }
  const win = join(work, "game", name + "-");
  if (existsSync(win + "win-mask.png")) {
    const { x, y, width, height } = json(win + "blinds.json");
    add(win + "win-mask.png", 0, [x, y, width, height]);
  }
  console.log(name, count, "HUD captures,", cores.size, "Blinds pixels");
  assert.ok(cores.size > 200);
  return { ui, cores, w, h };
}

// Playwright executes this function in the GLB viewer. Include all poses in one 2x silhouette.
// The convex hull deliberately counts the empty space between a prop's outermost points.
function sweep({ index, mode, width, height }) {
  const { scene, camera, mixer, hand, layout } = table.views[index];
  const { calls, triangles } = table.draw(117, mode);
  const canvas = document.createElement("canvas");
  canvas.width = width * 2;
  canvas.height = height * 2;
  const ctx = canvas.getContext("2d");
  ctx.scale(2, 2);
  const paint = (points) => {
    ctx.beginPath();
    for (const p of points) ctx.lineTo(...p);
    ctx.fill();
  };
  const meshes = [];
  const maps = new Set();
  scene.traverse((part) => {
    if (!part.isMesh) return;
    if (part.material.map) maps.add(part.material.map.image);
    for (const { hull, extra } of Object.values(part.userData.kitchen || {})) {
      if (!extra || !mode) paint(hull);
    }
    if (!/Tureen$|Garnish$|Shadow$/.test(part.name)) meshes.push(part);
  });
  function half(points) {
    const chain = [];
    for (const c of points) {
      while (chain.length >= 2) {
        const a = chain.at(-2), b = chain.at(-1);
        if ((b[0]-a[0])*(c[1]-a[1]) > (b[1]-a[1])*(c[0]-a[0])) break;
        chain.pop();
      }
      chain.push(c);
    }
    return chain;
  }
  const view = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse);
  const point = camera.position.clone();
  for (let frame = 117; frame <= (mode === 2 ? 117 : 219); frame++) {
    hand.time = (frame - 1) / 60;
    layout.time = mode;
    mixer.update(0);
    scene.updateMatrixWorld(true);
    for (const part of meshes) {
      if (part.scale.x < 0.001) continue;
      const matrix = view.clone().multiply(part.matrixWorld);
      const points = [];
      for (let j = 0; j < part.geometry.attributes.position.count; j++) {
        part.getVertexPosition(j, point).applyMatrix4(matrix);
        points.push([(point.x + 1) * width / 2, (1 - point.y) * height / 2]);
      }
      points.sort((a,b) => a[0] - b[0] || a[1] - b[1]);
      paint(half(points).concat(half(points.reverse())));
    }
  }
  table.draw(117, mode);
  return { calls, triangles, atlases: [...maps].map((img) => [img.width, img.height]),
    png: canvas.toDataURL().split(",")[1] };
}

function clearance(props, mask, w, h) {
  let nearest = 40 ** 2, overlap = 0, at;
  const has = (i) => props[4*i+3] >= 96;
  for (let i = 0; i < mask.length; i++) {
    if (!has(i)) continue;
    const x = i % w, y = Math.floor(i/w);
    if (mask[i] >= 96) {
      if (!overlap) at = [x/2,y/2];
      overlap++;
      nearest = 0;
    }
    if (!nearest || (has(i-1) && has(i+1) && has(i-w) && has(i+w))) continue;
    const r = Math.floor(Math.sqrt(nearest));
    for (let row = Math.max(0, y-r); row <= Math.min(h-1, y+r); row++)
      for (let col = Math.max(0, x-r); col <= Math.min(w-1, x+r); col++) {
        const dist = (row-y)**2 + (col-x)**2;
        if (dist < nearest && mask[row*w+col] >= 96) {
          nearest = dist;
          at = [x/2, y/2];
        }
      }
  }
  return { overlap, gap: +(Math.sqrt(nearest)/2).toFixed(2), at };
}

async function measure(browser, screen) {
  const page = await openModel(browser, screen, bytes.toString("base64"));
  const { ui, cores, w, h } = masks(screen);
  for (const [mode, mask] of ui.entries()) {
    const { png, calls, triangles, atlases } = await page.evaluate(sweep, { ...screen, mode });
    assert.ok(calls <= 20 && triangles <= 40_000);
    assert.deepEqual(atlases, [[2048,2048], [2048,2048]]);
    const bytes = Buffer.from(png, "base64");
    const gap = clearance(PNG.sync.read(bytes).data, mask, w, h);
    const background = PNG.sync.read(await page.screenshot()).data;
    const contrast = Math.min(...[...cores].map(([i, fg]) => (fg + 0.05) / (luminance(background, 4*i) + 0.05)));
    console.log(screen.name, ["play", "raise", "sit"][mode], triangles, "triangles,", calls,
      "calls, contrast", contrast.toFixed(2), gap);
    writeFileSync(join(work, screen.name + "-hull-" + mode + ".png"), bytes);
    assert.equal(gap.overlap, 0);
    assert.ok(contrast >= 4.5);
  }
  await page.close();
}

async function viewer(browser, noGL = false) {
  const page = await open(browser, screens[0], "proof", { reducedMotion: "reduce" });
  const click = (id) => page.evaluate((id) => document.getElementById(id).click(), id);
  const count = () => page.evaluate(() => window.proof.table?.gl.info.render.frame);
  const frame = () => page.inputValue("#moment");
  const phase = () => page.inputValue("#view");
  assert.equal(await page.isChecked("#reduce"), true);
  assert.equal(await page.isVisible("#poster"), noGL);
  assert.equal(await page.isDisabled("#moment"), true);
  await page.locator("#wager").click();
  assert.equal(await phase(), "raise");
  await page.locator("#wager").click();
  await page.locator("#submit").click();
  assert.equal(await phase(), "final");
  await page.locator("#submit").click();
  assert.equal(await frame(), "102");
  const atRest = await count();
  await page.waitForTimeout(300);
  assert.equal(await count(), atRest, "A reduced-motion scene must stay still");
  await click("game");
  assert.equal(await page.isVisible("#hud"), false);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForFunction(() => document.querySelector("#stage").clientWidth === 844);
  assert.equal(await frame(), "102");
  await click("game");
  await page.waitForFunction(() => document.querySelector("#hud").dataset.key === "landscape-win");
  if (noGL) {
    assert.equal(await page.isDisabled("#reduce"), true);
    await page.locator("#poster").evaluate((el) => el.decode());
    assert.equal(await page.locator("#poster").evaluate((el) => el.naturalWidth), 1688);
  } else {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.waitForFunction(() => !document.querySelector("#moment").disabled);
    await click("win");
    await page.waitForFunction(() => Number(document.querySelector("#moment").value) > 8);
    await click("hand");
    const paused = await frame();
    assert.ok(Number(paused) > 0 && Number(paused) < 102);
    await page.waitForTimeout(150);
    assert.equal(await frame(), paused);
    await click("portrait");
    assert.equal(await frame(), paused);
    await page.locator("#moment").evaluate((input) => {
      input.value = "43";
      input.dispatchEvent(new Event("input"));
    });
    assert.equal(await frame(), "43");
    await click("hand");
    await page.waitForFunction(() => Number(document.querySelector("#moment").value) > 49);
    await click("win");
    assert.ok(Number(await frame()) < 40, "Replay must rewind");
    await click("reduce");
    assert.equal(await frame(), "102");
    const end = await count();
    await page.waitForTimeout(200);
    assert.equal(await count(), end, "A cancelled loop kept drawing");
    await click("reduce");
    await click("hand");
    assert.equal(await phase(), "preflop");
    await page.waitForFunction(() => document.getElementById("view").value === "payout", null, { timeout: 15000 });
    assert.equal(await frame(), "102");
    const text = await page.textContent("#note");
    assert.match(text, /[\d.]+ fps/);
    console.log(browser.browserType().name(), "desktop only", text);
    await click("submit");
    assert.equal(await phase(), "preflop");
  }
  assert.deepEqual(page.issues, []);
  console.log(browser.browserType().name(), noGL ? "still fallback" : "replay and reduced motion", "passed");
  await page.close();
}

const browser = await launch();
try {
  if (existsSync(join(captures, "portrait-ui.json"))) {
    for (const screen of screens) await measure(browser, screen);
  } else console.warn("HUD geometry checks skipped. Supply the offline masks via WORD_POKER_CAPTURES.");
  const fallback = await launch(["--disable-webgl"]);
  const safari = await webkit.launch();
  try {
    await Promise.all([viewer(browser), viewer(safari), viewer(fallback, true)]);
  } finally {
    await fallback.close();
    await safari.close();
  }
} finally {
  await browser.close();
}
