// Serve the real local Expo export and exercise it using ordinary input.
// All API fixtures are local. No game state, clock, shader or layout is replaced.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { basename, join, sep } from "node:path";
import { launch, root, work, review, screens } from "./studio.mjs";

const expo = join(root, "apps/mobile/.expo/pinball-web");
const client = join(expo, "client");
const origin = "http://127.0.0.1:8137";
const args = process.argv.slice(2);
const user = {
  id: "practice",
  name: "Hero",
  email: "player@example.invalid",
  emailVerified: true,
  isAnonymous: false,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-02T00:00:00Z",
};

async function local(route, fallback) {
  const { hostname, pathname, origin: site } = new URL(route.request().url());
  const uri = decodeURIComponent(pathname);
  if (
    ["cdn.jsdelivr.net", "unpkg.com"].includes(hostname) &&
    /\/rive(_fallback)?\.wasm$/.test(uri)
  ) {
    return route.fulfill({
      path: join(root, "node_modules/@rive-app/canvas", basename(uri)),
      contentType: "application/wasm",
      headers: { "Access-Control-Allow-Origin": "*" },
    });
  }
  if (origin !== site) return route.abort();
  if (uri === "/" || uri === "/offline")
    return route.fulfill({
      path: join(expo, "server", uri === "/" ? "(tabs)/index.html" : "offline.html"),
    });
  if (uri.startsWith("/api/")) {
    if (uri.endsWith("/get-session"))
      return route.fulfill({
        json: {
          user,
          session: {
            id: "practice",
            userId: user.id,
            token: "local",
            createdAt: user.createdAt,
            updatedAt: user.updatedAt,
            expiresAt: "2035-01-01T00:00:00Z",
          },
        },
      });
    if (uri.endsWith("/wallet")) return route.fulfill({ json: { coins: 1000, welcomed: true } });
    if (uri.endsWith("/presence"))
      return route.fulfill({ json: { invites: [], emailVerified: true, friends: [] } });
    return route.fulfill({ json: {} });
  }
  if (fallback && /pinball-orbit.*glb/.test(uri)) return route.abort();
  const path = join(client, uri);
  if (path.startsWith(client + sep) && existsSync(path)) return route.fulfill({ path });
  console.log("Missing asset", uri.slice(0, 120));
  return route.abort();
}

async function play(
  browser,
  { name, width, height, wide, reduce, menu, fallback, normal, wild, short, move },
) {
  const folder = join(work, name);
  mkdirSync(folder, { recursive: true });
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: 2,
    serviceWorkers: "block",
    reducedMotion: reduce ? "reduce" : "no-preference",
  });
  const errors = [],
    models = [];
  page.on("pageerror", (e) => {
    if (fallback && /^Could not load .*pinball-orbit.*\.glb: Failed to fetch$/.test(e.message))
      return;
    errors.push(e.message.slice(0, 165));
    console.log(e.message.slice(0, 230));
  });
  page.on("console", (m) => {
    if (m.type() === "error" || /3D table failed|THREE./.test(m.text()))
      console.log(m.text().slice(0, 200));
  });
  page.on("request", (r) => {
    if (/\.glb$/.test(r.url())) models.push(basename(r.url()));
  });
  page.setDefaultTimeout(16000);
  await page.route("**/*", (route) => local(route, fallback));
  await page.addInitScript(() => {
    window.frames3d = [];
    window.contacts = [];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      const cue = this.src.match(/pinball-(flipper|bumper|shot)/);
      if (cue) window.contacts.push(cue[1]);
      return play.call(this);
    };
    if (!window.WebGL2RenderingContext) return;
    const proto = WebGL2RenderingContext.prototype;
    const clear = proto.clear;
    proto.clear = function (...opts) {
      if (this.canvas.closest?.('[data-testid^="table-scene-"]'))
        window.frames3d.push(performance.now());
      return clear.apply(this, opts);
    };
  });
  const by = (id) => page.getByTestId(id).first();
  const snap = (id) => page.screenshot({ path: join(folder, id + ".png") });
  const hero = () => page.getByText("YOUR TURN", { exact: true }).first().waitFor();
  const wait = (n) => page.waitForTimeout(n);
  const read = () => page.evaluate(() => window.frames3d);
  const reset = () =>
    page.evaluate(() => {
      window.frames3d = [];
    });
  const tap = async (id) => {
    await by(id).click({ delay: 55 });
    await page.mouse.move(2, 2);
  };
  const stage = (s) =>
    page.waitForFunction(
      (k) =>
        document
          .querySelector('[data-testid="phase-capsule"]')
          ?.textContent.toUpperCase()
          .startsWith(k),
      s,
    );
  const action = () => tap("action-check-call");
  const contacts = () => page.evaluate(() => window.contacts);
  async function blockedTap(x, y) {
    const before = await contacts();
    await reset();
    await page.mouse.click(x, y);
    await wait(420);
    assert.deepEqual(await contacts(), before);
    assert((await read()).length < 9);
  }
  async function launchAfterCancel(id) {
    await by(id).waitFor({ state: "hidden" });
    const start = (await contacts()).length;
    await page.mouse.click(61, 425);
    await page.waitForFunction((n) => window.contacts.length >= n + 4, start);
    assert.deepEqual((await contacts()).slice(start), ["flipper", "bumper", "bumper", "bumper"]);
  }
  const row = { width, height };
  // Keep the game's actual seat labels, stacks and controls for the replay.
  // Leave out the cabinet and moving chips so a flight can't freeze over the blinds.
  async function plate() {
    const css = await page.addStyleTag({
      content: `
        body,html,body *:has([data-testid="game-screen"]),[data-testid="game-screen"]{background:transparent!important}
        [data-testid^="table-scene-"],[data-testid="chip-layer"]{visibility:hidden!important}
      `,
    });
    await page.screenshot({ path: join(folder, "move.png"), omitBackground: true });
    await css.evaluate((e) => e.remove());
  }
  try {
    if (menu) {
      await page.goto(origin + "/?offline=1");
      await by("offline-skin-pinball-orbit").waitFor();
      await wait(800);
      await snap("tray");
      await tap("offline-skin-pinball-orbit");
      assert.equal(await page.evaluate(() => localStorage.getItem("offline-skin")), "pinball-orbit");
      await wait(240);
      await snap("selected");
      await tap("offline-deal");
      await page.waitForURL(/\/offline\?/);
    } else {
      if (!normal)
        await page.addInitScript(() => localStorage.setItem("offline-skin", "pinball-orbit"));
      await page.goto(
        origin +
          "/offline?seed=" +
          (wild ? "178&powers=wild" : "262") +
          "&hold=120000&carry=1" + (name === "direct-all-in" ? "&chips=20" : ""),
      );
    }
    await by(name === "nogl" ? "pinball-poster" : fallback ? "table-scene-failed" : "table-scene-ready").waitFor();
    await page.evaluate(() => document.fonts.ready);
    await wait(800);
    console.log(name, models);
    await snap("open");
    if (!normal && name !== "nogl")
      assert(
        models.some((m) => m.startsWith("pinball-orbit")) &&
          !models.some((m) => m.startsWith("regular.")),
      );
    if (normal)
      assert(
        models.some((m) => m.startsWith("regular.")) &&
          !models.some((m) => m.startsWith("pinball-orbit")),
      );
    if (name === "direct-all-in") {
      await hero();
      await tap("all-in-button");
      await by("all-in-sheet").waitFor();
      assert.equal(await by("wager-slider").count(), 0);
      await blockedTap(61, 425);
      assert(await by("all-in-sheet").isVisible());
      await blockedTap(61, 430); // Left edge of CANCEL, still over the ball.
      await launchAfterCancel("all-in-sheet");
      assert.deepEqual(errors, []);
      return row;
    }
    if (wild) {
      await by("power-draw-ready").waitFor();
      await tap("power-offer-" + wild);
      await tap("power-draw-confirm");
      await by("power-draw").waitFor({ state: "hidden" });
      await by("power-held").waitFor();
      await hero();
      await snap("held");
      await action();
      await stage("FLOP");
      await hero();
      await tap("power-held");
      await wait(220);
      await snap("picking");
      await by("power-cancel").waitFor();
      if (wild === "blank_tile") {
        await blockedTap(61, 425);
        // The rack pulses during picking, so click the moving tile at its centre.
        const tile = await by("word-builder-tile-H-2").boundingBox();
        await page.mouse.click(tile.x + tile.width / 2, tile.y + tile.height / 2);
        await by("power-confirm-sheet").waitFor();
        await blockedTap(61, 425); // CANCEL overlaps the ball.
      } else {
        await blockedTap(48, 350);
        await tap("power-cancel");
      }
      await launchAfterCancel("power-cancel");
      assert.deepEqual(errors, []);
      return row;
    }
    if (menu || normal || short) return row;
    await hero();
    await stage("PREFLOP");
    if (move) {
      if (move === "check" || move === "bet") {
        await action();
        await stage("FLOP");
        await hero();
      }
      await wait(1150);
      const plain = move === "check" || move === "call";
      // This check closes the flop. Use the last frame before the turn card flips.
      if (move === "check") await plate();
      if (!plain) {
        await tap("action-raise");
        await by("wager-slider").waitFor();
        await wait(390);
        if (move === "all-in") {
          await tap("wager-preset-all-in");
          await tap("all-in-button");
          await by("all-in-sheet").waitFor();
          await wait(420);
          await tap("all-in-cancel");
          await by("all-in-sheet").waitFor({ state: "hidden" });
          await tap("all-in-button");
          await by("all-in-sheet").waitFor();
        } else {
          await tap("wager-preset-pot");
        }
        await wait(310);
        assert.deepEqual(await page.evaluate(() => window.contacts), []);
      }
      await reset();
      if (plain) await action();
      else await tap(move === "all-in" ? "all-in-confirm" : "action-wager");
      await wait(move === "all-in" ? 325 : move === "raise" ? 177 : 96);
      await snap("moving");
      await wait(move === "all-in" ? 250 : 400);
      if (!reduce && move !== "check") await plate();
      // On this deal the other players fold to the shove. Observe its
      // contacts before the separate winner animation takes the cabinet.
      if (move === "all-in" && !reduce) {
        await page.waitForFunction(() => window.contacts.length >= 4);
      } else await wait(780);
      row.frames = (await read()).length;
      row.sounds = await page.evaluate(() => window.contacts);
      assert.deepEqual(
        row.sounds,
        reduce
          ? []
          : move === "all-in"
            ? ["flipper", "bumper", "bumper", "bumper"]
            : move === "raise" || move === "bet"
              ? ["bumper"]
              : [],
      );
      assert(reduce ? row.frames < 9 : row.frames > 9);
      if (move === "all-in") {
        await by("pinball-result").waitFor();
        await wait(500);
        const payout = await page.evaluate(() => window.contacts);
        assert.deepEqual(payout, reduce ? [] : [...row.sounds, "shot"]);
        row.wonAfterFolds = true;
      }
      await snap("settled");
      assert.deepEqual(errors, []);
      return row;
    }
    if (fallback || name === "nogl") {
      await by("pinball-poster").waitFor();
      await action();
      await stage("FLOP");
      await hero();
      await snap("flop");
      assert.deepEqual(errors, []);
      return row;
    }
    await wait(1100);
    await reset();
    await wait(1150);
    row.idleFrames = (await read()).length;
    console.log("idle", row.idleFrames);
    assert.equal(row.idleFrames, 0);
    const spots = wide
      ? [
          [110, 140],
          [710, 84],
          [110, 262],
          [742, 163],
          [210, 162],
          [634, 162],
        ]
      : [
          [48, 350],
          [343, 346],
          [48, 437],
          [335, 439],
          [37, 270],
          [353, 270],
        ];
    row.taps = [];
    for (const [x, y] of spots) {
      await reset();
      await page.mouse.click(x, y);
      await wait(125);
      await snap("tap" + row.taps.length);
      await wait(720);
      row.taps.push((await read()).length);
    }
    console.log("taps", row.taps);
    assert(row.taps.every((n) => (reduce ? n <= 1 : n > 2)));
    // A tap on the ball can demonstrate the whole orbit without betting.
    const stack = await by("action-check-call").innerText();
    await reset();
    await page.mouse.click(wide ? 129 : 61, wide ? 248 : 425);
    await wait(520);
    await snap("bank");
    await wait(825);
    await snap("ice");
    await wait(1240);
    row.orbitFrames = (await read()).length;
    assert(reduce ? row.orbitFrames <= 1 : row.orbitFrames > 30);
    assert.equal(await by("action-check-call").innerText(), stack);
    await stage("PREFLOP");
    await hero();
    await reset();
    await wait(240);
    assert.equal((await read()).length, 0);
    // Move the same tile through its neighbour and back. A drop must not also play it.
    const place = async (id) => {
      const b = await by("word-builder-tile-" + id).boundingBox();
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    };
    for (const right of [true, false]) {
      const w = await place("W-2");
      const i = await place("I-3");
      assert.equal(w.x < i.x, right);
      await page.mouse.move(w.x, w.y);
      await page.mouse.down();
      await wait(140);
      await page.mouse.move(i.x, i.y, { steps: 14 });
      await wait(160);
      await page.mouse.up();
      await wait(510);
      assert.equal((await place("W-2")).x > (await place("I-3")).x, right);
      assert.equal(await by("word-builder-word").count(), 0);
    }
    row.reordered = true;
    await action();
    await stage("FLOP");
    await hero();
    await wait(480);
    await snap("flop");
    await action();
    await stage("TURN");
    await hero();
    await wait(490);
    await snap("turn");
    await action();
    await stage("RIVER");
    await hero();
    await wait(525);
    await snap("river");
    await tap("action-raise");
    const rail = by("wager-slider");
    await rail.waitFor();
    await wait(400);
    await snap("raise");
    const r = await rail.boundingBox();
    const x = r.x + r.width / 2;
    await page.mouse.move(x, r.y + r.height * 0.94);
    await page.mouse.down();
    await page.mouse.move(x, r.y + r.height * 0.135, { steps: 14 });
    await page.mouse.up();
    const amount = () => by("action-wager").innerText();
    row.drag = await amount();
    await tap("wager-preset-half-pot");
    row.preset = await amount();
    assert.notEqual(row.drag, row.preset);
    const outside = await by("wager-slider-dismiss").boundingBox();
    await page.mouse.click(outside.x + outside.width * 0.2, outside.y + outside.height * 0.37);
    await rail.waitFor({ state: "hidden" });
    for (const id of ["W-2", "I-3", "N-4", "D-2"]) {
      await wait(290);
      await tap("word-builder-tile-" + id);
    }
    await wait(650);
    await snap("built");
    await action();
    await stage("FINAL");
    await page.getByText("WIND", { exact: true }).first().waitFor();
    await wait(510);
    await snap("final");
    await reset();
    await action();
    await by("simple-win-continue").waitFor();
    await by("pinball-result").waitFor();
    await wait(145);
    await snap("hit");
    await wait(270);
    await snap("chase");
    await wait(1160);
    await snap("lit");
    const frames = await read();
    row.shotFrames = frames.length;
    row.sounds = await page.evaluate(() => window.contacts);
    assert.deepEqual(
      row.sounds,
      reduce
        ? []
        : [
            "bumper",
            "flipper",
            "flipper",
            "bumper",
            "bumper",
            "flipper",
            "bumper",
            "bumper",
            "bumper",
            "shot",
          ],
    );
    assert(reduce ? frames.length < 8 : frames.length > 10);
    console.log("shot", frames.length);
    await reset();
    await wait(550);
    row.afterWinFrames = (await read()).length;
    assert.equal(row.afterWinFrames, 0);
    if (!reduce) {
      // A transparent plate from the real result, for the portable 3D viewer.
      const css = await page.addStyleTag({
        content: `
        body,html,body *:has([data-testid="game-screen"]){background:transparent!important}
        [data-testid="game-screen"]{visibility:hidden!important}
      `,
      });
      await page.screenshot({ path: join(folder, "score.png"), omitBackground: true });
      await css.evaluate((e) => e.remove());
    }
    await tap("simple-win-continue");
    await by("results-deal").waitFor();
    row.result = await by("result-card-hero").getAttribute("aria-label");
    assert.match(row.result, /WIND, 22 points.*takes the pot/);
    await tap("results-deal");
    await stage("PREFLOP");
    await wait(780);
    await snap("next");
    assert.deepEqual(errors, []);
    return row;
  } catch (e) {
    console.log(
      name,
      await page.evaluate(() => document.body.innerText.slice(0, 340)),
      models,
      errors,
    );
    await snap("failure");
    throw e;
  } finally {
    await page.close();
  }
}

const scenarios = [
  ...screens,
  ...screens.flatMap((screen) =>
    ["check", "call", "bet", "raise", "all-in"].map((move) => ({
      ...screen,
      name: screen.name + "-" + move,
      move,
    })),
  ),
  { ...screens[0], name: "reduced-all-in", move: "all-in", reduce: true },
  { ...screens[0], name: "menu", menu: true },
  { ...screens[0], name: "reduced", reduce: true },
  { ...screens[1], name: "fallback", fallback: true },
  { ...screens[0], name: "direct-all-in" },
  { ...screens[0], name: "wild", wild: "spotlight" },
  { ...screens[0], name: "blank-tile", wild: "blank_tile" },
  { ...screens[1], name: "normal", normal: true },
  { name: "desktop", width: 1440, height: 900, short: true },
  { name: "compact", width: 360, height: 640, short: true },
  { name: "tablet", width: 768, height: 1024, short: true },
  { ...screens[0], name: "nogl" },
];
const browser = await launch();
const results = {};
try {
  for (const s of scenarios) {
    if (args.length && !args.includes(s.name)) continue;
    if (s.name === "nogl") {
      const noGL = await launch(["--disable-webgl"]);
      try {
        results[s.name] = await play(noGL, s);
      } finally {
        await noGL.close();
      }
    } else results[s.name] = await play(browser, s);
    console.log(s.name, results[s.name]);
  }
  if (!args.length)
    writeFileSync(join(review, "practice.json"), JSON.stringify(results, null, 2) + "\n");
} finally {
  await browser.close();
}
