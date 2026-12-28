/** Offline UI plates. Use a fresh local Expo export in .tmp/sto-1339/expo.
 * The browser never contacts a server. Only the shipped UI and the local CPU table run. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { PNG } from "pngjs";

const WORK = path.resolve(".tmp/sto-1339");
const wild = process.argv.includes("--wild");
const second = process.argv.includes("--second");
const loss = process.argv.includes("--loss");
const sit = process.argv.includes("--sit");
const results = process.argv.includes("--results") || loss || sit;
const out = path.join(
  WORK,
  results ? (loss ? "results-loss" : "results-win") : wild ? "wild178" : second ? "hand371" : "",
);
fs.mkdirSync(out, { recursive: true });
const ORIGIN = "http://127.0.0.1:8137";
const client = path.join(WORK, "expo/client");
const user = {
  id: "study",
  name: "Hero",
  email: "player@example.invalid",
  emailVerified: true,
  isAnonymous: false,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};

async function offline(route) {
  const url = new URL(route.request().url());
  if (
    ["cdn.jsdelivr.net", "unpkg.com"].includes(url.hostname) &&
    /\/rive(_fallback)?\.wasm$/.test(url.pathname)
  ) {
    return route.fulfill({
      path: path.resolve("node_modules/@rive-app/canvas", path.basename(url.pathname)),
      contentType: "application/wasm",
      headers: { "Access-Control-Allow-Origin": "*" },
    });
  }
  if (url.origin !== ORIGIN) return route.abort();
  const endpoint = decodeURIComponent(url.pathname);
  if (endpoint === "/offline") return route.fulfill({ path: path.join(WORK, "expo/server/offline.html") });
  if (endpoint.startsWith("/api/")) {
    if (endpoint.endsWith("/get-session"))
      return route.fulfill({
        json: {
          user,
          session: {
            id: "study",
            userId: user.id,
            token: "study",
            expiresAt: "2035-01-01T00:00:00Z",
            createdAt: user.createdAt,
            updatedAt: user.updatedAt,
          },
        },
      });
    if (endpoint.endsWith("/wallet")) return route.fulfill({ json: { coins: 1000, welcomed: true } });
    if (endpoint.endsWith("/presence"))
      return route.fulfill({ json: { invites: [], emailVerified: true, friends: [] } });
    return route.fulfill({ json: {} });
  }
  const file = path.join(client, endpoint);
  if (file.startsWith(client + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
    return route.fulfill({ path: file });
  }
  console.warn("Missing offline asset", endpoint);
  return route.abort();
}

const browser = await chromium.launch({
  args: ["--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-gpu"],
});

// Stitch only the scrollable area. Changing the viewport height would trigger the portrait layout.
async function scoreboard(page, layout, viewport, proceed, save) {
  const button = page.getByTestId(proceed);
  const advance = await button.boundingBox();
  await button.click();
  const scroll = page.getByTestId("results-scroll");
  await scroll.waitFor();
  await page.getByTestId("results-deal").waitFor();
  await page.waitForTimeout(1250);
  const meta = await scroll.evaluate((el) => {
    const query = (id) => document.querySelector('[data-testid="' + id + '"]');
    const box = (node) => {
      const { x, y, width, height } = node.getBoundingClientRect();
      return { x, y, width, height };
    };
    const describe = (node) => ({ ...box(node), label: node.ariaLabel });
    const cards = ["hero", "jay", "ellis", "mira"].map((id) => {
      const node = query("result-card-" + id);
      const card = describe(node);
      if (card.label.includes("takes the pot")) {
        card.plate = box(node.lastElementChild);
        card.tiles = [...query("result-card-" + id + "-tiles").children].map(box);
      }
      return card;
    });
    const amounts = [...el.querySelectorAll('[data-testid="results-pot"]')].map((input) => ({
      ...box(input),
      amount: Number(input.value.slice(1).replaceAll(",", "")),
      paper: getComputedStyle(input.parentElement.parentElement).backgroundColor,
      ink: getComputedStyle(input).color,
    }));
    const heading = describe(el.querySelector('[role="heading"]'));
    return {
      header: el.getBoundingClientRect().top,
      scroll: el.scrollHeight,
      board: box(query("results-table")),
      heading,
      cards,
      amounts,
      back: box(query("results-back")),
      menu: box(query("results-main-menu")),
      deal: box(query("results-deal")),
      summary: box(query("results-summary")),
      sit: box(query("action-sit-out")),
    };
  });
  assert.match(meta.cards[0].label, loss ? /, IN, 4 points/ : /, WIND, 22 points/);
  assert.ok(meta.header === 46 && meta.scroll > viewport.height - meta.header);
  const pathOf = (id) => path.join(out, layout + "-" + id);
  if (sit) {
    // Read the app's own rating copy without pressing Send. Capture the alternate next deal.
    const test = (id) => page.getByTestId(id);
    const captions = [];
    for (let i = 1; i <= 5; i++) {
      await test("rating-chip-" + i).click();
      await page.waitForFunction((old) => {
        const text = document.querySelector('[data-testid="rating-caption"]').textContent;
        return text && text !== old;
      }, captions.at(-1));
      captions.push(await test("rating-caption").textContent());
    }
    await test("rating-more").click();
    const limit = await test("rating-note").evaluate((el) => el.maxLength);
    const tags = await page.locator('[data-testid^="rating-tag-"]').allTextContents();
    const summary = await test("results-summary").textContent();
    assert.ok(limit > 0 && tags.length && summary);
    fs.writeFileSync(pathOf("review.json"), JSON.stringify({ summary, captions, tags, limit }, null, 2));
    await test("action-sit-out").click();
    await test("results-deal").click();
    await scroll.waitFor({ state: "detached" });
    await page
      .locator('[data-testid^="table-scene-"]')
      .first()
      .evaluate((el) => (el.style.visibility = "hidden"));
    await page.getByText("SITTING OUT THIS HAND", { exact: true }).waitFor();
    await page.waitForTimeout(450);
    await save("sit");
    console.log(layout, summary, captions.length, tags.length, limit, "sitting out");
    return;
  }
  fs.writeFileSync(pathOf("geometry.json"), JSON.stringify({ ...meta, advance }, null, 2));
  const height = meta.header + meta.scroll;
  async function capture(id) {
    const target = new PNG({ width: 2 * viewport.width, height: 2 * height });
    let end = 0;
    while (end < height) {
      const offset = await scroll.evaluate(
        async (el, y) => {
          el.scrollTop = y;
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          return el.scrollTop;
        },
        Math.max(0, end - meta.header),
      );
      const img = PNG.sync.read(await page.screenshot({ omitBackground: true }));
      const start = end - offset;
      const amount = Math.min(viewport.height - start, height - end);
      assert.ok(amount > 0 && (end === 0 || start >= meta.header));
      PNG.bitblt(img, target, 0, 2 * start, img.width, 2 * amount, 0, 2 * end);
      end += amount;
    }
    fs.writeFileSync(pathOf(id + ".png"), PNG.sync.write(target));
  }
  await save("app");
  await capture("original");
  await scroll.evaluate((el) => {
    el.parentElement.parentElement.style.setProperty("background", "transparent", "important");
    document.querySelector('[data-testid="game-screen"]').style.visibility = "hidden";
  });
  await page.addStyleTag({
    content:
      '[data-testid="results-table"]{background:transparent!important}[data-testid="results-table"] > :first-child{visibility:hidden!important}',
  });
  await capture("foreground");
  console.log(layout, meta.heading.label, meta.cards[0].label, "scroll height", meta.scroll);
  // Record the actual next deal so the preview can show the new stacks without running a game.
  await page.getByTestId("results-deal").click();
  await scroll.waitFor({ state: "detached" });
  await page.evaluate(() => {
    document.querySelector('[data-testid="game-screen"]').style.visibility = "";
    document.querySelector('[data-testid^="table-scene-"]').style.visibility = "hidden";
  });
  await page
    .getByText(/^PREFLOP( [1-5]\/5)?$/)
    .first()
    .waitFor();
  await page.getByText("YOUR TURN", { exact: true }).first().waitFor();
  await page.waitForTimeout(850);
  await save("next");
}

async function record(wide) {
  const layout = wide ? "landscape" : "portrait";
  const viewport = wide ? { width: 844, height: 390 } : { width: 390, height: 844 };
  const page = await browser.newPage({
    viewport,
    deviceScaleFactor: 2,
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  page.setDefaultTimeout(20000);
  page.on("pageerror", (e) => console.error(layout, e.message.slice(0, 200)));
  page.on("console", (m) => m.type() === "error" && console.warn(layout, m.text().slice(0, 200)));
  await page.route("**/*", offline);
  const test = (id) => page.getByTestId(id);
  const save = (name) =>
    page.screenshot({ path: path.join(out, layout + "-" + name + ".png"), omitBackground: true });
  try {
    await page.goto(
      ORIGIN +
        "/offline?seed=" +
        (wild ? "178&powers=wild" : second ? "371" : "262") +
        (results ? "&hold=120000&carry=1" : ""),
    );
    if (wild) {
      await test("power-draw-ready").waitFor();
      await test("power-offer-vowel_magnet").click();
      await test("power-draw-confirm").click();
      await test("power-held").waitFor();
    }
    await test("felt-blinds").waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.getByText("YOUR TURN", { exact: true }).first().waitFor();
    await page.waitForTimeout(1200);
    if (!wild && !second && !results) {
      await test("table-scene-ready").waitFor();
      const sheet = await page.addStyleTag({
        content:
          '[data-testid="game-screen"]{visibility:hidden!important}[data-testid="table-scene-ready"]{visibility:visible!important}',
      });
      await save("tavern-base");
      await sheet.evaluate((node) => node.remove());
      if (process.argv.includes("--table")) return;
    }
    if (!results) await save("tavern");
    await page.evaluate(() => {
      const screen = document.querySelector('[data-testid="game-screen"]');
      for (let node = screen; node; node = node.parentElement) {
        node.style.setProperty("background", "transparent", "important");
      }
      document.querySelector('[data-testid^="table-scene-"]').style.visibility = "hidden";
    });
    const frames = {};
    const saveBoxes = () =>
      fs.writeFileSync(path.join(out, layout + "-ui.json"), JSON.stringify(frames, null, 2));
    async function plate(name) {
      await page.waitForTimeout(900);
      if (results) return;
      const boxes = await page.evaluate(() =>
        Object.fromEntries(
          [...document.querySelectorAll("[data-testid]")].map((el) => {
            const { x, y, width, height } = el.getBoundingClientRect();
            return [el.dataset.testid, [x, y, width, height].map((i) => Math.round(i * 100) / 100)];
          }),
        ),
      );
      assert.ok(boxes["felt-blinds"]);
      frames[name] = boxes;
      console.log(
        layout,
        name,
        boxes["community-strip"],
        boxes["felt-blinds"],
        await test("pot-total").first().innerText(),
      );
      await save(name);
      await page
        .addStyleTag({ content: '[data-testid="turn-glow"] { visibility: hidden !important; }' })
        .then(async (tag) => {
          await save(name + "-mask");
          await tag.evaluate((el) => el.remove());
        });
    }
    for (const street of ["preflop", "flop", "turn", "river"]) {
      await page
        .getByText(new RegExp("^" + street.toUpperCase() + "( [1-5]/5)?$"))
        .first()
        .waitFor();
      await page.getByText("YOUR TURN", { exact: true }).first().waitFor();
      await plate(street);
      if (street !== "river") await test("action-check-call").click();
    }
    await test("action-raise").click();
    await page.getByText("MIN", { exact: true }).first().waitFor();
    await plate("raise");
    await test("action-raise").click();
    const tiles = wild
      ? ["H-2", "A-8", "S-1"]
      : second
        ? ["H-1", "E-3", "M-2", "P-2"]
        : loss
          ? ["I-3", "N-4"]
          : ["W-2", "I-3", "N-4", "D-2"];
    for (const id of tiles)
      await test("word-builder-tile-" + id)
        .first()
        .click();
    await test("action-check-call").click();
    await page.getByText("FINAL STAGE", { exact: true }).first().waitFor();
    await page
      .getByText(wild ? "HAS" : second ? "HEMP" : loss ? "IN" : "WIND", { exact: true })
      .first()
      .waitFor();
    await plate("final");
    if (!results) saveBoxes();
    if (wild || second) return;
    await test("action-check-call").click();
    const proceed = loss ? "xp-result-continue" : "simple-win-continue";
    await test(proceed).waitFor();
    await page.waitForTimeout(1600);
    if (!sit) await save(loss ? "xp" : "payout");
    if (results) {
      await scoreboard(page, layout, viewport, proceed, save);
      return;
    }
    await page.evaluate(() => {
      const modal = document.querySelector('[data-testid="simple-win-overlay"]');
      document.querySelector('[data-testid="game-screen"]').style.visibility = "hidden";
      for (let node = modal; node; node = node.parentElement) {
        node.style.setProperty("background", "transparent", "important");
      }
    });
    await save("winner");
  } catch (e) {
    console.error(await page.locator("body").innerText());
    await save("failure");
    throw e;
  } finally {
    await page.close();
  }
}
try {
  await Promise.all([record(false), record(true)]);
} finally {
  await browser.close();
}
