import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { webkit } from "playwright";
import { launch } from "../../hologram-table/source/pack.mjs";

const url = new URL("../index.html", import.meta.url);
const out = resolve(dirname(fileURLToPath(url)), "../../../.tmp/sto-1344");
mkdirSync(out, { recursive: true });

async function test(browser, name, reducedMotion, fallback = false) {
  const page = await browser.newPage({ viewport: { width: 1336, height: 820 }, reducedMotion });
  const issues = [];
  page.on("pageerror", e => issues.push(e.message));
  await page.route(/^https?:/, r => { issues.push(r.request().url()); return r.abort(); });
  await page.goto(url.href);
  await page.waitForSelector("main[data-ready]");
  assert.equal(await page.locator("main").getAttribute("data-ready"), fallback ? "still" : "live");
  const button = id => page.locator("#"+id);
  const shot = async label => {
    const { w, h } = await page.evaluate(() => ({
      w: document.documentElement.scrollWidth - innerWidth,
      h: document.documentElement.scrollHeight - innerHeight,
    }));
    assert.ok(w <= 1 && h <= 1, JSON.stringify({ label, w, h }));
    await page.screenshot({ path: resolve(out, name+"-"+label+".png") });
  };
  if (!fallback) {
    if (reducedMotion !== "reduce") {
      const initial = await button("stage").screenshot();
      await page.waitForTimeout(480);
      assert.ok(!initial.equals(await button("stage").screenshot()));
      await button("pause").click();
    }
    assert.equal(await button("pause").textContent().then(s => s.trim()), "Play");
    const paused = await button("stage").screenshot();
    await page.waitForTimeout(400);
    assert.ok(paused.equals(await button("stage").screenshot()));
    await button("shuffle").click();
    assert.ok(!paused.equals(await button("stage").screenshot()));
  }
  await shot("desktop");
  await button("rotate").click();
  const portrait = await button("stage").boundingBox();
  assert.ok(portrait.height > 2*portrait.width);
  await button("hud").selectOption("river");
  await button("bloom").click();
  for (const [width, height] of [[390,844],[320,568],[844,390]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(180);
    await shot(String(width));
  }
  await button("stage").click();
  assert.equal(await button("rotate").isVisible(), false);
  const full = await button("stage").boundingBox();
  assert.ok(full.height >= 389 && full.width > 830);
  await page.keyboard.press("Escape");
  assert.equal(await button("rotate").isVisible(), true);
  assert.deepEqual(issues, []);
  await page.close();
  console.log(name, "passed");
}

for (const [name, open] of [["chromium", launch], ["webkit", () => webkit.launch()]]) {
  const browser = await open();
  try {
    await test(browser, name, "no-preference");
    await test(browser, name+"-reduced", "reduce");
    const page = await browser.newPage();
    await page.goto(url.href + "?proof");
    await page.waitForSelector('main[data-ready="live"]');
    const peak = await page.evaluate(() => {
      let calls = 0;
      let triangles = 0;
      for (const wide of [false, true]) {
        for (const time of [0, 1.5, 3, 8, 14, 19]) {
          for (const raising of [false, true]) {
            const stats = window.proof.draw(wide, time, Math.min(time, 1.7), raising);
            calls = Math.max(calls, stats.calls);
            triangles = Math.max(triangles, stats.triangles);
          }
        }
      }
      return { calls, triangles };
    });
    assert.ok(peak.calls <= 20 && peak.triangles <= 40000);
    console.log(name, "peak", peak);
    await page.close();
  } finally {
    await browser.close();
  }
}
const fallback = await launch(["--disable-webgl"]);
try {
  await test(fallback, "fallback", "no-preference", true);
} finally {
  await fallback.close();
}
