// Paths and the isolated, network-free WebGL harness shared by packing and QA.
import { mkdirSync, readFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright";

export const source = fileURLToPath(new URL(".", import.meta.url));
export const here = resolve(source, "..");
export const root = resolve(here, "../../..");
export const work = resolve(process.env.WORD_POKER_ART_WORK || join(root, ".tmp/regular"));
export const captures = resolve(process.env.WORD_POKER_CAPTURES || join(root, ".tmp/sto-1339"));
export const win = resolve(process.env.WORD_POKER_WIN || join(root, ".tmp/sto-1342/game"));
export const model = join(here, "regular.glb");
export const review = join(here, "review");
export const preview = join(here, "index.html");
export const json = (file) => JSON.parse(readFileSync(file, "utf8"));
export const screens = [
  { name: "portrait", width: 390, height: 844, index: 0 },
  { name: "landscape", width: 844, height: 390, index: 1 },
];
export const phases = ["preflop", "flop", "turn", "river", "raise", "final", "payout"];
export const launch = (args = []) =>
  chromium.launch({
    args: [
      "--use-angle=d3d11",
      "--enable-gpu",
      "--ignore-gpu-blocklist",
      "--enable-unsafe-swiftshader",
      ...args,
    ],
  });
mkdirSync(work, { recursive: true });
mkdirSync(review, { recursive: true });

export async function compile(file) {
  const result = await build({
    entryPoints: [join(source, file)],
    format: "iife",
    globalName: "Regular",
    bundle: true,
    write: false,
    minify: true,
    legalComments: "inline",
  });
  return result.outputFiles[0].text;
}

let bundle;
export async function bare(browser, { width, height, index }, density = 2) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: density });
  await page.setContent(
    '<body style="margin:0"><canvas style="display:block;width:100%;height:100%"></canvas>',
  );
  bundle ||= await compile("scene.js");
  await page.addScriptTag({ content: bundle });
  await page.evaluate(
    async ({ glb, index, density }) => {
      const bytes = Uint8Array.from(atob(glb), (char) => char.charCodeAt(0)).buffer;
      window.table = await Regular.mount(document.querySelector("canvas"), bytes, index, density);
    },
    { glb: readFileSync(model, "base64"), index, density },
  );
  return page;
}

export async function open(browser, { width, height, index }, params = "proof", options = {}) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2, ...options });
  const issues = [];
  page.on("pageerror", (err) => issues.push(err.message));
  await page.route(/^https?:/, (route) => {
    issues.push(route.request().url());
    return route.abort();
  });
  const url = pathToFileURL(process.env.WORD_POKER_VIEWER || preview);
  url.search = params;
  if (index) url.searchParams.set("wide", "");
  await page.goto(url.href);
  await page.waitForSelector("main[data-ready]", { timeout: 15000 });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].filter((im) => im.src).map((im) => im.decode()));
  });
  page.issues = issues;
  return page;
}
