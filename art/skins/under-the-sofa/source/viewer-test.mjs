import { atRest, begin, cues, duration, finish, pose } from "./hand.mjs";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { webkit } from "playwright";
import { PNG } from "pngjs";
import { launch, hands, here, preview, screens, scratch } from "./pack.mjs";

mkdirSync(scratch, { recursive: true });
mkdirSync(join(here, "review"), { recursive: true });
const result = {
  environment:
    "Desktop Playwright. Cadence counts WebGL clears between successive render calls. No physical device.",
};
result.results = {};
for (const cue of cues) {
  assert.equal(pose(begin(cue)), cue.from);
  assert.equal(pose(finish(cue)), cue.to);
}
const states = [...hands, "xp", "wild"];
async function loadScene(
  browser,
  { width, height },
  { reduced = false, mobile = false, mode = "live", name = "default", direct = false } = {},
) {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: 2,
    isMobile: mobile,
    hasTouch: mobile,
    offline: true,
    reducedMotion: reduced ? "reduce" : "no-preference",
  });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (m) => {
    if (/error|warning/.test(m.type())) console.log("Browser", m.text().slice(0, 170));
  });
  await page.route(/^https?:/, (r) => {
    errors.push(r.request().url());
    return r.abort();
  });
  await page.addInitScript(() => {
    window.renderTimes = [];
    if (!window.WebGL2RenderingContext) return;
    const proto = WebGL2RenderingContext.prototype;
    const original = proto.clear;
    proto.clear = function (...args) {
      window.renderTimes.push({ at: performance.now(), screen: document.getElementById("street").value });
      return original.apply(this, args);
    };
  });
  await page.goto(
    pathToFileURL(direct ? join(here, direct === "review" ? "review.html" : "results.html") : preview).href,
  );
  await page.locator("main[data-ready]").waitFor();
  const actual = await page.locator("main").getAttribute("data-ready");
  console.log("LOADED", name, actual, await page.locator("#meter").textContent());
  if (mode) assert.equal(actual, mode);
  if (direct) await page.locator("#score[data-ready]").waitFor();
  else await page.locator("#ui").evaluate((img) => img.decode());
  const stable = async () => {
    await page.waitForTimeout(180);
    const n = await page.evaluate(() => renderTimes.length);
    await page.waitForTimeout(340);
    assert.equal(await page.evaluate(() => renderTimes.length), n);
  };
  const verify = async () => {
    assert.deepEqual(errors, []);
    await page.close();
  };
  const panel = async () =>
    page.evaluate(() => {
      const q = (id) => document.getElementById(id);
      return {
        pct: +q("time").value,
        text: q("win").innerText,
        quiet: q("reduced").getAttribute("aria-checked") === "true",
        wide: document.querySelector("main").classList.contains("wide"),
        show: !q("ui").hidden,
        key: q("ui").dataset.key,
        disabled: q("time").disabled,
        poster: !q("poster").hidden,
        target: q("stage").getBoundingClientRect().toJSON(),
      };
    });
  return { page, panel, stable, verify, actual };
}

async function controls(browser) {
  const { page, panel, stable, verify } = await loadScene(
    browser,
    { width: 1280, height: 800 },
    { name: "desktop" },
  );
  assert.equal((await panel()).pct, 1000);
  await page.click("#reduced");
  for (const side of ["tall", "wide"]) {
    await page.click("#" + side);
    for (const phase of states) {
      await page.selectOption("#street", phase);
      await page.locator("#ui").evaluate((img) => img.decode());
      const value = await panel();
      assert.equal(value.show, true);
      assert.equal(value.key, (side === "wide" ? "landscape-" : "portrait-") + phase);
      assert.equal(value.pct, Math.round((1000 * atRest(phase)) / duration));
    }
  }
  await page.click("#reduced");
  await page.selectOption("#street", "raise");
  await page.click("#reset");
  await page.waitForTimeout(250);
  assert.equal((await panel()).key, "landscape-final");
  await page.click("#win");
  const mid = (await panel()).pct;
  assert.ok(mid > 0 && mid < 1000);
  await stable();
  assert.equal((await panel()).pct, mid);
  await page.click("#win");
  await page.waitForFunction(() => document.getElementById("win").innerText === "Play hand");
  assert.ok((await panel()).pct > 900);
  await page.click("#reset");
  await page.click("#time", { position: { x: 35, y: 16 } });
  const scrub = (await panel()).pct;
  assert.ok(scrub > 0 && scrub < 1000);
  await page.click("#hud");
  assert.equal((await panel()).show, false);
  await page.keyboard.press("g");
  assert.equal((await panel()).show, true);
  await page.keyboard.press("r");
  assert.equal((await panel()).wide, false);
  assert.equal((await panel()).pct, scrub);
  await stable();
  await page.click("#pause");
  await page.waitForTimeout(160);
  assert.ok((await panel()).pct > scrub);
  await page.click("#pause");
  await stable();
  await page.click("#reset");
  await page.click("#bunny");
  await page.waitForTimeout(200);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForFunction(() => document.getElementById("time").disabled);
  await stable();
  assert.equal((await panel()).pct, 1000);
  assert.equal(await page.locator("#reduced").isDisabled(), true);
  await page.click("#reset");
  assert.equal((await panel()).key, "portrait-river");
  await page.click("#bunny");
  assert.equal((await panel()).pct, 1000);
  await stable();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.waitForFunction(() => !document.getElementById("time").disabled);
  await page.click("#reduced");
  assert.ok((await panel()).quiet);
  await page.click("#expand");
  await page.keyboard.press("Escape");
  await page.locator("#reduced").waitFor();
  await page.click("#reduced");
  await page.click("#win");
  await page.waitForTimeout(160);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await stable();
  const frozen = (await panel()).pct;
  await page.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForTimeout(180);
  assert.ok((await panel()).pct > frozen);
  await page.click("#hud");
  await page.selectOption("#street", "flop");
  assert.equal((await panel()).show, false);
  await page.click("#shortcut");
  await page.waitForSelector("#score[data-ready]");
  await page.click("#shortcut");
  await page.waitForFunction(() =>
    resultScroll.scrollTop + resultScroll.clientHeight === resultScroll.scrollHeight
  );
  assert.equal(await page.innerText("#shortcut"), "Scores");
  await page.click("#shortcut");
  await page.waitForFunction(() => resultScroll.scrollTop === 0);
  assert.equal(await page.innerText("#shortcut"), "Review");
  await page.click("#resultBack");
  for (const [width, height] of [
    [1280, 900],
    [980, 720],
    [768, 680],
    [750, 547],
    [960, 530],
    [390, 844],
    [320, 568],
    [568, 320],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(80);
    const clipped = await page.evaluate(() =>
      [...["stage", "win", "shortcut", "street", "meter", "show"]].filter((id) => {
        const el = document.getElementById(id);
        const b = el.getBoundingClientRect();
        return (
          b.y < -0.25 ||
          b.right > innerWidth + 0.25 ||
          b.bottom > innerHeight + 0.25 ||
          !b.width ||
          el.scrollWidth > el.clientWidth + 1
        );
      }),
    );
    assert.deepEqual(clipped, [], width + " × " + height);
  }
  await verify();
  console.log(
    "PASS",
    states.length * 2,
    "captured views, replay/pause/seek, keyboard, OS change, simulated visibility",
  );
}

async function checkDeck(page, path, wide, win = true) {
  // A WebGL context can report successful draws while WebKit presents a blank layer after resizing.
  // Read the actual Q, card back and marble. The vacuum should disappear for the next hand.
  const { width, height, data } = PNG.sync.read(await page.screenshot({ path }));
  assert.deepEqual([width, height], wide ? [1688, 780] : [780, 1688]);
  const count = (x, y, w, h, test) => {
    let matches = 0;
    for (let j = y; j < y + h; j++)
      for (let i = x; i < x + w; i++) {
        const k = 8 * (width * j + i);
        if (test(data[k], data[k + 1], data[k + 2])) matches++;
      }
    return matches;
  };
  const gold = (r, g, b) => r > 199 && g > 99 && b < 173;
  const violet = (r, g, b) => b > 76 && b > r * 1.15 && r > g * 1.45;
  const seafoam = (r, g, b) => b > 115 && g > r + 16 && b > r + 8;
  const regions = wide
    ? [[52, 195, 105, 88], [237, 116, 315, 140], [613, 115, 74, 68], [669, 12, 95, 95]]
    : [[4, 373, 78, 77], [99, 243, 185, 252], [313, 375, 65, 70], [319, 204, 69, 70]];
  const values = [gold, violet, seafoam].map((test, i) => count(...regions[i], test));
  assert.ok(values.every((n) => n > 340), "Missing Q, violet card or marble " + values);
  const vacuum = count(...regions[3], seafoam);
  assert.ok(win ? vacuum > 340 : vacuum === 0, "Unexpected vacuum coverage " + vacuum);
}

async function mobile(browser, name, mode = "live") {
  const { page, panel, stable, verify, actual } = await loadScene(browser, screens[0], {
    mobile: true,
    reduced: true,
    name,
    mode,
  });
  await stable();
  const inState = await panel();
  assert.ok(inState.quiet && inState.disabled);
  for (const screen of ["preflop", "flop", "turn", "river", "final"]) {
    await page.tap("#win");
    assert.equal((await panel()).key, "portrait-" + screen);
    const expected = screen === "final" ? "portrait-219" : "portrait-1";
    assert.equal(await page.getAttribute("#poster", "data-pose"), expected);
    await page.locator("#poster").evaluate((img) => img.decode());
  }
  assert.equal(await page.evaluate(() => renderTimes.length), 0, "Reduced motion submitted WebGL frames");
  await page.tap("#bunny");
  assert.equal((await panel()).key, "portrait-river");
  for (const view of ["portrait", "landscape"]) {
    if (view === "landscape") await page.tap("#rotate");
    await page.tap("#wager");
    assert.equal((await panel()).key, view + "-raise");
    if (mode === "still") await page.locator("#poster").evaluate((img) => img.decode());
    await page.tap("#wager");
    assert.equal((await panel()).key, view + "-river");
    await page.selectOption("#street", "xp");
    assert.equal((await panel()).key, view + "-xp");
    assert.ok((await panel()).poster);
    assert.equal(await page.getAttribute("#poster", "data-pose"), view + "-219");
    await page.locator("#poster").evaluate((img) => img.decode());
    for (const choice of ["next", "sit"]) {
      if (choice === "next") await page.tap("#advance");
      else await page.selectOption("#street", "loss");
      await page.waitForSelector(`#score[data-ready="${view}-loss"]`);
      if (choice === "sit") await page.tap("#sitOut");
      await page.tap("#resultDeal");
      const hand = await panel();
      assert.equal(hand.key, view + "-" + choice + "-loss");
      assert.equal(hand.pct, 0);
      assert.ok(hand.poster);
      assert.equal(await page.getAttribute("#poster", "data-pose"), view + (choice === "sit" ? "-sit" : "-1"));
      await page.locator("#poster").evaluate((img) => img.decode());
    }
    await page.selectOption("#street", "river");
  }
  await page.tap("#rotate");
  await page.tap("#lilac");
  assert.equal((await panel()).pct, 1000);
  await stable();
  await page.tap("#eyeToggle");
  assert.equal((await panel()).show, false);
  await page.tap("#zoom");
  assert.equal((await panel()).target.height, 844);
  await checkDeck(page, join(scratch, name + "-full.png"), false);
  await page.tap("#stage", { position: { x: 305, y: 420 } });
  await page.tap("#rotate");
  assert.equal((await panel()).wide, true);
  await page.tap("#rotate");
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForFunction(() => document.querySelector("main").classList.contains("wide"));
  await page.tap("#eyeToggle");
  await page.selectOption("#street", "wild");
  await page.tap("#win");
  await stable();
  await page.tap("#zoom");
  assert.equal((await panel()).target.width, 844);
  await checkDeck(page, join(scratch, name + "-wide.png"), true);
  assert.ok((await panel()).poster);
  if (actual === "live") {
    // Check actual composited WebGL pixels after a rotation in both directions.
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.waitForFunction(() => document.getElementById("poster").hidden);
    await stable();
    await checkDeck(page, join(scratch, name + "-wide-live.png"), true);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => !document.querySelector("main").classList.contains("wide"));
    await stable();
    await checkDeck(page, join(scratch, name + "-portrait-live.png"), false);
    if (name === "chromium") {
      await page.locator("#stage > canvas").evaluate((canvas) =>
        canvas.getContext("webgl2").getExtension("WEBGL_lose_context").loseContext()
      );
      await page.locator("#poster").waitFor();
      await page.locator("#poster").evaluate((img) => img.decode());
      await checkDeck(page, join(scratch, name + "-after-loss.png"), false);
      assert.ok((await panel()).quiet);
      result.contextLossStill = true;
    }
  }
  await verify();
  console.log("PASS", name, actual, "quiet, tap, full-size, change orientation");
  return actual;
}

async function resultsFlow(browser, name, mode = "live") {
  const reduced = name !== "chromium";
  const { page, verify, stable, panel } = await loadScene(browser, screens[0], {
    mobile: true,
    reduced,
    mode,
    direct: true,
    name: name + " · results",
  });
  const stage = page.locator("#stage");
  const region = page.locator("#resultScroll");
  const ready = async (key) => {
    await page.locator('#score[data-ready="' + key + '"]').waitFor();
    if (reduced) assert.equal((await panel()).pct, 1000);
    await page.waitForFunction(() => document.getElementById("time").value === "1000");
    await page.waitForTimeout(100);
  };
  const positions = async () => region.evaluate((el) => [el.scrollTop, el.scrollHeight, el.clientHeight]);
  async function jumpBetweenSections(top, bottom) {
    for (const [target, label] of [[bottom, "Scores"], [top, "Review"]]) {
      await page.tap("#reviewJump");
      await page.waitForFunction(
        ([target, label]) => document.getElementById("resultScroll").scrollTop === target &&
          document.querySelector("#reviewJump span").textContent === label,
        [target, label],
      );
      assert.equal(await page.innerText("#reviewJump"), label);
      assert.equal(await page.innerText("#shortcut"), label);
    }
  }
  const entrance = {};
  async function checkEntrance(layout) {
    if (reduced) {
      assert.equal(await page.isDisabled("#reset"), true);
      assert.equal(await page.isEnabled("#resultDeal"), true);
      return;
    }
    entrance[layout] = await page.evaluate(async () => {
      const bar = document.getElementById("time");
      const deal = document.getElementById("resultDeal");
      const ticks = [];
      const start = renderTimes.length;
      bar.value = "375";
      bar.dispatchEvent(new Event("input"));
      if (!deal.disabled) throw Error("Deal active during the entrance");
      document.getElementById("reset").click();
      let prev = -1;
      const limit = performance.now() + 5000;
      while (performance.now() < limit) {
        const t = await new Promise(requestAnimationFrame);
        if (+bar.value !== prev) ticks.push(t);
        prev = +bar.value;
        if (prev === 1000 && !deal.disabled) break;
      }
      if (prev !== 1000 || deal.disabled) throw Error("Results did not settle");
      const elapsed = ticks.at(-1) - ticks[0];
      return {
        changes: ticks.length,
        elapsedMs: Math.round(elapsed),
        observedHz: +(((ticks.length - 1) * 1000) / elapsed).toFixed(1),
        tableRedraws: renderTimes.length - start,
      };
    });
    assert.equal(entrance[layout].tableRedraws, 0);
    assert.ok(entrance[layout].changes > 2);
  }
  await ready("portrait-results");
  await checkEntrance("portrait");
  await stable();
  await stage.screenshot({ path: join(scratch, name + "-results.png") });
  assert.deepEqual(await positions(), [0, 994, 798]);
  await jumpBetweenSections(0, 196);
  if (name === "chromium") {
    // Fling the scores, then compare during the inertial scroll with a single tap.
    const cdp = await page.context().newCDPSession(page);
    const box = await region.boundingBox();
    const touch = (type, y) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: y === undefined ? [] : [{ x: box.x + box.width / 2, y: box.y + y * box.height }],
      });
    await touch("touchStart", 0.75);
    for (let i = 1; i <= 10; i++) await touch("touchMove", 0.75 - i * 0.05);
    await touch("touchEnd");
    await page.waitForFunction(() => document.getElementById("resultScroll").scrollTop > 65);
    await page.tap("#win");
    assert.equal((await panel()).text, "Show sofa");
    await page.tap("#win");
    assert.equal((await panel()).text, "Show original");
    await cdp.detach();
    await region.evaluate((el) => (el.scrollTop = 0));
  }
  await page.tap("#eyeToggle");
  assert.equal(await page.isVisible("#resultDeal"), false);
  await page.tap("#eyeToggle");
  await page.tap("#resultBack");
  assert.equal((await panel()).key, "portrait-river");
  await page.selectOption("#street", "final");
  await page.tap("#advance");
  assert.equal((await panel()).key, "portrait-payout");
  await page.tap("#advance");
  await ready("portrait-results");
  await page.tap("#resultDeal");
  assert.equal((await panel()).key, "portrait-next");
  await page.selectOption("#street", "xp");
  await page.tap("#advance");
  await ready("portrait-loss");
  assert.match(await page.getAttribute("#resultSheet", "aria-label"), /side pot \$960 to jay/i);
  await page.setViewportSize({ width: 844, height: 390 });
  await ready("landscape-loss");
  assert.deepEqual(await positions(), [14, 581, 344]);
  await jumpBetweenSections(14, 237);
  await page.screenshot({ path: join(scratch, name + "-results-wide.png") });
  await region.evaluate((el) => (el.scrollTop = 128));
  await page.tap("#win");
  assert.equal((await panel()).text, "Show sofa");
  assert.deepEqual(await positions(), [128, 807, 344]);
  await page.tap("#win");
  await page.tap("#zoom");
  assert.deepEqual(await positions(), [128, 581, 344]);
  const before = await page.locator("#resultBack").boundingBox();
  await region.evaluate((el) => (el.scrollTop = el.scrollHeight));
  assert.deepEqual(await positions(), [237, 581, 344]);
  assert.deepEqual(await page.locator("#resultBack").boundingBox(), before);
  await page.screenshot({ path: join(scratch, name + "-results-rating.png") });
  await region.evaluate((el) => (el.scrollTop = 128));
  await page.tap("#resultDeal");
  assert.equal((await panel()).key, "landscape-next-loss");
  await page.locator("#ui").evaluate((img) => img.decode());
  await checkDeck(page, join(scratch, name + "-next-deal.png"), true, false);
  await page.keyboard.press("Escape");
  await page.selectOption("#street", "results");
  await ready("landscape-results");
  await checkEntrance("landscape");
  assert.deepEqual(await positions(), [14, 581, 344]);
  await region.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await page.tap("#resultMenu");
  assert.equal((await panel()).key, "landscape-river");
  await verify();
  result.results[name] = {
    winAndLoss: true,
    originalAtSameOffset: true,
    reviewAndScoresJump: true,
    nextDeal: true,
    fixedHeader: true,
    reduced,
    entrance,
  };
  console.log("PASS", name, "results, two outcomes, rotate, scroll, compare, deal");
  await feedback(browser, name, mode);
}

async function feedback(browser, name, mode) {
  const { page, verify, panel, stable } = await loadScene(browser, screens[0], {
    mobile: true,
    reduced: name !== "chromium",
    mode,
    direct: "review",
    name: name + " · rating",
  });
  // Examine the real Web Animations timeline. Text should never appear under a moving control.
  async function inspectExpansion(layout) {
    if (name !== "chromium") return;
    const gap = await page.evaluate(() => {
      const get = (id) => document.getElementById(id);
      const tracks = () =>
        get("resultContent")
          .getAnimations({ subtree: true })
          .filter((a) => a.id === "review-toggle");
      get("more").click();
      const opening = tracks();
      if (!opening.length) throw Error("Missing panel opening");
      for (const a of opening) a.pause();
      const scale = get("resultScroll").getBoundingClientRect().width / get("resultScroll").clientWidth;
      let count = 0,
        closest = Infinity;
      for (let tick = 0; tick <= 60; tick++) {
        for (const a of opening) a.currentTime = (tick * 250) / 60;
        const style = getComputedStyle(get("details"));
        if (style.visibility === "hidden" || +style.opacity === 0) continue;
        const tags = get("tags").getBoundingClientRect();
        const more = get("more").getBoundingClientRect();
        const gap = Math.max(more.top - tags.bottom, more.left - tags.right);
        closest = Math.min(closest, gap / scale);
        count++;
      }
      for (const a of opening) a.finish();
      get("more").click();
      for (const a of tracks()) a.finish();
      return { samples: 61, visible: count, minSpacingPt: +closest.toFixed(2) };
    });
    assert.ok(gap.visible && gap.minSpacingPt > 0, JSON.stringify(gap));
    result.results[name].expansion ||= {};
    result.results[name].expansion[layout] = gap;
  }
  const bottom = () =>
    page.waitForFunction(() => {
      const s = document.getElementById("resultScroll");
      return s.scrollTop === s.scrollHeight - s.clientHeight;
    });
  await bottom();
  await page.tap("#zoom");
  const jumpBox = await page.locator("#reviewJump").boundingBox();
  assert.ok(jumpBox.height >= 44 && jumpBox.width >= 44 && jumpBox.y + jumpBox.height <= 46);
  assert.ok(await page.isDisabled("#sendRating"));
  const checkNote = async () => {
    const clear = await page.evaluate(() => {
      const note = document.getElementById("note");
      const a = note.getBoundingClientRect(), b = document.getElementById("count").getBoundingClientRect();
      return note.scrollHeight > note.clientHeight && (a.bottom <= b.top + 0.1 || a.right <= b.left + 0.1);
    });
    assert.ok(clear, "A long note can scroll without passing behind its counter");
  };
  const ratingChip = (i) => page.locator('.rating-chip input[value="' + i + '"]');
  assert.equal(await page.locator("#tags button").count(), 6);
  for (const level of [1, 5, 2, 3, 4]) {
    await ratingChip(level).tap();
    assert.equal(await page.locator(".rating-chip.lit").count(), level);
    assert.ok(await ratingChip(level).isChecked());
  }
  assert.equal(await page.innerText("#ratingCaption"), "Really enjoyed it");
  assert.ok(await page.isEnabled("#sendRating"));
  await inspectExpansion("portrait");
  await page.tap("#more");
  await bottom();
  await page.tap("#tags button:nth-child(2)");
  await page.locator("#note").pressSequentially("WIND and river");
  assert.equal(await page.innerText("#count"), "14 / 500");
  assert.equal((await panel()).key, "portrait-results");
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForSelector('#score[data-ready="landscape-results"]');
  await bottom();
  assert.ok(await ratingChip(4).isChecked());
  assert.equal(await page.inputValue("#note"), "WIND and river");
  assert.equal(await page.locator('#tags button[aria-pressed="true"]').innerText(), "Scoring");
  await page.tap("#more");
  await page.keyboard.press("Escape");
  await bottom();
  await page.tap("#win");
  await bottom();
  assert.equal(await page.locator("#resultScroll").evaluate((s) => s.scrollTop), 463);
  await page.tap("#win");
  await bottom();
  assert.equal(await page.locator("#resultScroll").evaluate((s) => s.scrollTop), 237);
  assert.ok(await ratingChip(4).isChecked());
  await inspectExpansion("landscape");
  await page.tap("#more");
  await bottom();
  assert.equal(await page.inputValue("#note"), "WIND and river");
  await page.tap("#sendRating");
  assert.ok(await page.isVisible("#thanks"));
  assert.equal(await page.locator("#ratingChips input:checked").count(), 0);
  assert.equal(await page.locator('#tags [aria-pressed=true]').count(), 0);
  // A focus change while the review is closing can scroll a hidden canvas inside the outer scroller.
  await bottom();
  assert.equal(
    await page.locator("#resultContent").evaluate((paper) => {
      paper.scrollTop = 100;
      return paper.scrollTop;
    }),
    0,
  );
  assert.equal(await page.inputValue("#note"), "");
  assert.match(await page.innerText("#thanks"), /Nothing was sent/);
  assert.ok(await page.isHidden("#sendRating"));
  await page.tap("#sitOut");
  assert.match(await page.innerText("#resultDeal"), /Watch next hand/);
  await page.tap("#sitOut");
  assert.match(await page.innerText("#resultDeal"), /Deal another/);
  await page.tap("#sitOut");
  await page.tap("#resultDeal");
  assert.equal((await panel()).key, "landscape-sit");
  await page.selectOption("#street", "loss");
  await page.waitForSelector('#score[data-ready="landscape-loss"]');
  await page.waitForFunction(() => !document.getElementById("resultDeal").disabled);
  await page.locator("#resultScroll").evaluate((s) => (s.scrollTop = s.scrollHeight));
  assert.ok(await page.isDisabled("#sendRating"));
  assert.equal(await page.inputValue("#note"), "");
  await page.tap("#more");
  await bottom();
  await page.tap("#tags button:first-child");
  assert.ok(await page.isEnabled("#sendRating"));
  await page.tap("#tags button:first-child");
  await page.fill("#note", "  ");
  assert.ok(await page.isDisabled("#sendRating"));
  await page.fill("#note", "z".repeat(510));
  assert.equal((await page.inputValue("#note")).length, 500);
  await checkNote();
  assert.ok(await page.isEnabled("#sendRating"));
  // Mimic the browser scrolling just far enough to reveal the note before rotation.
  await page.locator("#note").focus();
  await page.locator("#resultScroll").evaluate((s) => (s.scrollTop = 236));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForSelector('#score[data-ready="portrait-loss"]');
  await bottom();
  assert.equal((await page.inputValue("#note")).length, 500);
  await checkNote();
  if (name !== "chromium") assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
  await stable();
  await ratingChip(2).tap();
  for (const tag of await page.locator("#tags button").all()) await tag.tap();
  assert.equal(await page.locator('#tags [aria-pressed=true]').count(), 6);
  assert.ok(await page.locator("#tags button").evaluateAll((buttons) =>
    buttons.every((button) => button.scrollWidth <= button.clientWidth && button.offsetHeight >= 44)
  ));
  await page.tap("#sendRating");
  assert.ok(await page.isVisible("#thanks"));
  assert.equal(await page.inputValue("#note"), "");
  assert.equal(await page.locator("#ratingChips input:checked").count(), 0);
  assert.equal(await page.locator('#tags [aria-pressed=true]').count(), 0);
  await page.tap("#sitOut");
  await page.tap("#resultDeal");
  assert.equal((await panel()).key, "portrait-sit-loss");
  await page.locator("#ui").evaluate((img) => img.decode());
  await page.tap("#zoom");
  await checkDeck(page, join(scratch, name + "-sit-loss.png"), false, false);
  await verify();
  console.log(
    "PASS",
    name,
    "rating, tags, note limit, rotation, comparison, local thanks and both sit-outs",
  );
  result.results[name].feedback = true;
  result.results[name].bothOutcomesCleared = true;
}

async function timing(browser, screen) {
  const { page, panel, verify } = await loadScene(browser, screen, {
    mobile: true,
    name: "Cadence " + screen.name,
  });
  await page.tap("#zoom");
  await page.waitForTimeout(600);
  const stats = await page.evaluate(async () => {
    const canvas = document.querySelector("canvas");
    const gl = canvas.getContext("webgl2");
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    function report(rendered) {
      const times = rendered.map((t) => t.at);
      const dt = times.slice(1).map((x, i) => x - times[i]);
      const sorted = dt.slice().sort((a, b) => a - b);
      const percentile = (q) => +sorted[Math.floor((sorted.length - 1) * q)].toFixed(2);
      if (!dt.length) throw Error("Missing animation frames");
      return {
        frames: times.length,
        spanMs: Math.round(times.at(-1) - times[0]),
        rate: +((1000 * dt.length) / (times.at(-1) - times[0])).toFixed(1),
        p50ms: percentile(0.5),
        p95ms: percentile(0.95),
        longestMs: +Math.max(...dt).toFixed(2),
        over25Ms: dt.filter((d) => d > 25).length,
      };
    }
    const id = (key) => document.getElementById(key);
    const play = async (key) => {
      renderTimes.length = 0;
      const limit = performance.now() + 18000;
      id(key).click();
      while (id("win").textContent.trim() !== "Play hand") {
        if (performance.now() > limit) throw Error("Hand didn't settle");
        await wait(20);
      }
      return [...renderTimes];
    };
    renderTimes.length = 0;
    await wait(800);
    const idle = renderTimes.length;
    const ticks = await play("win");
    const order = [...new Set(ticks.map((t) => t.screen))];
    const active = {};
    for (const screen of ["flop", "turn", "river", "final"])
      active[screen] = report(ticks.filter((t) => t.screen === screen));
    const wins = [];
    for (let pass = 0; pass < 2; pass++) {
      await wait(200);
      wins.push(report(await play("reset")));
    }
    const meter = id("meter").textContent;
    return { canvas: [canvas.width, canvas.height], gpu, idleDrawsIn800ms: idle, order, active, wins, meter };
  });
  console.log(screen.name, JSON.stringify(stats));
  assert.equal((await panel()).key, screen.name + "-final");
  assert.deepEqual(stats.order, ["preflop", "flop", "turn", "river", "final"]);
  assert.equal(stats.idleDrawsIn800ms, 0);
  assert.ok(stats.wins.every((t) => t.frames > 10));
  assert.match(stats.meter, /^Win [\d.]+ fps · 20 draws$/);
  assert.ok(Math.abs(stats.wins.at(-1).rate - parseFloat(stats.meter.slice(4))) < 2);
  await verify();
  return stats;
}

const browser = await launch();
try {
  await controls(browser);
  result.chromium = await mobile(browser, "chromium");
  await resultsFlow(browser, "chromium");
  for (const screen of screens) result[screen.name] = await timing(browser, screen);
} finally {
  await browser.close();
}
const fallback = await launch(["--disable-webgl"]);
try {
  result.fallback = await mobile(fallback, "fallback", "still");
  await resultsFlow(fallback, "fallback", "still");
} finally {
  await fallback.close();
}
if (existsSync(webkit.executablePath())) {
  const other = await webkit.launch();
  try {
    result.webkit = await mobile(other, "webkit");
    await resultsFlow(other, "webkit");
  } finally {
    await other.close();
  }
} else {
  result.webkit = "Unavailable";
}
writeFileSync(join(here, "review", "viewer-tests.json"), JSON.stringify(result, null, 2) + "\n");
