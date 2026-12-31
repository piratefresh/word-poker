import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { archive } from "../../soup-of-the-day/source/pack.mjs";
import { launch, screens } from "../../hologram-table/source/pack.mjs";

// Embed the same GLB and TypeScript motion as the mobile table for a file:// preview.
const src = fileURLToPath(new URL(".", import.meta.url));
const root = resolve(src, "../../../..");
const read = (file, encoding = "utf8") => readFileSync(resolve(root, file), encoding);
const glb = read(join(src, "../lily-pad-lounge.glb"), "base64");
const bundle = await build({
  entryPoints: [join(src, "scene.js")], bundle: true, globalName: "Lounge",
  nodePaths: [join(root, "apps/mobile/node_modules")],
  format: "iife", write: false, minify: true, legalComments: "inline",
});
const engine = bundle.outputFiles[0].text;
const webp = (png, filter = "null") => execFileSync("ffmpeg", [
  "-loglevel", "error", "-i", "pipe:0", "-vf", filter, "-quality", "93", "-f", "webp", "pipe:1",
], { input: png, windowsHide: true });

const stills = {};
const browser = await launch();
try {
  for (const { name, width, height, index } of screens) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
    await page.setContent('<body style="margin:0"><canvas style="width:100%;height:100%"></canvas>');
    await page.addScriptTag({ content: engine });
    await page.evaluate(async bytes => {
      window.table = await Lounge.mount(document.querySelector("canvas"), bytes, 1344);
    }, glb);
    for (const win of [0, 1]) {
      const stats = await page.evaluate(([wide, w]) => table.draw(wide, 0, w*1.7), [index, win]);
      const png = await page.screenshot();
      stills[name+win] = "data:image/webp;base64," + webp(png).toString("base64");
      console.log(name, win ? "win" : "play", stats.calls, "draws,", stats.triangles, "triangles");
      if (!win && index) {
        writeFileSync(join(root, "apps/mobile/assets/images/table-skins/lily-pad-lounge.webp"),
          webp(png, "crop=480:304:1188:55"));
      }
    }
    await page.close();
  }
} finally {
  await browser.close();
}

const hud = Object.fromEntries(Object.entries(archive().ui).filter(([key]) => /-(river|wild|raise|win)$/.test(key)));
const data = {
  ASSETS: JSON.stringify({ glb, stills, hud }),
  FONT: read("apps/mobile/assets/fonts/rubik-semibold.ttf", "base64"),
  ENGINE: engine.replace(/<\/script/gi, "<\\/script"),
  LICENSES: ["node_modules/three/LICENSE", "apps/mobile/assets/fonts/rubik-OFL.txt"]
    .map(file => read(file)).join("\n").replaceAll("--", "—"),
};
const html = read(join(src, "preview.html")).replace(/@([A-Z]+)@/g, (_, name) => data[name]);
writeFileSync(join(src, "../index.html"), html);
