// Offline integration harness for the existing Expo web export. Serve every request
// from disk or test fixtures. Leave Expo and the game controller untouched.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, join, resolve, sep } from "node:path";
import { compile, launch, model, review, root, screens, work } from "./studio.mjs";
import { cues } from "./hand.mjs";
import { exerciseWager } from "./wager.mjs";

const expo = resolve(process.env.WORD_POKER_EXPO || join(root, ".tmp/sto-1337/expo"));
const origin = "http://127.0.0.1:8137";
const fallback = process.argv.includes("--fallback");
const record = process.argv.includes("--record") && !fallback;
const user = {
  id: "practice",
  name: "Hero",
  email: "player@example.invalid",
  emailVerified: true,
  isAnonymous: false,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-02T00:00:00Z",
};
async function serve(route) {
  const url = new URL(route.request().url());
  if (
    ["cdn.jsdelivr.net", "unpkg.com"].includes(url.hostname) &&
    /\/rive(_fallback)?\.wasm$/.test(url.pathname)
  ) {
    return route.fulfill({
      path: join(root, "node_modules/@rive-app/canvas", basename(url.pathname)),
      contentType: "application/wasm",
      headers: { "Access-Control-Allow-Origin": "*" },
    });
  }
  if (url.origin !== origin) return route.abort();
  const uri = decodeURIComponent(url.pathname);
  if (uri === "/offline") return route.fulfill({ path: join(expo, "server/offline.html") });
  if (uri.startsWith("/api/")) {
    if (uri.endsWith("/get-session"))
      return route.fulfill({
        json: {
          user,
          session: {
            id: "practice",
            userId: user.id,
            token: "demo",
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
  // Asking Expo for its original fallback gives us the unmodified tabletop and felt.
  if (fallback && /tavern-table.*glb/.test(uri)) return route.abort();
  const client = join(expo, "client");
  const file = join(client, uri);
  if (file.startsWith(client + sep) && existsSync(file) && statSync(file).isFile())
    return route.fulfill({ path: file });
  return route.abort();
}

async function play(browser, { name, index, width, height }) {
  const folder = join(work, "practice", name);
  mkdirSync(folder, { recursive: true });
  const frames = [],
    starts = {},
    validation = {};
  // Chromium records screencasts at CSS size. Scale the entire page only
  // in the capture host to get 2x frames without reflowing the game.
  const zoom = record ? 2 : 1;
  const host = await browser.newPage({
    viewport: { width: width * zoom, height: height * zoom },
    deviceScaleFactor: 2 / zoom,
    serviceWorkers: "block",
    reducedMotion: fallback ? "reduce" : "no-preference",
  });
  host.setDefaultTimeout(20000);
  const errors = [];
  host.on("pageerror", (e) => errors.push(e.message.slice(0, 180)));
  await host.route("**/*", serve);
  if (record)
    await host.setContent(
      '<body style="margin:0;overflow:hidden"><iframe name="game" width="' +
        width +
        '" height="' +
        height +
        '" style="display:block;border:0;transform:scale(2);transform-origin:0 0"></iframe></body>',
    );
  const page = record ? host.frame({ name: "game" }) : host;
  const by = (id) => page.getByTestId(id).first();
  const snap = (key) => host.screenshot({ path: join(folder, key + ".png") });
  const turn = () => page.getByText("YOUR TURN", { exact: true }).first().waitFor();
  async function tap(id) {
    await by(id).waitFor();
    const [x, y] = await by(id).evaluate((el) => {
      const r = el.getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2];
    });
    await host.mouse.click(zoom * x, zoom * y, { delay: 55 });
    await host.mouse.move(2, 2);
  }
  async function geometry() {
    return page.evaluate(() => {
      const nodes = [
        "felt-blinds",
        "pot-total",
        "action-check-call",
        "word-builder",
        "wager-slider",
        "wager-preset-half-pot",
      ];
      function read() {
        return Object.fromEntries(
          nodes.flatMap((key) => {
            const el = document.querySelector('[data-testid="' + key + '"]');
            if (!el) return [];
            const { x, y, width, height } = el.getBoundingClientRect();
            return [[key, [x, y, width, height]]];
          }),
        );
      }
      // The game's pot grows between bets and recentres the Blinds text.
      // Compare the exact same frame with the canvas on and off.
      const canvas = document.getElementById("regular-live");
      const boxes = read();
      if (canvas) {
        canvas.hidden = true;
        const hidden = read();
        canvas.hidden = false;
        if (JSON.stringify(boxes) !== JSON.stringify(hidden))
          throw Error("Adding the skin moved the HUD");
      }
      return boxes;
    });
  }
  try {
    await page.goto(origin + "/offline?seed=262&hold=120000&carry=1");
    await by("felt-blinds").waitFor();
    await page.evaluate(() => document.fonts.ready);
    await turn();
    if (fallback) {
      await by("table-scene-failed").waitFor();
      await by("tabletop-backdrop").waitFor();
      await page.waitForTimeout(1200);
      await page.addStyleTag({
        content:
          '[data-testid="game-screen"]{visibility:hidden!important}[data-testid^="table-scene-"]{visibility:visible!important}',
      });
      await page.screenshot({ path: join(work, name + "-original.png") });
      return;
    }
    await by("table-scene-ready").waitFor();
    await page.waitForTimeout(1000);
    const before = await geometry();
    await page.addScriptTag({ content: await compile("scene.js") });
    await page.evaluate(
      async ({ data, index }) => {
        const screen = document.querySelector('[data-testid="game-screen"]');
        for (let n = screen; n; n = n.parentElement)
          n.style.setProperty("background", "transparent", "important");
        document.querySelector('[data-testid^="table-scene-"]').style.visibility = "hidden";
        const canvas = document.createElement("canvas");
        canvas.id = "regular-live";
        canvas.style.cssText =
          "position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:-1";
        document.body.prepend(canvas);
        const scene = await Regular.mount(
          canvas,
          Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0)).buffer,
          index,
        );
        let hand = 0,
          win = 0,
          start = performance.now();
        let idleFrame,
          previous = 0;
        function idle(now) {
          if (hand === 0 || hand >= 6.6) return;
          if (now - previous > 32) {
            scene.draw((now - start) / 1000, win, 0, hand);
            previous = now;
          }
          idleFrame = requestAnimationFrame(idle);
        }
        window.act = (target, toast = false) => {
          cancelAnimationFrame(idleFrame);
          const from = hand;
          const duration = toast ? 1.65 : target - from;
          let begin;
          return new Promise((resolve) => {
            function tick(now) {
              begin ??= now;
              const t = Math.min(duration, Math.max(0, (now - begin) / 1000));
              hand = Math.min(target, from + t);
              if (toast) win = t;
              scene.draw((now - start) / 1000, win, 0, hand);
              if (t < duration) requestAnimationFrame(tick);
              else {
                idleFrame = requestAnimationFrame(idle);
                resolve(performance.timeOrigin + begin);
              }
            }
            requestAnimationFrame(tick);
          });
        };
        await window.act(0);
      },
      { data: readFileSync(model, "base64"), index },
    );
    assert.deepEqual(await geometry(), before);
    assert.ok(before["action-check-call"] && before["felt-blinds"]);
    if (record) {
      await host.screencast.start({
        size: { width: width * 2, height: height * 2 },
        quality: 98,
        fps: 60,
        onFrame: ({ data, timestamp }) => {
          writeFileSync(join(folder, frames.length + ".jpg"), data);
          frames.push(timestamp);
        },
      });
    }
    async function step(key, target) {
      await geometry();
      starts[key] = await page.evaluate((args) => window.act(...args), [target, key === "win"]);
      const after = await geometry();
      assert.ok(after["felt-blinds"]);
      validation[key] = { pot: await by("pot-total").innerText(), hud: after };
      console.log(name, key, validation[key].pot, frames.length);
    }
    for (const { phase, hand } of cues.slice(0, 4)) {
      await page
        .getByText(new RegExp("^" + phase.toUpperCase() + "( [1-5]/5)?$"))
        .first()
        .waitFor();
      // Wait for the game to finish dealing the flop onto the table
      // and into the rack before introducing another moving object.
      if (phase === "flop") {
        const reveal = Date.now();
        await turn();
        validation.serve = {
          trigger: "First player turn on the flop",
          dealMs: Date.now() - reveal,
        };
        assert.ok(await by("community-slot-2").isVisible());
      }
      await step(phase, hand);
      await turn();
      await page.waitForTimeout(phase === "preflop" ? 1300 : 600);
      await snap(phase);
      if (phase !== "river") await tap("action-check-call");
    }
    // Opening a wager is a UI change only. Let the existing GLB clock run.
    starts.raise = await page.evaluate(() => performance.timeOrigin + performance.now());
    await tap("action-raise");
    await by("wager-slider").waitFor();
    await page.waitForTimeout(420);
    await snap("raise");
    validation.raise = { pot: await by("pot-total").innerText(), hud: await geometry() };
    validation.raise.interaction = await exerciseWager(host, page, true);
    starts.closed = await page.evaluate(() => performance.timeOrigin + performance.now());
    console.log(name, "raise", validation.raise.interaction, frames.length);
    for (const tile of ["W-2", "I-3", "N-4", "D-2"]) {
      await page.waitForTimeout(370);
      await tap("word-builder-tile-" + tile);
    }
    await page.waitForTimeout(600);
    await tap("action-check-call");
    await page.getByText("FINAL STAGE", { exact: true }).first().waitFor();
    await step("final", 6.6);
    await page.getByText("WIND", { exact: true }).first().waitFor();
    await page.waitForTimeout(720);
    await snap("final");
    // Let the toast finish before the payout animation covers the screen.
    const hold = await page.addStyleTag({
      content: '[data-testid="simple-win-overlay"]{visibility:hidden!important}',
    });
    await tap("action-check-call");
    await by("simple-win-continue").waitFor({ state: "attached" });
    await step("win", 6.6);
    await snap("win");
    await hold.evaluate((node) => node.remove());
    await by("simple-win-continue").waitFor();
    await page.waitForTimeout(1600);
    await snap("payout");
    if (record) {
      await host.screencast.stop();
      writeFileSync(join(folder, "take.json"), JSON.stringify({ frames, starts }));
    }
    await tap("simple-win-continue");
    await by("results-deal").waitFor();
    const winner = await by("result-card-hero").getAttribute("aria-label");
    assert.ok(winner.includes("takes the pot"));
    assert.deepEqual(errors, []);
    console.log(name, winner);
    return { winner, unchangedOnMount: before, streets: validation };
  } catch (e) {
    console.error(errors, (await page.locator("body").innerText()).slice(0, 330));
    await snap("failure");
    throw e;
  } finally {
    await host.close();
  }
}

const browser = await launch();
const report = {};
try {
  for (const screen of screens) {
    if (process.argv.includes("--" + screens[1 - screen.index].name)) continue;
    report[screen.name] = await play(browser, screen);
  }
  if (!fallback && report.portrait && report.landscape) {
    writeFileSync(join(review, "practice.json"), JSON.stringify(report, null, 2) + "\n");
  }
} finally {
  await browser.close();
}
