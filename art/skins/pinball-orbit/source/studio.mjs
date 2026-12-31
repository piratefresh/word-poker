import { build } from "esbuild";
import { readFileSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

export const source = fileURLToPath(new URL(".", import.meta.url));
export const here = resolve(source, "..");
export const root = resolve(here, "../../..");
export const work = join(root, ".tmp/pinball-orbit");
export const model = join(here, "pinball-orbit.glb");
export const review = join(here, "review");
export const screens = [
  { name: "portrait", width: 390, height: 844, wide: false },
  { name: "landscape", width: 844, height: 390, wide: true },
];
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
export async function compile(file) {
  const result = await build({
    entryPoints: [join(source, file)],
    bundle: true,
    minify: true,
    format: "iife",
    globalName: "Pinball",
    legalComments: "inline",
    write: false,
  });
  return result.outputFiles[0].text;
}
mkdirSync(work, { recursive: true });
mkdirSync(review, { recursive: true });

export async function bare(browser, screen) {
  const { width, height, wide } = screen;
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
  page.on("console", (m) => {
    if (m.type() !== "debug") console.log(m.text().slice(0, 240));
  });
  page.on("pageerror", (e) => console.log(e.message));
  await page.setContent(
    '<body style="margin:0"><canvas style="display:block;width:100%;height:100%"></canvas>',
  );
  await page.addScriptTag({ content: await compile("scene.js") });
  await page.evaluate(
    async ({ data, wide }) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer;
      window.machine = await Pinball.mount(document.querySelector("canvas"), bytes, wide);
    },
    { data: readFileSync(model, "base64"), wide },
  );
  return page;
}
