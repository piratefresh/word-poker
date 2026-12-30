// The preview travels as a single file. Refresh the HUD only on request.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  source,
  root,
  work,
  captures,
  win,
  model,
  screens,
  phases,
  json,
  compile,
  preview,
} from "./studio.mjs";

export function archive() {
  const html = readFileSync(preview, "utf8");
  return JSON.parse(html.match(/id="data" type="application\/json">(.*?)<\/script>/s)[1]);
}

function webp(path, lossless = true) {
  const options = lossless ? ["-lossless", "1", "-compression_level", "3"] : ["-quality", "96"];
  const data = execFileSync(
    "ffmpeg",
    ["-loglevel", "error", "-i", path, "-c:v", "libwebp", ...options, "-f", "webp", "pipe:1"],
    { windowsHide: true, maxBuffer: 8_000_000 },
  );
  return "data:image/webp;base64," + data.toString("base64");
}

function plates() {
  const ui = {},
    wager = {},
    action = {},
    original = {};
  for (const { name } of screens) {
    const key = name + "-";
    const box = json(join(captures, key + "ui.json"));
    for (const phase of phases) {
      ui[key + phase] = webp(join(captures, key + phase + ".png"));
      if (phase === "river" || phase === "raise") wager[key + phase] = box[phase]["action-raise"];
      if (!["raise", "payout"].includes(phase)) action[key + phase] = box[phase]["action-check-call"];
    }
    const { advance } = json(join(captures, "results-win", key + "geometry.json"));
    action[key + "payout"] = [advance.x, advance.y, advance.width, advance.height];
    ui[key + "wild"] = webp(join(captures, "wild178", key + "final.png"));
    ui[key + "sit"] = webp(join(captures, "results-win", key + "sit.png"));
    ui[key + "win"] = webp(join(win, key + "win.png"));
    original[name] = webp(join(work, key + "original.png"), false);
  }
  return { ui, action, wager, original };
}

async function pack() {
  const assets = existsSync(preview) && !process.argv.includes("--capture") ? archive() : plates();
  assets.glb = readFileSync(model, "base64");
  // An extracted review package may only contain this folder. Reuse the
  // licensed fonts in its bundled preview when the mobile app is absent.
  const standalone = !existsSync(join(root, "apps/mobile/assets/fonts/rubik-medium.ttf"));
  const htmlSource = standalone ? readFileSync(preview, "utf8") : "";
  const embedded = [...htmlSource.matchAll(/@font-face\{[^}]*?base64,([^)]+)\)/g)];
  const font = (file, index) =>
    standalone ? embedded[index][1] : readFileSync(join(root, file), "base64");
  const tokens = {
    LILITA: font("node_modules/@expo-google-fonts/lilita-one/400Regular/LilitaOne_400Regular.ttf", 0),
    RUBIK: font("apps/mobile/assets/fonts/rubik-medium.ttf", 1),
    BOLD: font("apps/mobile/assets/fonts/rubik-semibold.ttf", 2),
    ASSETS: JSON.stringify(assets),
    CSS: readFileSync(join(source, "preview.css"), "utf8"),
    ENGINE: (await compile("viewer.js")).replace(/<\/script/gi, "<\\/script"),
    LICENSES: standalone
      ? htmlSource.match(/<!-- ([\s\S]+) -->/)[1]
      : [
          "node_modules/three/LICENSE",
          "node_modules/@expo-google-fonts/lilita-one/LICENSE_FONT",
          "apps/mobile/assets/fonts/rubik-OFL.txt",
        ]
          .map((f) => readFileSync(join(root, f), "utf8"))
          .join("\n")
          .replaceAll("--", "—"),
  };
  const html = readFileSync(join(source, "preview.html"), "utf8").replace(/@([A-Z]+)@/g, (_, key) => {
    if (!tokens[key]) throw Error("Missing asset " + key);
    return tokens[key];
  });
  writeFileSync(preview, html);
  console.log(preview, Buffer.byteLength(html), "bytes, offline");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await pack();
