// Bundle the scene, fonts, hand, review controls and fallback renders into one file:// preview.
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright";

const source = fileURLToPath(new URL(".", import.meta.url));
export const here = resolve(source, "..");
const root = resolve(here, "../../..");
export const scratch = resolve(root, ".tmp/sto-1340");
export const preview = join(here, "index.html");
export const screens = [
  { name: "portrait", width: 390, height: 844, index: 0 },
  { name: "landscape", width: 844, height: 390, index: 1 },
];
export const hands = ["preflop", "flop", "turn", "river", "raise", "final", "payout"];

export const launch = (args = []) =>
  chromium.launch({
    args: [
      "--use-angle=d3d11",
      "--ignore-gpu-blocklist",
      "--enable-gpu",
      "--enable-unsafe-swiftshader",
      ...args,
    ],
  });

export async function openPreview(browser, { width, height, index }, proof = true, options = {}) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2, ...options });
  const issues = [];
  page.on("pageerror", (e) => issues.push(e.message));
  await page.route(/^https?:/, (route) => {
    issues.push(route.request().url());
    return route.abort();
  });
  const url = pathToFileURL(preview);
  if (proof) url.searchParams.set("proof", "");
  if (index) url.searchParams.set("wide", "");
  await page.goto(url.href);
  await page.waitForSelector("main[data-ready]");
  await page.evaluate(() => document.fonts.ready);
  if (proof && !(await page.evaluate(() => window.proof?.table)))
    throw Error("WebGL is required for the capture");
  page.issues = issues;
  return page;
}

const base64 = (rel) => readFileSync(join(root, rel), "base64");
const compile = async (entry) =>
  (
    await build({
      entryPoints: [join(source, entry)],
      write: false,
      format: "iife",
      globalName: "Sofa",
      bundle: true,
      minify: true,
      legalComments: "inline",
    })
  ).outputFiles[0].text;

function webp(path, lossless) {
  const options = lossless ? ["-lossless", "1", "-compression_level", "3"] : ["-quality", "93"];
  const bytes = execFileSync(
    "ffmpeg",
    ["-loglevel", "error", "-i", path, "-c:v", "libwebp", ...options, "-f", "webp", "pipe:1"],
    { windowsHide: true, maxBuffer: 8_000_000 },
  );
  return "data:image/webp;base64," + bytes.toString("base64");
}

export async function openModel(browser, { index, width, height }, glb) {
  const bundle = await compile("scene.js");
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
  await page.setContent(
    '<body style="margin:0"><canvas style="width:100vw;height:100vh;display:block"></canvas>',
  );
  await page.addScriptTag({ content: bundle });
  await page.evaluate(
    async ({ source, index }) => {
      const buffer = Uint8Array.from(atob(source), (c) => c.charCodeAt()).buffer;
      window.table = await Sofa.mount(document.querySelector("canvas"), buffer, index);
    },
    { source: glb, index },
  );
  return page;
}

async function bakePosters(glb) {
  const browser = await launch();
  const posters = {};
  try {
    for (const { name, index, width, height } of screens) {
      const page = await openModel(browser, { name, index, width, height }, glb);
      for (const [pose, frame, layout] of [
        // Store the quiet layouts as stills as well as the two normal poses.
        [1, 1, 0],
        [219, 219, 0],
        ["raise", 117, 1],
        ["sit", 1, 2],
      ]) {
        const key = name + "-" + pose;
        const path = join(scratch, key + "-poster.png");
        const stats = await page.evaluate(([t, p]) => table.draw(t, p), [frame, layout]);
        console.log(key, stats.calls, "calls,", stats.triangles, "triangles");
        await page.screenshot({ path });
        posters[key] = webp(path, false);
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
  return posters;
}

async function pack() {
  mkdirSync(scratch, { recursive: true });
  const licenseFiles = [
    "node_modules/three/LICENSE",
    "node_modules/@expo-google-fonts/lilita-one/LICENSE_FONT",
    "apps/mobile/assets/fonts/rubik-OFL.txt",
  ];
  const glb = readFileSync(join(here, "under-the-sofa.glb"), "base64");
  if (process.argv.includes("--posters")) return void (await bakePosters(glb));
  const ui = {};
  const wager = {};
  const results = {};
  const viewerOnly = process.argv.includes("--viewer");
  let review, posters;
  if (
    !viewerOnly &&
    existsSync(join(scratch, "portrait-payout.png")) &&
    existsSync(join(scratch, "results-win", "portrait-deck.png")) &&
    existsSync(join(scratch, "results-loss", "landscape-sit.png")) &&
    existsSync(join(scratch, "wild178/portrait-final.png"))
  ) {
    for (const { name } of screens)
      for (const phase of hands) {
        const key = name + "-" + phase;
        ui[key] = webp(join(scratch, key + ".png"), true);
      }
    for (const { name } of screens) {
      ui[name + "-wild"] = webp(join(scratch, "wild178", name + "-final.png"), true);
      const game = JSON.parse(readFileSync(join(scratch, name + "-ui.json"), "utf8"));
      for (const phase of ["river", "raise"]) {
        const [x, y, width, height] = game[phase]["action-raise"];
        wager[name + "-" + phase] = { x, y, width, height };
      }
      const [x, y, width, height] = game.final["action-check-call"];
      for (const win of [true, false]) {
        const base = join(scratch, win ? "results-win" : "results-loss", name + "-");
        const layout = JSON.parse(readFileSync(base + "geometry.json", "utf8"));
        const copy = JSON.parse(readFileSync(base + "review.json", "utf8"));
        if (review && JSON.stringify(review) !== JSON.stringify(copy)) throw Error("Hand copy differs");
        review = copy;
        results[name + (win ? "-results" : "-loss")] = {
          ...layout,
          submit: { x, y, width, height },
          foreground: webp(base + "foreground.png", true),
          original: webp(base + "original.png", true),
        };
        if (!win) ui[name + "-xp"] = webp(base + "xp.png", true);
        ui[name + (win ? "-next" : "-next-loss")] = webp(base + "next.png", true);
        ui[name + (win ? "-sit" : "-sit-loss")] = webp(base + "sit.png", true);
      }
    }
  } else if (existsSync(preview)) {
    // Captures are lossless and can be recovered from the last standalone file without rebuilding the app.
    const archive = JSON.parse(readFileSync(preview, "utf8").match(/id="assets">(.*?)<\/script>/s)[1]);
    if (!archive.review) throw Error("Capture results, loss and both --sit variants first.");
    if (viewerOnly) {
      if (archive.glb !== glb) throw Error("Repack with no flags after updating the GLB.");
      posters = archive.posters;
    }
    review = archive.review;
    Object.assign(ui, archive.ui);
    Object.assign(wager, archive.wager);
    Object.assign(results, archive.results);
  } else {
    throw Error("Run capture.mjs first.");
  }
  // Artwork can change independently of the game captures. The HTML is enough to recover older decks.
  mkdirSync(join(here, "results"), { recursive: true });
  function artwork(key, png, archived) {
    const file = join(here, "results", key + ".webp");
    if (!viewerOnly && existsSync(png))
      writeFileSync(file, Buffer.from(webp(png, false).split(",")[1], "base64"));
    else if (!existsSync(file) && archived)
      writeFileSync(file, Buffer.from(archived.split(",")[1], "base64"));
    return "data:image/webp;base64," + readFileSync(file, "base64");
  }
  for (const [key, item] of Object.entries(results)) {
    const [name, outcome] = key.replace("-results", "-win").split("-");
    const png = join(scratch, "results-" + outcome, name + "-deck.png");
    item.deck = artwork(name + "-" + outcome, png, item.deck);
  }
  const assets = { glb, ui, wager, results, review, posters: posters || (await bakePosters(glb)) };
  const control = (key) => artwork(key, join(scratch, "controls", key + ".png"));
  const tokens = {
    PANEL: control("panel"),
    OPENPANEL: control("panel-open"),
    WIDEPANEL: control("panel-wide"),
    WIDEOPENPANEL: control("panel-wide-open"),
    KEY: control("primary"),
    WIDEKEY: control("primary-wide"),
    BUTTON: control("secondary"),
    WIDEBUTTON: control("secondary-wide"),
    SEAT: control("seat"),
    WIDESEAT: control("seat-wide"),
    UNLIT: control("unlit"),
    LIT: control("lit"),
    LILITA: base64("node_modules/@expo-google-fonts/lilita-one/400Regular/LilitaOne_400Regular.ttf"),
    RUBIK: base64("apps/mobile/assets/fonts/rubik-medium.ttf"),
    BOLD: base64("apps/mobile/assets/fonts/rubik-semibold.ttf"),
    ASSETS: JSON.stringify(assets),
    ENGINE: (await compile("studio.js")).replace(/<\/script/gi, "<\\/script"),
    LICENSES: licenseFiles
      .map((p) => readFileSync(join(root, p), "utf8"))
      .join("\n")
      .replaceAll("--", "—"),
  };
  const html = readFileSync(join(source, "preview.html"), "utf8")
    .replace("@REVIEWCSS@", () => readFileSync(join(source, "review.css"), "utf8"))
    .replace(/@([A-Z]+)@/g, (_, name) => {
      if (!tokens[name]) throw Error("Missing asset " + name);
      return tokens[name];
    });
  writeFileSync(preview, html);
  console.log(preview, Buffer.byteLength(html), "bytes, offline");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await pack();
