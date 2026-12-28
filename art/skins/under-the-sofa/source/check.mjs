// Read back the GLB through the offline viewer’s renderer. Run from the checkout after capture.mjs and pack.mjs.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { PNG } from "pngjs";
import { hands, here, launch, openModel, openPreview, scratch, screens } from "./pack.mjs";

const rgba = (path) => PNG.sync.read(readFileSync(path));
const round = (n, places = 2) => Number(n.toFixed(places));
const regions = [
  [30, 91, 360, 193],
  [197, 20, 649, 113],
];
const linear = Array.from({ length: 256 }, (_, n) =>
  n < 10.32 ? n / 3294.6 : ((n / 255 + 0.055) / 1.055) ** 2.4,
);
const lum = (a, i) => linear[a[i]] * 0.2126 + linear[a[i + 1]] * 0.7152 + linear[a[i + 2]] * 0.0722;
const reference = ["", "hand371", "wild178"].filter((dir) =>
  existsSync(join(scratch, dir, "portrait-ui.json")),
);
assert.ok(reference.length, "Record the hand masks with capture.mjs");
function captureMasks({ name, width, height }) {
  const w = 2 * width,
    h = 2 * height;
  const play = new Uint8Array(w * h);
  const raise = new Uint8Array(w * h);
  const blinds = [];
  const cores = new Map();
  const shields = [];
  for (const dir of reference) {
    const base = join(scratch, dir, name);
    const data = JSON.parse(readFileSync(base + "-ui.json"));
    for (const phase of hands.slice(0, -1)) {
      const screen = data[phase];
      const [x, y, dx, dy] = screen["felt-blinds"];
      blinds.push([Math.floor(x * 2), Math.floor(y * 2), Math.ceil((x + dx) * 2), Math.ceil((y + dy) * 2)]);
      const pixels = rgba(base + "-" + phase + "-mask.png");
      assert.equal(pixels.width, w);
      assert.equal(pixels.height, h);
      const [left, top, right, bottom] = blinds.at(-1);
      for (let y = top; y < bottom; y++)
        for (let x = left; x < right; x++) {
          const i = y * w + x;
          const fg = lum(pixels.data, i * 4);
          if (pixels.data[4 * i + 3] >= 250 && fg >= 0.68) cores.set(i, Math.min(cores.get(i) ?? 1, fg));
        }
      const mask = phase === "raise" ? raise : play;
      for (let j = 0; j < w * h; j++) mask[j] = Math.max(mask[j], pixels.data[4 * j + 3]);
      // The visible label area of each game action also counts if the control is translucent.
      for (const [id, box] of Object.entries(screen)) {
        if (
          /^(power-held|seat-bet|action-|community-slot|pot-plate|pot-chips|felt-blinds|word-builder-tile|seat-avatar|seat-label|seat-status|hud-leave|hud-help|word-check|word-builder-shuffle|hud-mode-tag)/.test(
            id,
          )
        ) {
          shields.push({ box, id, phase });
        }
      }
    }
  }
  return { play, raise, blinds, shields, w, h, cores };
}

function checkGap(props, mask, { w, h, shields }, includeRaise) {
  // Scan the outer mesh edges against actual screen alpha. The faint antialias fringe and shadows are excluded.
  let overlaps = 0,
    maxOpacity = 0,
    minX = w,
    maxX = 0,
    minY = h,
    maxY = 0;
  let nearest = 26 ** 2 * 4;
  let pos = null;
  const tags = new Set();
  for (let j = 0; j < w * h; j++) {
    if (!props[j * 4]) continue;
    const x = j % w,
      y = (j / w) | 0;
    if (mask[j] >= 96) {
      overlaps++;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      tags.add(x < w / 2 ? "west" : "east");
      for (const {
        id,
        box: [a, b, c, d],
        phase,
      } of shields) {
        if (
          includeRaise === (phase === "raise") &&
          a * 2 <= x &&
          b * 2 <= y &&
          x < (a + c) * 2 &&
          y < (b + d) * 2
        )
          tags.add(id);
      }
      nearest = 0;
    }
    maxOpacity = Math.max(maxOpacity, mask[j]);
    if (
      nearest === 0 ||
      (props[(j - 1) * 4] && props[(j + 1) * 4] && props[(j - w) * 4] && props[(j + w) * 4])
    )
      continue;
    const radius = Math.floor(Math.sqrt(nearest));
    for (let yy = Math.max(0, y - radius); yy <= Math.min(h - 1, y + radius); yy++) {
      for (let xx = Math.max(0, x - radius); xx <= Math.min(w - 1, x + radius); xx++) {
        const d = (xx - x) ** 2 + (yy - y) ** 2;
        if (d < nearest && mask[yy * w + xx] >= 96) {
          nearest = d;
          pos = [x / 2, y / 2, xx / 2, yy / 2];
        }
      }
    }
  }
  return {
    overlappingPixels: overlaps,
    maxAlpha: maxOpacity,
    centreDistancePt: round(Math.sqrt(nearest) / 2),
    closest: overlaps ? [minX / 2, minY / 2, maxX / 2, maxY / 2] : pos,
    affected: [...tags],
  };
}

// Sample the rendered glyph interiors against a second capture with the same ink removed.
// This includes the button bevels and the card and stitching under the labels.
async function checkReview(page, name, outcome, meta) {
  const scroll = page.locator("#resultScroll");
  await scroll.evaluate((s) => (s.scrollTop = s.scrollHeight));
  const offset = await scroll.evaluate((s) => s.scrollTop);
  assert.ok(meta.cards[0].y - offset >= meta.header, "Keep the local player above the review");
  const ratios = {};
  const output = join(here, "review", "results-" + name);
  const capture = async (file) => {
    const info = await page.evaluate(() => {
      const nodes = [...document.querySelectorAll("#afterHand button,#afterHand input,#note")];
      const boxes = nodes
        .filter((n) => n.getClientRects().length)
        .map((n) => n.getBoundingClientRect().toJSON());
      return {
        boxes,
        w: innerWidth,
        h: innerHeight,
        overflow: document.getElementById("afterHand").scrollWidth,
      };
    });
    assert.ok(info.overflow <= info.w);
    for (const [index, a] of info.boxes.entries()) {
      assert.ok(a.width >= 44 && a.height >= 44, "44 pt minimum hit area");
      assert.ok(
        a.left >= 0 && a.top >= meta.header && a.right <= info.w && a.bottom <= info.h,
        "All actions fit",
      );
      for (const b of info.boxes.slice(index + 1))
        assert.ok(
          a.right <= b.left || b.right <= a.left || a.top >= b.bottom || a.bottom <= b.top,
          "Overlapping controls",
        );
    }
    await page
      .locator("#afterHand")
      .evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
    return page.screenshot(file ? { path: output + file + ".png" } : {});
  };
  await capture(outcome === "win" ? "-actions" : "-actions-loss");
  if (outcome === "win") {
    await page.locator('.rating-chip input[value="4"]').check();
    await page.mouse.move(1, 1);
    async function inkRatios(selectors, suffix) {
      const on = PNG.sync.read(await capture(suffix));
      const labels = await page.evaluate(
        (selectors) =>
          Object.entries(selectors).map(([key, selector]) => {
            const el = document.querySelector(selector);
            return {
              key,
              box: el.getBoundingClientRect().toJSON(),
              ink: getComputedStyle(el).color.match(/\d+/g).map(Number),
            };
          }),
        selectors,
      );
      const noInk = await page.addStyleTag({
        content:
          Object.values(selectors).join(",") +
          "{-webkit-text-fill-color:transparent!important;text-shadow:none!important}",
      });
      const off = PNG.sync.read(await page.screenshot());
      await noInk.evaluate((s) => s.remove());
      for (const { key, box, ink } of labels) {
        let core = 0,
          ratio = Infinity;
        for (let y = Math.floor(2 * box.top); y < Math.ceil(2 * box.bottom); y++) {
          for (let x = Math.floor(2 * box.left); x < Math.ceil(2 * box.right); x++) {
            const k = 4 * (y * on.width + x);
            if (!ink.every((value, i) => Math.abs(on.data[k + i] - value) <= 1)) continue;
            const a = lum(on.data, k) + 0.05,
              b = lum(off.data, k) + 0.05;
            if (Math.abs(a - b) < 0.015) continue;
            core++;
            ratio = Math.min(ratio, Math.max(a, b) / Math.min(a, b));
          }
        }
        assert.ok(core > 30, "Not enough solid pixels for " + key);
        ratios[key] = round(ratio);
      }
    }
    await inkRatios(
      {
        scoresLink: "#reviewJump span",
        summary: "#handSummary",
        deal: "#resultDeal span:last-child",
        sit: "#sitOut span",
        menu: "#resultMenu",
        review: "#ratePrompt",
        unlitButton: ".rating-chip:last-child span",
        goldButton: ".rating-chip:nth-child(4) span",
        caption: "#ratingCaption",
        more: "#more span",
        confirm: "#sendRating",
      },
      "-review",
    );
    await page.click("#more");
    await page.getByRole("button", { name: "Visuals", exact: true }).click();
    await page.mouse.move(1, 1);
    await page.fill("#note", "I loved how the bunnies duck.");
    await page.locator("#note").blur();
    await inkRatios(
      { note: "#note", counter: "#count", tag: "#tags button", selectedTag: "#tags button:nth-child(4)" },
      "-details",
    );
    await page.click("#sendRating");
    await page.click("#sitOut");
    await page.mouse.move(1, 1);
    await inkRatios(
      { thanks: "#thanks h2", localOnly: "#thanks p", watch: "#resultDeal span", dealIn: "#sitOut span" },
      "-confirmation",
    );
  }
  return { offset, ratios };
}

// The results use different cameras and scroll as one card. Project the evaluated
// Blender meshes rather than inferring prop bounds from their colour in the baked image.
async function inspectResults(page, { name, width, height }) {
  const checks = {};
  for (const outcome of ["win", "loss"]) {
    const phase = outcome === "win" ? "results" : "loss";
    const key = name + "-" + phase;
    const path = join(scratch, "results-" + outcome, name + "-");
    const meta = JSON.parse(readFileSync(path + "geometry.json"));
    const { width: w, height: h, data: fg } = rgba(path + "foreground.png");
    assert.deepEqual([w, h], [2 * width, 2 * (meta.header + meta.scroll)]);
    await page.selectOption("#street", phase, { force: true });
    await page.waitForSelector('#score[data-ready="' + key + '"]');
    const maskUrl = await page.evaluate(
      ({ w, h, triangles }) => {
        const mask = document.createElement("canvas");
        mask.width = w;
        mask.height = h;
        const ctx = mask.getContext("2d");
        ctx.fillStyle = "#f00";
        for (const [a, b, c] of triangles) {
          ctx.beginPath();
          ctx.moveTo(...a);
          ctx.lineTo(...b);
          ctx.lineTo(...c);
          ctx.fill();
        }
        return mask.toDataURL().split(",")[1];
      },
      { w, h, triangles: JSON.parse(readFileSync(path + "props.json")) },
    );
    const props = PNG.sync.read(Buffer.from(maskUrl, "base64")).data;
    const alpha = Uint8Array.from({ length: w * h }, (_, i) => fg[4 * i + 3]);
    // Below the card the original controls have been replaced with live DOM hit areas.
    const edge = Math.round(meta.board.y + meta.board.height);
    alpha.fill(0, 2 * edge * w);
    for (let i = 2 * edge * w * 4 + 3; i < props.length; i += 4) assert.equal(props[i], 0);
    const moving = alpha.slice();
    // Cover even the invisible start of each card's 14 pt rise.
    for (const { x, y, width: dx, height: dy } of meta.cards) {
      for (let row = Math.floor(2 * y); row < Math.ceil(2 * (y + dy)); row++) {
        for (let col = Math.floor(2 * x); col < Math.ceil(2 * (x + dx)); col++) {
          const i = w * row + col;
          if (alpha[i] >= 96) for (let step = 1; step <= 28; step++) moving[i + step * w] = 255;
        }
      }
    }
    const gap = checkGap(props, alpha, { w, h, shields: [] }, false);
    const rise = checkGap(props, moving, { w, h, shields: [] }, false);
    // Test the entire winner outline at its maximum 6% expansion, including
    // the half-point stroke. Even its last transparent frame gets clearance.
    const pulseMask = alpha.slice();
    for (const { plate } of meta.cards) {
      if (!plate) continue;
      const { x, y, width, height } = plate;
      const x0 = Math.floor(2 * (x - 0.03 * width - 0.5));
      const x1 = Math.ceil(2 * (x + 1.03 * width + 0.5));
      for (
        let row = Math.floor(2 * (y - 0.03 * height - 0.5));
        row < Math.ceil(2 * (y + 1.03 * height + 0.5));
        row++
      )
        pulseMask.fill(255, row * w + x0, row * w + x1);
    }
    const pulse = checkGap(props, pulseMask, { w, h, shields: [] }, false);
    const art = await page.evaluate(async (key) => {
      const { deck } = window.proof.data.results[key];
      const img = new Image();
      img.src = deck;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.width;
      c.height = img.height;
      c.getContext("2d").drawImage(img, 0, 0);
      return { png: c.toDataURL().split(",")[1], bytes: atob(deck.split(",")[1]).length };
    }, key);
    const bg = PNG.sync.read(Buffer.from(art.png, "base64"));
    assert.deepEqual([bg.width, bg.height], [w, h]);
    const settled = PNG.sync.read(
      Buffer.from(
        await page.evaluate(() => document.getElementById("resultSheet").toDataURL().split(",")[1]),
        "base64",
      ),
    );
    function contrast({ x, y, width: dx, height: dy }, core) {
      let n = 0,
        min = Infinity;
      for (let row = Math.floor(2 * y); row < Math.ceil(2 * (y + dy)); row++) {
        for (let col = Math.floor(2 * x); col < Math.ceil(2 * (x + dx)); col++) {
          const k = 4 * (row * w + col);
          if (fg[k + 3] !== core || fg[k + 1] < 180) continue;
          min = Math.min(min, (lum(settled.data, k) + 0.05) / (lum(bg.data, k) + 0.05));
          n++;
        }
      }
      assert.ok(n > 60, "Missing text core");
      return round(min);
    }
    const ratios = {
      header: contrast({ x: width / 2 - 76, y: 10, width: 152, height: 26 }, 255),
      headline: contrast({ ...meta.heading, height: 22 }, 255),
    };
    const info = await page.evaluate(() => {
      const scroll = document.getElementById("resultScroll");
      return {
        contents: scroll.scrollHeight,
        viewport: scroll.clientHeight,
        initialOffset: scroll.scrollTop,
      };
    });
    assert.deepEqual(info, {
      contents: name === "landscape" ? 581 : 994,
      viewport: height - meta.header,
      initialOffset: name === "landscape" ? 14 : 0,
    });
    assert.ok(
      meta.cards.every(
        (c) => c.y - info.initialOffset >= meta.header && c.y + c.height - info.initialOffset <= height,
      ),
    );
    const still = join(here, "review", "results-" + name + (outcome === "loss" ? "-loss" : "") + ".png");
    await page.screenshot({ path: still });
    const review = await checkReview(page, name, outcome, meta);
    Object.assign(ratios, review.ratios);
    await page.locator("#resultScroll").evaluate((el) => (el.scrollTop = 0));
    // Prove that "Show original" is the unmodified app view in the same viewport.
    await page.evaluate(() => document.getElementById("win").click());
    const before = rgba(path + "app.png");
    const original = PNG.sync.read(await page.screenshot());
    let delta = 0;
    for (let k = 0; k < before.data.length; k++)
      delta = Math.max(delta, Math.abs(before.data[k] - original.data[k]));
    checks[outcome] = {
      ...info,
      reviewOffset: review.offset,
      bakedWebpBytes: art.bytes,
      gap,
      rise,
      pulse,
      ratios,
      originalMaxDelta: delta,
    };
    console.log("results", key, JSON.stringify(checks[outcome]));
  }
  return checks;
}

function referenceSpread(path, [x, y, right, bottom]) {
  if (!existsSync(path)) return null;
  const { data, width } = rgba(path);
  let sum = 0,
    square = 0,
    count = 0;
  for (let j = y; j < bottom; j++)
    for (let i = x; i < right; i++) {
      const n = lum(data, 8 * (width * j + i));
      sum += n;
      square += n * n;
      count++;
    }
  return Math.sqrt(square / count - (sum / count) ** 2);
}

function assetStats() {
  const buf = readFileSync(join(here, "under-the-sofa.glb"));
  assert.equal(buf.toString("ascii", 0, 4), "glTF");
  assert.equal(buf.readUInt32LE(4), 2);
  assert.equal(buf.readUInt32LE(8), buf.length);
  const end = 20 + buf.readUInt32LE(12);
  const doc = JSON.parse(buf.toString("utf8", 20, end));
  assert.ok(doc.materials.every((m) => m.extensions.KHR_materials_unlit));
  assert.ok(doc.images.every((i) => !i.uri));
  const atlases = doc.images.map((img) => {
    const { byteOffset, byteLength } = doc.bufferViews[img.bufferView];
    const start = end + 8 + byteOffset;
    const size = execFileSync(
      "ffprobe",
      [
        "-v",
        "error",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=width,height",
        "-of",
        "csv=p=0:s=x",
        "-i",
        "pipe:0",
      ],
      {
        windowsHide: true,
        input: buf.subarray(start, start + byteLength),
        encoding: "utf8",
      },
    ).trim();
    return { name: img.name, byteLength, size };
  });
  let uniqueTriangles = 0;
  for (const m of doc.meshes)
    for (const p of m.primitives) uniqueTriangles += doc.accessors[p.indices].count / 3;
  const clips = doc.animations.map((a) => a.name);
  assert.equal(doc.cameras.length, 2);
  assert.equal(doc.scenes.length, 2);
  assert.equal(clips.length, 4);
  assert.ok(buf.length <= 4_000_000 && uniqueTriangles <= 40_000);
  assert.ok(atlases.length <= 2 && atlases.every((a) => Math.max(...a.size.split('x').map(Number)) <= 2048));
  return {
    bytes: buf.length,
    uniqueTriangles,
    atlases,
    clips,
    sha256: createHash("sha256").update(buf).digest("hex"),
  };
}

// The full hand and the compact Raise layout are separate compositions. Both are sampled
// through the entire vacuum approach, steering correction and ear folds.
async function measure(browser, screen, compact) {
  const { name, index } = screen;
  const page = await openModel(
    browser,
    screen,
    readFileSync(join(here, "under-the-sofa.glb"), "base64"),
  );
  const { play, raise, cores, blinds, w, ...rest } = captureMasks(screen);
  const bounds = blinds[0].map((_, i) => (i < 2 ? Math.min : Math.max)(...blinds.map((a) => a[i])));
  const band = regions[index];
  const plates = rest.shields.filter(({ id }) => id.startsWith("seat-label-")).map(({ box }) => box);
  const result = await page.evaluate(
    ({ index, compact, band, bounds, linear, plates }) => {
      const gl = table.gl.getContext();
      const { scene, camera } = table.views[index];
      const w = gl.drawingBufferWidth,
        h = gl.drawingBufferHeight;
      const pixels = new Uint8Array(w * h * 4);
      const [left, top, right, bottom] = bounds;
      const bw = right - left,
        bh = bottom - top;
      const light = new Float32Array(bw * bh);
      const lum = (i) =>
        linear[pixels[i]] * 0.2126 + linear[pixels[i + 1]] * 0.7152 + linear[pixels[i + 2]] * 0.0722;
      table.gl.setClearColor(0xff00ff);
      const sd = [],
        labels = [],
        poses = {};
      let calls = 0,
        triangles = 0,
        uncovered = 0,
        fixed;
      const nameBand = index ? [197, 63, 649, 113] : [30, 158, 360, 193];
      function spread([x, y, X, Y]) {
        let s = 0,
          sq = 0,
          count = 0;
        for (let j = y; j < Y; j++)
          for (let i = x; i < X; i++) {
            const l = lum(4 * ((h - 1 - j * 2) * w + i * 2));
            s += l;
            sq += l * l;
            count++;
          }
        return Math.sqrt(sq / count - (s / count) ** 2);
      }
      // Also measure change directly behind the four nameplates, including
      // the hero on the right in landscape and the widest captured strings.
      const labelPixels = new Set();
      for (const [x, y, dx, dy] of plates) {
        for (let j = Math.floor(y * 2); j < Math.ceil(2 * (y + dy)); j++)
          for (let i = Math.floor(x * 2); i < Math.ceil(2 * (x + dx)); i++)
            labelPixels.add(4 * ((h - 1 - j) * w + i));
      }
      const first = pixels.slice();
      let maxChange = 0, peakLight = 0;
      const sample = [1, 39, 78, 117, 143, 158, 186, 219];
      for (let frame = 1; frame <= 219; frame++) {
        const info = table.draw(frame, compact);
        calls = Math.max(calls, info.calls);
        triangles = Math.max(triangles, info.triangles);
        const cam = JSON.stringify([camera.matrixWorld, camera.projectionMatrix]);
        if (fixed && fixed !== cam) throw Error("Wandering camera");
        fixed = cam;
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        for (let j = top; j < bottom; j++)
          for (let i = left; i < right; i++) {
            const id = (j - top) * bw + i - left;
            light[id] = Math.max(light[id], lum(4 * ((h - 1 - j) * w + i)));
          }
        if (frame === 1) first.set(pixels);
        for (const i of labelPixels) {
          peakLight = Math.max(peakLight, lum(i));
          for (let ch = 0; ch < 3; ch++)
            maxChange = Math.max(maxChange, Math.abs(first[i + ch] - pixels[i + ch]));
        }
        sd.push(spread(band));
        labels.push(spread(nameBand));
        if (sample.includes(frame)) {
          for (const p of new Uint32Array(pixels.buffer)) if ((p & 0xffffff) === 0xff00ff) uncovered++;
          poses[frame] = [sd.at(-1), labels.at(-1)];
        }
      }
      const nodeLabels = [];
      table.gl.setClearColor(0);
      scene.traverse((o) => {
        if (!o.isMesh) return;
        const mat = (o.material = o.material.clone());
        const label = o.name.replace(/^(Tall|Wide)/, "");
        mat.map = null;
        // Include whisker tips, rotating brushes and even the transparent ends of the shadows.
        mat.vertexColors = false;
        mat.transparent = false;
        mat.opacity = 1;
        mat.depthWrite = true;
        mat.side = 2;
        const ignored = label === "Room";
        const robot = /^(Vacuum|Brush[01]|Headlamp)$/.test(label);
        mat.color.setHex(ignored ? 0 : 0xff0000 + ((nodeLabels.push(label) * 10) << 8) + (robot ? 255 : 0));
        mat.needsUpdate = true;
      });
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const ctx = c.getContext("2d");
      function extra(layout) {
        table.draw(1, layout);
        ctx.drawImage(table.gl.domElement, 0, 0);
        return c.toDataURL().split(",")[1];
      }
      const followUp = compact ? {} : { next: extra(0), sit: extra(2) };
      const mask = ctx.createImageData(w, h);
      const trip = ctx.createImageData(w, h);
      let edge = Infinity, parkedEdge = Infinity, firstVisible = 0, fullyIn = 0, parked = 0;
      for (let frame = 1; frame <= 219; frame++) {
        table.draw(frame, compact);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        let botPixels = 0, botEdge = Infinity;
        for (let y = 0; y < h; y++)
          for (let x = 0; x < w; x++) {
            const p = ((h - y - 1) * w + x) * 4;
            if (pixels[p] < 128) continue;
            const k = (y * w + x) * 4;
            mask.data[k] = 255;
            const distance = Math.min(x, y, w - 1 - x, h - 1 - y);
            if (pixels[p + 2] >= 128) {
              // This blue ID includes both brushes and the full headlamp pool.
              botPixels++;
              botEdge = Math.min(botEdge, distance);
              trip.data[k] = trip.data[k + 3] = 255;
              trip.data[k + 2] = frame;
            } else edge = Math.min(edge, distance);
            mask.data[k + 1] = Math.round(255 * pixels[p + 1] / pixels[p]);
            mask.data[k + 2] = frame;
            mask.data[k + 3] = 255;
          }
        if (botPixels) {
          if (!firstVisible) firstVisible = frame;
          if (!botEdge) fullyIn = 0;
          else if (!fullyIn) fullyIn = frame;
        }
        if (frame === 219) {
          parked = botPixels;
          parkedEdge = botEdge;
        }
      }
      ctx.putImageData(trip, 0, 0);
      const path = c.toDataURL().split(",")[1];
      ctx.putImageData(mask, 0, 0);
      return {
        path,
        propEdgePt: edge / 2,
        vacuum: { firstVisible, fullyIn, parkedPixels: parked, parkedEdgePt: parkedEdge / 2 },
        encoded: c.toDataURL().split(",")[1],
        nodeLabels,
        followUp,
        light: [...light],
        poses,
        sd,
        labels,
        nameBand,
        plates: { samples: labelPixels.size, maxRGBChange: maxChange, maxLuminance: Number(peakLight.toFixed(5)) },
        calls,
        triangles,
        uncovered,
      };
    },
    { index, compact, band, bounds, linear, plates },
  );
  await page.close();
  const { encoded, path, nodeLabels, followUp, light, sd, labels, poses, nameBand, ...stats } = result;
  if (!compact) {
    stats.nextHand = {};
    for (const [state, src] of Object.entries(followUp)) {
      const silhouette = PNG.sync.read(Buffer.from(src, "base64")).data;
      const foreground = new Uint8Array(w * rest.h);
      for (const outcome of ["win", "loss"]) {
        const { data: pixels } = rgba(join(scratch, "results-" + outcome, name + "-" + state + ".png"));
        for (let j = 0; j < foreground.length; j++)
          foreground[j] = Math.max(foreground[j], pixels[4 * j + 3]);
      }
      const gap = checkGap(silhouette, foreground, { w, h: rest.h, shields: [] }, false);
      console.log(name, state, JSON.stringify(gap));
      assert.equal(gap.overlappingPixels, 0);
      stats.nextHand[state] = gap;
    }
  }
  const bytes = Buffer.from(encoded, "base64");
  writeFileSync(join(scratch, name + (compact ? "-compact" : "") + "-matte.png"), bytes);
  const matte = PNG.sync.read(bytes).data;
  const mask = compact ? raise : play;
  const trip = Buffer.from(path, "base64");
  writeFileSync(join(scratch, name + (compact ? "-compact" : "") + "-trip.png"), trip);
  stats.vacuum.gap = checkGap(PNG.sync.read(trip).data, mask, { w, ...rest }, compact);
  console.log(name, compact ? "raise" : "regular", "vacuum", stats.vacuum, "edge", stats.propEdgePt);
  const gap = checkGap(matte, mask, { w, ...rest }, compact);
  if (gap.overlappingPixels) {
    const collisions = {};
    for (let i = 0; i < mask.length; i++)
      if (mask[i] >= 96 && matte[4 * i]) {
        const part = nodeLabels[Math.round((25.5 * matte[4 * i + 1]) / matte[4 * i]) - 1];
        const x = (i % w) / 2,
          y = Math.floor(i / w) / 2;
        const f = matte[4 * i + 2];
        const b = (collisions[part] ??= [x, y, x, y, f, f]);
        b[0] = Math.min(b[0], x);
        b[1] = Math.min(b[1], y);
        b[2] = Math.max(b[2], x);
        b[3] = Math.max(b[3], y);
        b[4] = Math.min(b[4], f);
        b[5] = Math.max(b[5], f);
      }
    console.log("Intersections", collisions);
  }
  let ratio = Infinity;
  const [x, y, r] = bounds;
  for (const [i, fg] of cores) {
    const bg = light[(Math.floor(i / w) - y) * (r - x) + (i % w) - x];
    ratio = Math.min(ratio, (fg + 0.05) / (bg + 0.05));
  }
  const boxRatio = (lum([251, 239, 214], 0) + 0.05) / (Math.max(...light) + 0.05);
  const gallery = join(here, "../../table-scene-revisions/renders/sofa-" + name + "-win.png");
  const revision = referenceSpread(gallery, band);
  const revisionNames = referenceSpread(gallery, nameBand);
  const seats = {
    band,
    nameBand,
    samples: sd.length,
    preflopSD: round(poses[1][0], 5),
    riverSD: round(poses[117][0], 5),
    winSD: round(poses[219][0], 5),
    peakSD: round(Math.max(...sd), 5),
    nameBandSD: round(poses[219][1], 5),
    nameBandPreflopSD: round(poses[1][1], 5),
    peakNameBandSD: round(Math.max(...labels), 5),
    galleryWinSD: revision && round(revision, 5),
    galleryNameBandSD: revisionNames && round(revisionNames, 5),
  };
  console.log(name, compact ? "raise" : "regular", gap, ratio.toFixed(2), seats);
  assert.ok(cores.size > 150 && ratio > 0);
  return {
    ...stats,
    gap,
    blinds: { corePixels: cores.size, minGlyphRatio: round(ratio), conservativeBoxRatio: round(boxRatio) },
    seats,
  };
}

const tableOnly = process.argv.includes("--table");
const report = {
  asset: assetStats(),
  capturesPerOrientation: reference.length * 6,
  silhouetteFramesPerOrientation: 438,
  postDealCapturesPerOrientation: 4,
  viewportDPR: 2,
  physicalPhone: "Not checked",
  liveIntegration: "Not checked",
};
mkdirSync(join(here, "review"), { recursive: true });
const browser = await launch();
try {
  for (const screen of screens) {
    report[screen.name] = {};
    if (!tableOnly) {
      const page = await openPreview(browser, screen);
      const embedded = await page.evaluate(() => window.proof.data.glb);
      assert.equal(
        createHash("sha256").update(Buffer.from(embedded, "base64")).digest("hex"),
        report.asset.sha256,
      );
      const results = await inspectResults(page, screen);
      assert.deepEqual(page.issues, []);
      await page.close();
      report[screen.name] = { results };
      for (const { gap, rise, pulse, ratios, originalMaxDelta } of Object.values(results)) {
        assert.equal(gap.overlappingPixels, 0);
        assert.equal(rise.overlappingPixels, 0);
        assert.equal(pulse.overlappingPixels, 0);
        assert.ok(Math.min(...Object.values(ratios)) >= 4.5);
        assert.ok(originalMaxDelta <= 1);
      }
    }
    for (const compact of [false, true]) {
      report[screen.name][compact ? "raise" : "regular"] = await measure(browser, screen, compact);
    }
  }
} finally {
  await browser.close();
}
writeFileSync(join(scratch, "check.json"), JSON.stringify(report, null, 2));
for (const { name } of screens)
  for (const state of ["regular", "raise"]) {
    const { gap, blinds, calls, triangles, uncovered, plates, propEdgePt, vacuum } = report[name][state];
    assert.equal(gap.overlappingPixels, 0);
    assert.ok(blinds.minGlyphRatio >= 4.5 && blinds.conservativeBoxRatio >= 4.5);
    assert.ok(calls <= 20 && triangles <= 40000);
    assert.equal(uncovered, 0);
    assert.ok(plates.samples > 0 && plates.maxRGBChange <= 1, "Backdrop moved behind a nameplate");
    assert.ok(plates.maxLuminance < 0.05, "Hot spot behind a nameplate");
    assert.ok(propEdgePt > 0, "Clipped a prop at the screen edge");
    assert.ok(vacuum.firstVisible > 117 && vacuum.fullyIn >= vacuum.firstVisible);
    assert.ok(vacuum.parkedPixels > 0 && vacuum.parkedEdgePt > 0);
    assert.equal(vacuum.gap.overlappingPixels, 0);
  }
if (!tableOnly) writeFileSync(join(here, "review/measurements.json"), JSON.stringify(report, null, 2) + "\n");
