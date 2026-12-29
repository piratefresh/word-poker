// Exercise the same file the reviewer opens. No server, external assets, or live account.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { firefox, webkit } from "playwright";
import { launch, model, open, review, screens } from "./studio.mjs";
import { archive } from "./pack.mjs";
import { sample, station } from "./hand.mjs";
import { contact, soundTimes } from "./knock.mjs";

assert.equal(archive().glb, readFileSync(model, "base64"));
const report = {
  environment: "Playwright desktop, offline file. Mobile sizes are emulated.",
  browsers: {},
};
const desktop = { width: 1440, height: 900, index: 1 };
const blocked = { offline: true, deviceScaleFactor: 1, reducedMotion: "no-preference" };
const finish = async (page) => {
  await page.close();
  assert.deepEqual(page.issues, []);
};
const rect = async (page, id) => page.locator(id).boundingBox();

async function controls(browser) {
  const page = await open(browser, desktop, "", blocked);
  page.setDefaultTimeout(5000);
  const click = (id) => page.locator("#" + id).click();
  const value = (id) => page.inputValue("#" + id);
  const text = (id) => page.textContent("#" + id);
  const key = (k) => page.keyboard.press(k);
  const until = (phase) =>
    page.waitForFunction(
      (p) =>
        document.querySelector("#view").value === p &&
        document.querySelector("#hand span").textContent === "Play hand",
      phase,
    );
  assert.ok(await page.isVisible("canvas"));
  assert.equal(await value("view"), "flop");
  const original = await rect(page, "#hud");
  await click("original");
  assert.ok(await page.isVisible("#fallback"));
  assert.deepEqual(await rect(page, "#hud"), original);
  assert.ok(await page.isDisabled("#inspect"));
  assert.ok((await page.isHidden("#slam")) && (await page.isHidden("#speed")));
  await click("live");
  assert.deepEqual(await rect(page, "#hud"), original);
  await click("hand");
  await page.waitForFunction(() => document.querySelector("#moment").valueAsNumber > 12);
  await click("hand");
  const at = await value("moment");
  await page.waitForTimeout(170);
  assert.equal(await value("moment"), at);
  await click("hand");
  await page.waitForFunction((n) => document.querySelector("#moment").valueAsNumber > Number(n), at);
  await click("hand");
  await page.selectOption("#view", "preflop");
  const hasAudio = await page.evaluate(() => Boolean(window.AudioContext));
  assert.equal(await page.isVisible("#sound"), hasAudio);
  if (hasAudio)
    await page.evaluate(() => {
      const proto = AudioBufferSourceNode.prototype;
      const start = proto.start;
      window.knocks = [];
      proto.start = function (...args) {
        window.knocks.push(document.querySelector("#moment").valueAsNumber);
        return start.apply(this, args);
      };
    });
  await page.locator("[data-phase=flop]").click();
  await until("flop");
  if (hasAudio) {
    assert.equal(await page.evaluate(() => window.knocks.length), 0);
    await click("sound");
  }
  await click("speed");
  assert.equal(await text("speed"), "¼×");
  await click("slam");
  assert.equal(await text("status"), "Lifting");
  assert.ok(await page.isDisabled("#slam"));
  await page.waitForFunction(() => document.querySelector("#moment").valueAsNumber >= 101);
  assert.ok(Number(await value("moment")) < 123);
  await click("hand");
  const frozen = await value("moment");
  await page.waitForTimeout(110);
  assert.equal(await value("moment"), frozen);
  await click("hand");
  await key("q");
  assert.equal(await text("speed"), "1×");
  await until("flop");
  assert.equal(Number(await value("moment")), Math.round(station("flop") * 60));
  assert.deepEqual(await rect(page, "#hud"), original);
  await click("sip");
  await page.waitForFunction(() => document.querySelector("#status").textContent === "Taking a sip");
  assert.ok(await page.isHidden("#jug"));
  await until("turn");
  assert.match(await text("status"), /67%/);
  if (hasAudio) {
    const hits = await page.evaluate(() => window.knocks);
    assert.equal(hits.length, 3);
    const times = [contact[0], soundTimes[5], contact[1]];
    for (const [index, frame] of hits.entries())
      assert.ok(Math.abs(frame / 60 - times[index]) < 0.18, "sound and motion must coincide");
    await click("sound");
  }
  await click("jug");
  assert.ok(await page.isVisible("#orbit"));
  const b = await rect(page, "#orbit");
  const prior = await page.screenshot();
  await page.mouse.move(b.x + b.width * 0.45, b.y + b.height * 0.4);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.62, b.y + b.height * 0.58, { steps: 8 });
  await page.mouse.up();
  assert.ok(!prior.equals(await page.screenshot()));
  await page.locator("#orbit").press("Home");
  await key("s");
  await until("river");
  assert.match(await text("status"), /33%/);
  await key("Escape");
  assert.ok(await page.isVisible("#hud"));
  await click("wager");
  assert.equal(await value("view"), "raise");
  await click("wager");
  await key("r");
  await page.waitForFunction(() => !document.querySelector("main").hasAttribute("data-wide"));
  const tall = await rect(page, "#hud");
  assert.ok(tall.height > tall.width * 2);
  await click("wager");
  assert.equal(await value("view"), "raise");
  assert.ok(await page.isHidden("#jug"), "Covered jug must not intercept the slider");
  await click("wager");
  assert.equal(await value("view"), "river");
  assert.ok(await page.isVisible("#jug"));
  await click("next");
  await until("final");
  assert.match(await text("status"), /Empty/);
  await key("w");
  await until("win");
  await key("f");
  assert.ok(await page.isHidden("aside"));
  await key("Escape");
  assert.ok(await page.isVisible("aside"));
  await click("game");
  assert.ok(await page.isHidden("#hud"));
  await click("game");
  await page.locator("#moment").focus();
  await key("Home");
  assert.equal(await value("view"), "preflop");
  await key("End");
  assert.equal(await value("view"), "payout");
  await page.selectOption("#view", "wild");
  assert.equal(await page.getAttribute("#hud", "data-key"), "portrait-wild");
  await page.selectOption("#view", "sit");
  assert.equal(await page.getAttribute("#hud", "data-key"), "portrait-sit");
  await click("inspect");
  await page.locator("#slam").focus();
  await key("h");
  await until("flop");
  assert.ok(await page.isVisible("#orbit"));
  assert.ok(await page.isHidden("#hud"));
  assert.match(await text("status"), /100%/);
  await finish(page);
  return [
    "play/pause/resume",
    "serve",
    "slam replay and quarter speed",
    "offscreen sips and uninterrupted pickup",
    hasAudio ? "landing sound" : "no Web Audio, sound button hidden",
    "drag/reset and close-up slam",
    "rotate",
    "Raise overlay, portrait tap priority and close",
    "win",
    "expand/escape",
    "scrub",
    "Wild",
    "sitting out",
    "2D comparison",
  ];
}

async function physical(browser, screen) {
  const page = await open(browser, screen, "proof", blocked);
  const { index } = screen;
  const result = await page.evaluate(
    ({ index, hits }) => {
      const { table } = proof;
      const { scene, mixer, hand } = table.views[index];
      const named = (key) => scene.getObjectByName((index ? "Wide" : "Tall") + key);
      const jug = named("Jug"),
        base = named("Arrival"),
        liquid = named("Level"),
        foam = named("FoamBreak");
      const capture = (t = 0, mode = 0) => {
        table.draw(0, 0, mode, t);
        const gl = table.gl.getContext();
        const w = gl.drawingBufferWidth,
          h = gl.drawingBufferHeight;
        const data = new Uint8Array(4 * w * h);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
        return data;
      };
      // Old integrations may still seek the Raise layout key. It must give
      // the same scale, position, grounding and rendered geometry as play.
      const normal = capture(4.8, 0),
        transform = jug.matrixWorld.clone();
      // The outer end of the oak loop is the only part with local x below
      // -70 cm. Project it from the exported mesh in the actual game camera.
      const tankard = named("Tankard"),
        camera = table.views[index].camera;
      const positions = tankard.geometry.getAttribute("position");
      const project = (v) =>
        (1 + v.applyMatrix4(tankard.matrixWorld).project(camera).x) * (index ? 422 : 195);
      const point = tankard.position.clone();
      const origin = project(point.set(0, 0, 0));
      const edge = [];
      for (let i = 0; i < positions.count; i++) {
        point.fromBufferAttribute(positions, i);
        if (point.x < -0.7) edge.push(project(point));
      }
      const grip = {
        centerX: +origin.toFixed(2),
        loopLeftX: +Math.min(...edge).toFixed(2),
        loopRightX: +Math.max(...edge).toFixed(2),
        scale: +jug.scale.x.toFixed(3),
      };
      const overlay = capture(4.8, 1);
      const raise = { sameTransform: transform.equals(jug.matrixWorld), maxColorDelta: 0 };
      for (let i = 0; i < normal.length; i++)
        raise.maxColorDelta = Math.max(raise.maxColorDelta, Math.abs(normal[i] - overlay[i]));
      const start = capture();
      jug.visible = false;
      const hidden = capture();
      jug.visible = true;
      const state = (t) => {
        hand.time = t;
        mixer.update(0);
        return {
          base: base.position.z,
          deck: named("Deck").position.z,
          rigid: base.scale.toArray().every((k) => Math.abs(k - 1) < 0.00001),
          distance: Math.hypot(base.position.x, base.position.y),
          spray: foam.scale.z,
          shape: [...foam.morphTargetInfluences],
          surface: liquid.position.z,
          tilt: base.quaternion.angleTo(base.quaternion.clone().identity()),
        };
      };
      const rows = Array.from({ length: 397 }, (_, i) => state(i / 60));
      // Every return closes with a nine-frame straight fall. Sample between
      // the keys too, to detect sideways drift from interpolated tracks.
      const falls = hits.map((t) => {
        const span = 9;
        const poses = Array.from({ length: (span + 11) * 4 + 1 }, (_, j) =>
          state(t + (j / 4 - span) / 60),
        );
        const drift = Math.max(...poses.map((p) => p.distance));
        const lean = Math.max(...poses.map((p) => p.tilt));
        const plunge = Array.from({ length: span + 1 }, (_, j) => state(t + (j - span) / 60).base);
        const gains = plunge.slice(1).map((p, j) => plunge[j] - p);
        return {
          drift,
          lean,
          accelerating: gains.every((v, j) => v >= 0 && (!j || v > gains[j - 1])),
          startHeight: +plunge[0].toFixed(3),
          lastFrameTravel: +gains.at(-1).toFixed(4),
        };
      });
      const broken = rows.map((v, i) => (v.spray > 0.99 ? i : -1)).filter((i) => i >= 0);
      const effect = {
        frames: [broken[0], broken.at(-1)],
        targets: rows[0].shape.length,
        // The crest itself is the base mesh. Every other splash pose
        // has at least one nonzero morph weight.
        recoil: +rows[27].deck.toFixed(5),
        settled: rows.every((v, i) => (i >= 27 && i < 39) || Math.abs(v.deck) < 1e-5),
        apexAfterContact: broken.findIndex((j) => rows[j].shape.every((v) => Math.abs(v) < 1e-5)),
        poses: new Set(broken.map((i) => rows[i].shape.map((v) => v.toFixed(4)).join())).size,
        firstOnly: rows.every((v, j) => (j >= 27 && j <= 72) || v.spray < 0.0001),
      };
      const impacts = hits.map((t) => [-1, 0, 1].map((i) => +state(t + i / 60).base.toFixed(5)));
      const full = [0, 72, 180, 288, 396].map((i) => +rows[i].surface.toFixed(4));
      const tips = [1.2, 3, 4.8].map((t) => +((state(t + 0.675).tilt * 180) / Math.PI).toFixed(2));
      const monotone = rows.every((r, i) => !i || r.surface <= rows[i - 1].surface + 0.00001);
      // MSAA resolve may differ by a single 8-bit step between identical draws.
      let maxDelta = 0;
      for (let i = 0; i < start.length; i++)
        maxDelta = Math.max(maxDelta, Math.abs(start[i] - hidden[i]));
      const clear =
        maxDelta <= 1 && start.length === 780 * 1688 * 4 && start.some((x) => x > 0 && x < 255);
      const drinks = [1.2, 3, 4.8];
      const onlyOffscreen = rows.every(
        (r, i) =>
          !i ||
          Math.abs(r.surface - rows[i - 1].surface) < 0.00001 ||
          drinks.some((t) => i / 60 >= t + 0.55 - 1e-6 && i / 60 <= t + 0.8 + 1e-6),
      );
      // Compare pixels against the same scene with the tankard removed.
      // The small stationary condensation mark stays on the table in both.
      const outside = {};
      for (const camera of ["play", "inspect"]) {
        if (camera === "inspect") proof.inspect(true);
        const differences = [];
        for (const at of drinks) {
          const t = at + 0.675;
          const a = capture(t);
          base.visible = false;
          const b = capture(t);
          base.visible = true;
          let diff = 0;
          for (let j = 0; j < a.length; j++) diff = Math.max(diff, Math.abs(a[j] - b[j]));
          differences.push(diff);
        }
        outside[camera] = differences;
      }
      proof.inspect(false);
      // Interrupt both sides of the arc from the timeline, then check
      // the pose synchronously before the next animation frame can run.
      let jump = 0;
      for (const at of [1.81, 4.48, 5.43, 7.19, 8.14, 9.9, 10.85]) {
        for (const button of ["sip", "slam"]) {
          proof.seek(at);
          const from = proof.view().hand;
          document.getElementById(button).click();
          jump = Math.max(jump, Math.abs(from - proof.view().hand));
        }
      }
      proof.seek(5.1);
      const before = proof.view();
      proof.orient(!index);
      const after = proof.view();
      proof.orient(!!index);
      return {
        clear,
        grip,
        raise,
        maxDelta,
        full,
        monotone,
        impacts,
        falls,
        rigid: rows.every((row) => row.rigid),
        onlyOffscreen,
        outside,
        effect,
        tips,
        rotationKeepsPose: before.hand === after.hand,
        interruptedTravelKeepsPose: jump < 1e-6,
      };
    },
    { index, hits: contact.slice(0, 4).map((t) => sample(t).hand) },
  );
  assert.ok(result.clear && result.monotone && result.rotationKeepsPose, JSON.stringify(result));
  const g = result.grip;
  assert.ok(g.loopLeftX > g.centerX + 24 && g.loopRightX < screen.width - 5, JSON.stringify(g));
  if (!index) assert.ok(g.loopRightX > 370, "Portrait grip should extend past the right felt edge");
  assert.ok(result.raise.sameTransform && result.raise.maxColorDelta <= 1, JSON.stringify(result.raise));
  assert.ok(
    result.interruptedTravelKeepsPose &&
      result.rigid &&
      result.onlyOffscreen &&
      Object.values(result.outside)
        .flat()
        .every((delta) => delta <= 1),
    JSON.stringify(result),
  );
  assert.deepEqual(result.full, [0.91, 0.91, 0.6367, 0.3633, 0.0312]);
  assert.ok(
    result.impacts.every(
      ([before, hit, after]) => before > 0.02 && Math.abs(hit) < 0.0001 && after > 0.005,
    ),
  );
  for (const fall of result.falls) {
    assert.ok(
      fall.drift < 0.00001 && fall.lean < 0.0001 && fall.accelerating && fall.lastFrameTravel > 0.07,
      JSON.stringify(fall),
    );
  }
  const [first, ...later] = result.falls;
  assert.ok(
    later.every((fall) => first.lastFrameTravel > fall.lastFrameTravel * 1.8),
    "The opening strike should be the heaviest",
  );
  const fx = result.effect;
  assert.ok(fx.recoil < -0.03 && fx.settled, JSON.stringify(fx));
  assert.ok(
    fx.firstOnly &&
      fx.targets === 8 &&
      fx.poses === 45 &&
      fx.frames[0] === 27 &&
      fx.frames[1] === 71 &&
      fx.apexAfterContact === 5,
    JSON.stringify(fx),
  );
  assert.ok(result.tips[0] > 25 && result.tips[1] > 35 && result.tips[2] > 48);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForFunction(() => document.querySelector("#reduce").checked);
  assert.ok((await page.isDisabled("#slam")) && (await page.isHidden("#speed")));
  for (const t of [1.59, 4.35, 7, 10, 12.25]) {
    const pose = await page.evaluate((t) => {
      proof.seek(t);
      return proof.view();
    }, t);
    assert.deepEqual(pose, sample(t, null, true));
  }
  await page.evaluate(() => proof.select("flop"));
  const count = () => page.evaluate(() => proof.table.gl.info.render.frame);
  const a = await count();
  await page.waitForTimeout(170);
  assert.equal(await count(), a);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.waitForFunction((n) => proof.table.gl.info.render.frame > n + 2, a);
  await finish(page);
  return { ...result, reducedMotion: "stable street poses without idle redraws" };
}

async function sizes(browser) {
  const page = await open(browser, screens[0], "", blocked);
  const tested = [];
  for (const [width, height] of [
    [390, 844],
    [844, 390],
    [320, 640],
    [640, 360],
    [768, 1024],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
    );
    const sizes = await page.evaluate(() => {
      const box = (id) => document.querySelector(id).getBoundingClientRect();
      const frame = box("#stage"),
        hud = box("#hud"),
        canvas = box("canvas");
      const menu = document.querySelector("#view");
      const headerHeight = box(".timeline").height;
      const stable = Array.from(menu.options).every((option) => {
        menu.value = option.value;
        menu.dispatchEvent(new Event("change"));
        return Math.abs(headerHeight - box(".timeline").height) < 1;
      });
      menu.value = "flop";
      menu.dispatchEvent(new Event("change"));
      return {
        stable,
        width: document.documentElement.scrollWidth,
        height: document.documentElement.scrollHeight,
        aligned: [canvas, hud].every((r) =>
          ["left", "right", "top", "bottom"].every((k) => Math.abs(frame[k] - r[k]) < 0.1),
        ),
        headings: box("h1").right <= box("#version").left,
        visible:
          frame.width > 105 && frame.height > 124 && frame.top >= 0 && frame.bottom <= innerHeight + 1,
      };
    });
    assert.ok(
      sizes.width <= width + 1 &&
        sizes.height <= height + 1 &&
        sizes.stable &&
        sizes.headings &&
        sizes.aligned &&
        sizes.visible,
      [width, height, JSON.stringify(sizes)].join(" "),
    );
    tested.push(width + "×" + height);
  }
  await finish(page);
  return tested;
}

async function loss(browser, mode) {
  const page = await open(browser, screens[1], "proof", blocked);
  if (mode === "loss") {
    await page.evaluate(() => {
      proof.inspect(true);
      const gl = proof.table.gl.getContext();
      gl.getExtension("WEBGL_lose_context").loseContext();
    });
  }
  await page.waitForSelector("#fallback", { state: "visible", timeout: 5000 });
  assert.ok(await page.isDisabled("#live"));
  await page.evaluate(() => {
    proof.select("river");
    proof.orient(false);
  });
  assert.equal(await page.getAttribute("#hud", "data-key"), "portrait-river");
  assert.equal(await page.getAttribute("#fallback", "data-key"), "portrait");
  await finish(page);
  return "original table, controls active";
}

for (const name of ["chromium", "webkit", "firefox"]) {
  if (process.argv.length > 2 && !process.argv.includes("--" + name)) continue;
  const browser = await (name === "chromium"
    ? launch()
    : name === "webkit"
      ? webkit.launch()
      : firefox.launch({ executablePath: process.env.PLAYWRIGHT_FIREFOX_EXECUTABLE }));
  const results = (report.browsers[name] = { version: browser.version() });
  try {
    results.sizes = await sizes(browser);
    for (const scene of screens) results[scene.name] = await physical(browser, scene);
    results.controls = await controls(browser);
    if (name === "chromium") results.lostContext = await loss(browser, "loss");
    console.log(name, "passed");
  } finally {
    await browser.close();
  }
}
if (report.browsers.chromium) {
  const browser = await launch(["--disable-webgl"]);
  try {
    report.disabledWebGL = await loss(browser, "disabled");
  } finally {
    await browser.close();
  }
}
if (!process.argv.slice(2).length)
  writeFileSync(join(review, "viewer-tests.json"), JSON.stringify(report, null, 2) + "\n");
