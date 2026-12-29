// Drive the shipped Expo practice screen. The test never advances a game or
// an animation clock directly. Every transition follows a normal player action.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { firefox, webkit } from "playwright";
import { launch, here, review } from "./studio.mjs";
import { exerciseWager } from "./wager.mjs";

const file = process.env.WORD_POKER_PLAYABLE || join(here, "practice.html");
const url = pathToFileURL(file).href;
const report = { sha256: createHash("sha256").update(readFileSync(file)).digest("hex"), tests: {} };

async function play(browser, { name, tall = false, full = false, cpu = false, reduce = false }) {
  const viewport = tall ? { width: 390, height: 844 } : { width: 1440, height: 900 };
  const page = await browser.newPage({
    viewport,
    deviceScaleFactor: 1,
    offline: true,
    reducedMotion: reduce ? "reduce" : "no-preference",
  });
  page.setDefaultTimeout(17000);
  const errors = [];
  const row = { browser: browser.version(), viewport, checks: [] };
  try {
    page.on("pageerror", (e) => errors.push(e.message.slice(0, 250)));
    page.on("console", (m) => {
      if (m.type() === "error" || /blocked|not in archive|The original table is active/.test(m.text()))
        errors.push(m.text().slice(0, 205));
    });
    page.on("request", (r) => {
      if (/^https?:/.test(r.url())) errors.push(r.url().slice(0, 125));
    });
    await page.addInitScript(() => {
      window.jugFX = [];
      if (!window.AudioBufferSourceNode) return;
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        const c = document.getElementById("regular-live");
        if (c) window.jugFX.push([this.buffer?.duration, +c.dataset.hand, +c.dataset.win]);
        return start.apply(this, args);
      };
    });
    await page.goto(url);
    const loaded = () =>
      page.waitForFunction(() => {
        const doc = document.getElementById("table").contentDocument;
        return (
          doc?.querySelector('[data-testid="phase-capsule"]')?.textContent.includes("PREFLOP") &&
          doc.querySelector('[data-testid="action-check-call"]') &&
          document.getElementById("message").hidden
        );
      });
    await loaded();
    const t = page.frames()[1];
    const by = (id) => t.getByTestId(id).first();
    const hero = () => t.getByText("YOUR TURN", { exact: true }).first().waitFor();
    const tap = async (id) => {
      await by(id).click();
      await page.waitForTimeout(90);
    };
    const action = () => tap("action-check-call");
    const stage = async (key, v) => {
      await t.waitForFunction(
        (k) =>
          document
            .querySelector('[data-testid="phase-capsule"]')
            ?.textContent.toUpperCase()
            .startsWith(k),
        key,
      );
      if (cpu) {
        await by("tabletop-backdrop").waitFor();
        assert.equal(await t.locator("#regular-live:visible").count(), 0);
      } else {
        await t.waitForFunction(
          (value) => Number(document.getElementById("regular-live")?.dataset.hand) === value,
          v,
        );
      }
      row.checks.push(key);
    };
    const fx = () => t.evaluate(() => window.jugFX);
    await hero();
    await stage("PREFLOP", 0);
    await page.waitForTimeout(330);
    await action();
    await stage("FLOP", 1.2);
    await hero();
    const enabled = await t.evaluate(() => !!window.AudioContext);
    assert.equal(await page.locator("#sound").isVisible(), enabled);
    if (!full) {
      if (cpu || reduce) assert.equal((await fx()).length, 0);
      if (reduce) row.checks.push("reduced motion");
      if (cpu) row.checks.push("2D table and software rack");
      if (enabled) await page.locator("#sound").click();
      await page.locator("#again").click();
      await loaded();
      if (enabled) assert.equal(await page.getAttribute("#sound", "aria-pressed"), "false");
      row.checks.push("restart");
      await by("hud-leave-button").click();
      await page.locator("#deal").click();
      await loaded();
      await by("action-check-call").waitFor();
      row.checks.push("leave and deal again");
    } else {
      const turn = async (wide) => {
        await page.locator("#rotate").click();
        await t.waitForFunction((w) => innerWidth > innerHeight === w, wide);
        await page.waitForTimeout(440);
        assert.equal(await t.locator("#regular-live").getAttribute("data-hand"), "1.2000");
      };
      await turn(tall);
      await turn(!tall);
      assert.equal((await fx()).length, 1);
      row.checks.push("rotate twice without replay");
      await action();
      await stage("TURN", 3);
      await hero();
      await action();
      await stage("RIVER", 4.8);
      await hero();
      const pose = () =>
        t.locator("#regular-live").evaluate((el) => [el.dataset.hand, el.dataset.mode, el.dataset.win]);
      const before = await pose();
      await tap("action-raise");
      await by("wager-slider").waitFor();
      assert.deepEqual(await pose(), before);
      row.wager = await exerciseWager(page, t);
      assert.deepEqual(await pose(), before);
      row.checks.push("wager drag, preset and dismissal with fixed jug");
      for (const tile of ["W-2", "I-3", "N-4", "D-2"]) {
        await page.waitForTimeout(290);
        await tap("word-builder-tile-" + tile);
      }
      await page.waitForTimeout(600);
      await action();
      await stage("FINAL", 6.6);
      await t.getByText("WIND", { exact: true }).first().waitFor();
      await page.waitForTimeout(500);
      await action();
      await by("simple-win-continue").waitFor({ state: "attached" });
      await t.waitForFunction(() => +document.getElementById("regular-live").dataset.win >= 1.64);
      await tap("simple-win-continue");
      await by("results-deal").waitFor();
      const winner = await by("result-card-hero").getAttribute("aria-label");
      assert.match(winner, /takes the pot/);
      row.result = winner;
      row.checks.push("toast and payout");
      const samples = await fx();
      assert.deepEqual(
        samples.map((v) => +v[0].toFixed(2)),
        [0.81, 0.28, 0.55, 0.28, 0.55, 0.28, 0.55, 0.55],
      );
      const times = [0.45, 1.74, 2.55, 3.54, 4.35, 5.34, 6.15, 0.7];
      samples.forEach((v, i) =>
        assert(Math.abs(v[i === 7 ? 2 : 1] - times[i]) < 0.056, JSON.stringify(samples)),
      );
      row.checks.push("five hits and three drinks in sync");
      await tap("results-deal");
      await stage("PREFLOP", 0);
      await page.waitForTimeout(420);
      assert.equal(await t.locator("#regular-live").getAttribute("data-win"), "0.0000");
      row.checks.push("clear next deal");
    }
    assert.deepEqual(errors, []);
    row.checks.push("no HTTP or page errors");
    report.tests[name] = row;
    console.log(name, "passed", row.result || "");
  } catch (error) {
    if (errors.length) console.error(errors.slice(0, 4));
    throw error;
  } finally {
    await page.close();
  }
}
const tests = [
  { name: "landscape", full: true },
  { name: "portrait", tall: true, full: true },
  { name: "reduced", reduce: true },
  { name: "fallback", cpu: true },
  { name: "webkit" },
  { name: "firefox" },
];
for (const test of tests) {
  if (process.argv.length > 2 && !process.argv.includes("--" + test.name)) continue;
  const browser = await (test.name === "webkit"
    ? webkit.launch()
    : test.name === "firefox"
      ? firefox.launch({ executablePath: process.env.PLAYWRIGHT_FIREFOX_EXECUTABLE })
      : launch(test.cpu ? ["--disable-webgl"] : []));
  try {
    await play(browser, test);
  } finally {
    await browser.close();
  }
}
if (process.argv.length === 2)
  writeFileSync(join(review, "play-tests.json"), JSON.stringify(report, null, 2) + "\n");
