// A single file:// review. The shipped asset is the GLB, not this preview or its HUD.
import { execFileSync } from "node:child_process";
import { readFileSync, mkdirSync, existsSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { launch, screens, openModel, hands, scratch } from "../../hologram-table/source/pack.mjs";

const source = fileURLToPath(new URL(".", import.meta.url));
export const here = resolve(source, "..");
export const review = join(here, "review");
export const root = resolve(here, "../../..");
export const work = resolve(process.env.WORD_POKER_ART_WORK || join(root, ".tmp/sto-1342"));
export const captures = resolve(process.env.WORD_POKER_CAPTURES || scratch);
export const model = join(here, "soup-of-the-day.glb");
export const preview = join(here, "index.html");
export const json = (path) => JSON.parse(readFileSync(path, "utf8"));

export function archive() {
  return JSON.parse(readFileSync(preview, "utf8").match(/id="data" type="application\/json">(.*?)<\/script>/s)[1]);
}

function webp(path, hud = true) {
  const options = hud ? ["-lossless", "1", "-compression_level", "3"] : ["-quality", "95"];
  const bytes = execFileSync("ffmpeg",
    ["-loglevel", "error", "-i", path, "-c:v", "libwebp", ...options, "-f", "webp", "pipe:1"],
    { windowsHide: true, maxBuffer: 8_000_000 });
  return "data:image/webp;base64," + bytes.toString("base64");
}

async function render(glb) {
  const browser = await launch();
  const posters = {};
  try {
    for (const screen of screens) {
      const page = await openModel(browser, screen, glb);
      for (const [pose, frame, layout] of [["clean", 117, 0], ["win", 219, 0], ["raise", 117, 1], ["sit", 117, 2]]) {
        const key = screen.name + "-" + pose;
        const path = join(layout ? work : review, key + ".png");
        const stats = await page.evaluate(([t, p]) => table.draw(t, p), [frame, layout]);
        console.log(key, stats.calls, "calls,", stats.triangles, "triangles");
        await page.screenshot({ path });
        posters[key] = webp(path, false);
      }
      await page.close();
    }
    return posters;
  } finally {
    await browser.close();
  }
}

function plates() {
  // Same offline hand and UI layouts used to check the other table skins.
  const ui = {}, wager = {}, action = {};
  for (const { name } of screens) {
    const key = name + "-";
    const box = json(join(captures, key + "ui.json"));
    for (const phase of hands) {
      ui[key + phase] = webp(join(captures, key + phase + ".png"));
      if (phase === "river" || phase === "raise") wager[key + phase] = box[phase]["action-raise"];
      if (!["raise", "payout"].includes(phase)) action[key + phase] = box[phase]["action-check-call"];
    }
    const { advance } = json(join(captures, "results-win", key + "geometry.json"));
    action[key + "payout"] = [advance.x, advance.y, advance.width, advance.height];
    ui[key + "wild"] = webp(join(captures, "wild178", key + "final.png"));
    ui[key + "sit"] = webp(join(captures, "results-win", key + "sit.png"));
    // In the study the win signal leads the modal. This is the actual payout UI underneath it.
    ui[key + "win"] = webp(join(work, "game", key + "win.png"));
  }
  return { ui, action, wager };
}

export async function open(browser, { width, height, index }, params = "proof", options = {}) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2, ...options });
  const issues = [];
  page.on("pageerror", (e) => issues.push(e.message));
  await page.route(/^https?:/, (route) => {
    issues.push(route.request().url());
    return route.abort();
  });
  const url = pathToFileURL(preview);
  url.search = params;
  if (index) url.searchParams.set("wide", "");
  await page.goto(url.href);
  await page.waitForSelector("main[data-ready]", { timeout: 15000 });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].filter((img) => img.src).map((img) => img.decode()));
  });
  page.issues = issues;
  return page;
}

async function pack() {
  mkdirSync(work, { recursive: true });
  mkdirSync(review, { recursive: true });
  const glb = readFileSync(model, "base64");
  const quick = process.argv.includes("--viewer");
  const refresh = existsSync(join(captures, "portrait-ui.json")) && existsSync(join(work, "game", "landscape-win.png"));
  const assets = quick || !refresh ? archive() : plates();
  if (quick && glb !== assets.glb) throw Error("Model changed. Rebuild without --viewer.");
  assets.glb = glb;
  if (!quick) assets.posters = await render(glb);
  const compiled = await build({
    entryPoints: [join(source, "viewer.js")], format: "iife", bundle: true,
    write: false, minify: true, legalComments: "inline",
  });
  const font = (path) => readFileSync(join(root, path), "base64");
  const tokens = {
    LILITA: font("node_modules/@expo-google-fonts/lilita-one/400Regular/LilitaOne_400Regular.ttf"),
    RUBIK: font("apps/mobile/assets/fonts/rubik-medium.ttf"),
    BOLD: font("apps/mobile/assets/fonts/rubik-semibold.ttf"),
    ASSETS: JSON.stringify(assets),
    ENGINE: compiled.outputFiles[0].text.replace(/<\/script/gi, "<\\/script"),
    LICENSES: [
      "node_modules/three/LICENSE", "node_modules/@expo-google-fonts/lilita-one/LICENSE_FONT",
      "apps/mobile/assets/fonts/rubik-OFL.txt",
    ].map((file) => readFileSync(join(root, file), "utf8")).join("\n").replaceAll("--", "—"),
  };
  const html = readFileSync(join(source, "preview.html"), "utf8").replace(/@([A-Z]+)@/g, (_, key) => {
    if (!tokens[key]) throw Error("Missing asset " + key);
    return tokens[key];
  });
  writeFileSync(preview, html);
  console.log(preview, Buffer.byteLength(html), "bytes, offline");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await pack();
