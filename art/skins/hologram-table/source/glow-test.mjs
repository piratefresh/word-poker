// Run alone, after packing. Compare the same win frames with and without the two falloffs,
// then without any blended glass. This is a desktop workload comparison, not a phone test.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { here, launch, openModel, screens } from "./pack.mjs";

const asset = readFileSync(join(here, "hologram-table.glb"));
const report = {
  sha256: createHash("sha256").update(asset).digest("hex"),
  timing: "Desktop Chromium. Same 12 win frames per batch, rotating order. Wall time includes a final 1-pixel GPU readback. These batch averages are not presented frame times.",
  coverage: "Full frontal triangles including zero-alpha fringes. Opaque depth disabled, MSAA edges included. Extra layers weighted by sample coverage. All 219 poses at 2x.",
};

function measure(index) {
  const { scene } = table.views[index];
  const renderer = table.gl;
  const gl = renderer.getContext();
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const gpu = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
  const meshes = [];
  scene.traverse((o) => {
    if (o.isMesh) meshes.push(o);
  });
  // Mesh nodes can also parent opaque details. Hide the material alone so
  // removing either shaft leaves its independent children in the measurements.
  for (const m of meshes) m.material = m.material.clone();
  const alpha = meshes.filter((o) => o.material.transparent);
  const glow = alpha.filter((o) => o.name.endsWith("Beam"));
  if (glow.length !== 2 || alpha.length <= glow.length) throw Error("Check projection materials");
  const passes = { full: [], noBeams: glow, opaqueOnly: alpha };
  const names = Object.keys(passes);
  const stats = {};
  const round = (v) => Number(v.toFixed(4));
  const quantile = (a, q) => round([...a].sort((x,y) => x-y)[Math.ceil(q * a.length) - 1]);
  const summarize = (a) => ({ median: quantile(a, 0.5), p95: quantile(a, 0.95) });
  const pixel = new Uint8Array(4);
  const fence = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  const batch = 12;
  for (const pass of names) {
    for (const m of alpha) m.material.visible = !passes[pass].includes(m);
    const { calls, triangles } = table.draw(164);
    stats[pass] = { calls, triangles, times: [] };
    fence();
  }
  const order = [[0,1,2],[2,1,0],[1,2,0],[0,2,1],[2,0,1],[1,0,2]];
  for (let n = -6; n < 36; n++) {
    const first = 118 + ((n + 6) * 31) % (102 - batch);
    for (const j of order[(n + 6) % order.length]) {
      const pass = names[j];
      for (const m of alpha) m.material.visible = !passes[pass].includes(m);
      const t = performance.now();
      for (let frame = first; frame < first + batch; frame++) table.draw(frame);
      fence();
      const elapsed = (performance.now() - t) / batch;
      if (n >= 0) stats[pass].times.push(elapsed);
    }
  }
  for (const pass of names) {
    const row = stats[pass];
    row.msPerFrame = summarize(row.times);
    if (pass !== "full") {
      row.medianPairedDeltaToFullMs = quantile(row.times.map((v, i) => stats.full.times[i] - v), 0.5);
    }
  }
  for (const pass of names) delete stats[pass].times;

  // Count incoming front-facing layers additively. Each contributes 8/255, independent of ink.
  // Nothing writes depth here. This includes even regions hidden by the metalwork or the W.
  renderer.setClearColor(0x000000);
  for (const mesh of meshes) {
    const mat = mesh.material;
    mat.visible = alpha.includes(mesh);
    if (!mat.visible) continue;
    mat.vertexColors = false;
    mat.color.setHex(0xffffff);
    mat.blending = 2; // Three.AdditiveBlending
    mat.opacity = 8 / 255;
    mat.depthTest = mat.depthWrite = false;
    mat.needsUpdate = true;
  }
  const data = new Uint8Array(w * h * 4);
  function pixels(set) {
    for (const m of alpha) m.material.visible = set.includes(m);
    const samples = [], loads = [];
    let max = 0;
    for (let frame = 1; frame <= 219; frame++) {
      table.draw(frame);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
      let area = 0, fragments = 0;
      for (let i = 0; i < data.length; i += 4) {
        const v = data[i];
        if (!v) continue;
        area++;
        fragments += v;
        max = Math.max(max, v);
      }
      samples.push(area / (w*h) * 100);
      loads.push(fragments / (8*w*h) * 100);
    }
    if (!max || max === 255) throw Error("Invalid or saturated layer counter " + max + " for " + set.length + " draws");
    return {
      screenPct: { ...summarize(samples), max: round(Math.max(...samples)), peakPose: samples.indexOf(Math.max(...samples)) + 1 },
      layersAsScreenPct: { ...summarize(loads), max: round(Math.max(...loads)) },
      maxLayersAtPixel: Math.ceil(max / 8),
    };
  }
  const coverage = { allTransparent: pixels(alpha), beams: pixels(glow) };
  if (gl.getError() !== gl.NO_ERROR) throw Error("WebGL error");
  return { gpu, pixels: [w,h], batches: 36, batch, stats, coverage };
}

const browser = await launch();
try {
  for (const screen of screens) {
    const page = await openModel(browser, screen, asset.toString("base64"));
    const result = await page.evaluate(measure, screen.index);
    await page.close();
    assert.equal(result.stats.full.calls - result.stats.noBeams.calls, 2);
    assert.ok(result.stats.noBeams.calls > result.stats.opaqueOnly.calls);
    assert.ok(result.coverage.allTransparent.screenPct.max > result.coverage.beams.screenPct.max);
    report[screen.name] = result;
    console.log(screen.name, JSON.stringify(result));
  }
} finally {
  await browser.close();
}
mkdirSync(join(here, "review"), { recursive: true });
writeFileSync(join(here, "review/glow.json"), JSON.stringify(report, null, 2) + "\n");
