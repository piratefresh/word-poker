// Read back the GLB through the actual offline viewer. Run from the checkout after capture.mjs and pack.mjs.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { PNG } from "pngjs";
import { hands, here, launch, openPreview, scratch, screens } from "./pack.mjs";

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
const winSteps = 85; // 34 frames at 24 fps, uniformly sampled at 60 Hz.
const tideStarts = 24;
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

// Per-pixel matte from the same meshes, animations, camera and depth buffer as the final shot.
async function silhouette(page, screen) {
  const { index } = screen;
  const result = await page.evaluate(
    ({ index, steps, starts }) => {
      const { render, table } = window.proof;
      const view = table.views[index];
      render(index, 0, 0);
      const gl = table.gl.getContext();
      const w = gl.drawingBufferWidth,
        h = gl.drawingBufferHeight;
      const pixels = new Uint8Array(w * h * 4);
      // The X shares the deck draw. Read its vermilion ink before replacing materials.
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      const [left, top, right, bottom] = index ? [590, 118, 629, 146] : [317, 216, 346, 239];
      const cross = [];
      for (let y = 2 * top; y < 2 * bottom; y++) {
        for (let x = 2 * left; x < 2 * right; x++) {
          const i = ((h - 1 - y) * w + x) * 4;
          if (pixels[i] >= 155 && pixels[i + 1] <= 78 && pixels[i + 2] <= 78) cross.push(y * w + x);
        }
      }
      table.gl.setClearColor(0);
      view.scene.traverse((obj) => {
        if (!obj.isMesh) return;
        const mat = (obj.material = obj.material.clone());
        mat.map = null;
        mat.vertexColors = false;
        if (/Glow|LanternLight|Contact/.test(obj.name)) {
          mat.colorWrite = mat.depthWrite = false;
        }
        // Red channel marks every solid prop. Green and blue distinguish the visitors.
        mat.color.setHex(
          /Deck|Rail|Sea/.test(obj.name)
            ? 0
            : /Port/.test(obj.name)
              ? 0xffff00
              : /Starboard/.test(obj.name)
                ? 0xff00ff
                : 0xff0000,
        );
        mat.needsUpdate = true;
      });
      const out = document.createElement("canvas");
      out.width = w;
      out.height = h;
      const ctx = out.getContext("2d");
      const occ = ctx.createImageData(w, h);
      function encode() {
        ctx.putImageData(occ, 0, 0);
        return out.toDataURL().split(",")[1];
      }
      let idle;
      // A win can start at any point in the swell. Only the waterline changes which part
      // of an arm is exposed. The chest and deck have the same depth for every start.
      for (let i = 0; i < (steps + 1) * starts; i++) {
        const frame = i % (steps + 1);
        const start = Math.floor(i / (steps + 1));
        const clock = (start * view.tide.getClip().duration) / starts + frame / 60;
        render(index, clock, frame / steps);
        const rows = start ? (index ? 190 : 414) : h;
        gl.readPixels(0, h - rows, w, rows, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        for (let y = 0; y < rows; y++) {
          const offset = 4 * w * (rows - 1 - y);
          for (let x = 0; x < w; x++) {
            const k = offset + 4 * x;
            if (pixels[k] < 128) continue;
            const target = (y * w + x) * 4;
            occ.data[target] = 255;
            occ.data[target + 1] = pixels[k + 1];
            occ.data[target + 2] = pixels[k + 2];
            occ.data[target + 3] = 255;
          }
        }
        if (i === 0) idle = encode();
      }
      return { idle, win: encode(), w, h, cross };
    },
    { index, steps: winSteps, starts: tideStarts },
  );
  assert.equal(result.w, 2 * screen.width);
  assert.equal(result.h, 2 * screen.height);
  for (const key of ["idle", "win"]) {
    const buf = Buffer.from(result[key], "base64");
    writeFileSync(join(scratch, screen.name + "-props-" + key + ".png"), buf);
    result[key] = PNG.sync.read(buf).data;
  }
  return result;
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
      tags.add(props[j * 4 + 1] ? "port" : props[j * 4 + 2] ? "starboard" : "kit");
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
    if (nearest === 0 || (props[(j - 1) * 4] && props[(j + 1) * 4] && props[(j - w) * 4] && props[(j + w) * 4]))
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

async function inspectProps(page, screen, masks) {
  const props = await silhouette(page, screen);
  assert.ok(props.cross.length > 300, "The X must stay visible on the map");
  const cross = new Uint8Array(masks.w * masks.h * 4);
  for (const i of props.cross) cross[i * 4] = 255;
  const ui = masks.play.map((alpha, i) => Math.max(alpha, masks.raise[i]));
  return {
    redX: checkGap(cross, ui, masks, false),
    play: checkGap(props.win, masks.play, masks, false),
    wager: checkGap(props.idle, masks.raise, masks, true),
    wagerWithWin: checkGap(props.win, masks.raise, masks, true),
  };
}

// Sample the rendered glyph interiors against a second capture with the same ink removed.
// This includes the button bevels and the mottled, uneven parchment under the labels.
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
    await page.locator('.coin input[value="4"]').check();
    await page.mouse.move(1, 1);
    const on = PNG.sync.read(await capture("-review"));
    const selectors = {
      summary: "#handSummary",
      deal: "#resultDeal span:last-child",
      sit: "#sitOut span",
      review: "#ratePrompt",
      blueCoin: ".coin:last-child span",
      goldCoin: ".coin:nth-child(4) span",
      caption: "#ratingCaption",
      send: "#sendRating",
    };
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
    await page.click("#more");
    await page.getByRole("button", { name: "Scoring", exact: true }).click();
    await page.mouse.move(1, 1);
    await capture("-details");
    await page.click("#more");
    await page.mouse.move(1, 1);
  }
  return { offset, ratios };
}

// The results use different cameras and scroll as a single printed map. Project the evaluated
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
    // Below the chart the original controls have been replaced with live DOM hit areas.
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
      return { contents: scroll.scrollHeight, viewport: scroll.clientHeight, initialOffset: scroll.scrollTop };
    });
    assert.deepEqual(info, {
      contents: name === "landscape" ? 581 : 982,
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
      ratios,
      originalMaxDelta: delta,
    };
    console.log("results", key, JSON.stringify(checks[outcome]));
  }
  return checks;
}

// As in the revision gallery, compare relative-luminance deviation in the opponent band.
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

async function inspectLight(page, { index, name }, { blinds, cores, w }) {
  const band = regions[index];
  const bounds = blinds[0].map((v, i) => (i < 2 ? Math.min : Math.max)(...blinds.map((a) => a[i])));
  const result = await page.evaluate(
    ({ index, band, bounds, linear, steps }) => {
      const { render, table } = window.proof;
      const gl = table.gl.getContext();
      const { camera, part, tide } = table.views[index];
      table.gl.setClearColor(0xff00ff);
      const w = gl.drawingBufferWidth,
        h = gl.drawingBufferHeight;
      const [left, top, right, bottom] = bounds;
      const rw = right - left,
        rh = bottom - top;
      const small = new Uint8Array(rw * rh * 4);
      const light = new Float32Array(rw * rh);
      const pixels = new Uint8Array(w * h * 4);
      const luma = (a, i) => linear[a[i]] * 0.2126 + linear[a[i + 1]] * 0.7152 + linear[a[i + 2]] * 0.0722;
      const sample = () => {
        gl.readPixels(left, h - bottom, rw, rh, gl.RGBA, gl.UNSIGNED_BYTE, small);
        for (let j = 0; j < rh; j++)
          for (let i = 0; i < rw; i++) {
            const k = (rh - j - 1) * rw + i;
            light[k] = Math.max(light[k], luma(small, 4 * (rw * j + i)));
          }
      };
      const pose = () =>
        JSON.stringify([
          camera.matrixWorld,
          camera.projectionMatrix,
          ...["Deck", "Rail", "Posts", "Lookout", "Coffer"].map((k) => part(k).matrixWorld),
        ]);
      const info = () => {
        const { calls, triangles } = table.gl.info.render;
        return { calls, triangles };
      };
      let first, fixed, idle, peak;
      let maxDeckCodeDelta = 0,
        changedWater = 0,
        uncovered = 0,
        maxLoopCodeDelta = 0;
      const deviations = [];
      const seconds = tide.getClip().duration;
      const frames = seconds * 30;
      function largeSample(frame) {
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        if (!frame) first = new Uint32Array(pixels.buffer.slice(0));
        const data = new Uint32Array(pixels.buffer);
        const [x, y, X, Y] = band;
        let sum = 0,
          sq = 0,
          count = 0;
        for (let j = y; j < Y; j++)
          for (let i = x; i < X; i++) {
            const v = luma(pixels, 4 * (w * (h - 1 - 2 * j) + 2 * i));
            sum += v;
            sq += v * v;
            count++;
          }
        deviations.push(Math.sqrt(sq / count - (sum / count) ** 2));
        let moving = 0;
        const cut = w * (h - 2 * (index ? 95 : 208));
        for (let k = 0; k < data.length; k++) {
          if ((data[k] & 0xffffff) === 0xff00ff) uncovered++;
          if (data[k] === first[k]) continue;
          if (k >= cut) moving++;
          if (k < cut || frame === frames) {
            const delta = Math.max(
              ...[0, 8, 16].map((shift) => Math.abs(((data[k] >> shift) & 255) - ((first[k] >> shift) & 255))),
            );
            if (frame === frames) maxLoopCodeDelta = Math.max(maxLoopCodeDelta, delta);
            if (k < cut) maxDeckCodeDelta = Math.max(maxDeckCodeDelta, delta);
          }
        }
        changedWater = Math.max(changedWater, moving);
      }
      for (let frame = 0; frame <= frames + steps + 1; frame++) {
        const win = frame > frames;
        render(index, frame / 30, win ? (frame - frames - 1) / steps : 0);
        if (!frame) {
          fixed = pose();
          idle = peak = info();
        }
        if (pose() !== fixed) throw Error("A static piece moved");
        if (table.gl.info.render.calls > peak.calls || table.gl.info.render.triangles > peak.triangles)
          peak = info();
        sample();
        if (!win && frame % 15 === 0) largeSample(frame);
      }
      return {
        light: [...light],
        deviations,
        idle,
        peak,
        maxDeckCodeDelta,
        changedWater,
        uncovered,
        maxLoopCodeDelta,
        seaFrames: frames + 1,
        winFrames: steps + 1,
        seconds,
        winSeconds: table.seconds,
      };
    },
    { index, band, bounds, linear, steps: winSteps },
  );
  const { light, deviations, ...runtime } = result;
  const [x, y, r] = bounds;
  let ratio = Infinity;
  for (const [i, fg] of cores) {
    const bg = light[(Math.floor(i / w) - y) * (r - x) + (i % w) - x];
    ratio = Math.min(ratio, (fg + 0.05) / (bg + 0.05));
  }
  const boxRatio = (lum([251, 239, 214], 0) + 0.05) / (Math.max(...light) + 0.05);
  assert.ok(cores.size > 150 && ratio > 0);
  const old = referenceSpread(join(scratch, "../table-revision-studio/original/pirate-" + name + ".png"), band);
  const revised = referenceSpread(
    join(here, "../../table-scene-revisions/renders/pirate-" + name + ".png"),
    band,
  );
  const tavern = referenceSpread(join(scratch, name + "-tavern-base.png"), band);
  const average = deviations.reduce((a, b) => a + b, 0) / deviations.length;
  return {
    ...runtime,
    winSeconds: round(runtime.winSeconds, 4),
    blinds: { minGlyphRatio: round(ratio), conservativeBoxRatio: round(boxRatio), corePixels: cores.size },
    seats: {
      band,
      samples: deviations.length,
      meanSD: round(average, 5),
      peakSD: round(Math.max(...deviations), 5),
      blockoutSD: old && round(old, 5),
      revisionSD: revised && round(revised, 5),
      tavernSD: tavern && round(tavern, 5),
      changeFromTavernPercent: tavern && round((average / tavern - 1) * 100, 1),
      changeFromBlockoutPercent: old && round((average / old - 1) * 100, 1),
    },
  };
}

function assetStats() {
  const buf = readFileSync(join(here, "pirate-ship.glb"));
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
  assert.ok(atlases.length === 2 && atlases.every((a) => a.size === "2048x2048"));
  return {
    bytes: buf.length,
    uniqueTriangles,
    atlases,
    clips,
    sha256: createHash("sha256").update(buf).digest("hex"),
  };
}

const report = {
  asset: assetStats(),
  capturesPerOrientation: reference.length * 6,
  winStartTimesPerTide: tideStarts,
  silhouetteFramesPerOrientation: (winSteps + 1) * tideStarts,
  viewportDPR: 2,
  physicalPhone: "Not checked",
};
const browser = await launch();
try {
  for (const screen of screens) {
    const page = await openPreview(browser, screen);
    const masks = captureMasks(screen);
    const embedded = await page.evaluate(() => window.proof.data.glb);
    assert.equal(
      createHash("sha256").update(Buffer.from(embedded, "base64")).digest("hex"),
      report.asset.sha256,
    );
    const light = await inspectLight(page, screen, masks);
    const gap = await inspectProps(page, screen, masks);
    assert.deepEqual(page.issues, []);
    const results = await inspectResults(page, screen);
    report[screen.name] = { ...light, gap, results };
    console.log(screen.name, JSON.stringify(report[screen.name]));
    await page.close();
  }
} finally {
  await browser.close();
}
for (const { name } of screens) {
  const r = report[name];
  assert.ok(r.blinds.minGlyphRatio >= 4.5 && r.blinds.conservativeBoxRatio >= 4.5);
  assert.ok(r.peak.calls <= 20 && r.peak.triangles <= 40000);
  // ANGLE can round the lantern's alpha blend one code value differently on identical stills.
  // Matrix comparisons above remain exact. A full RGB delta above 1/255 always fails.
  assert.ok(r.maxDeckCodeDelta <= 1 && r.maxLoopCodeDelta <= 1);
  assert.equal(r.uncovered, 0);
  assert.ok(r.changedWater > 0);
  for (const item of Object.values(r.gap)) assert.equal(item.overlappingPixels, 0);
  for (const { gap, rise, ratios, originalMaxDelta } of Object.values(r.results)) {
    assert.equal(gap.overlappingPixels, 0);
    assert.equal(rise.overlappingPixels, 0);
    assert.ok(Math.min(...Object.values(ratios)) >= 4.5);
    assert.ok(originalMaxDelta <= 1);
  }
}
mkdirSync(join(here, "review"), { recursive: true });
writeFileSync(join(here, "review", "measurements.json"), JSON.stringify(report, null, 2) + "\n");
console.log("PASS", JSON.stringify(report.asset));
