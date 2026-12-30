// Build a second, playable page from the same local Expo offline screen used
// in practice.mjs. Keep the original 2D layer as a fallback below Regular.
// The deal, CPU seats, word checker, controls and results run in the game.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, basename, extname, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { transformSync } from "esbuild";
import { compile, root, here, source, preview, model } from "./studio.mjs";

const expo = resolve(process.env.WORD_POKER_EXPO || join(root, ".tmp/sto-1337/expo"));
const client = join(expo, "client");
const target = join(here, "practice.html");
const read = (file) => readFileSync(file, "utf8");
const types = {
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".riv": "application/octet-stream",
  ".ttf": "font/ttf",
  ".wasm": "application/wasm",
  ".js": "text/javascript",
  ".glb": "model/gltf-binary",
  ".mp3": "audio/mpeg",
};
// Adapt only the copy of the web export packaged into practice.html. Leave
// the installed dependencies, application, and full Expo build untouched.
// Require a single exact match per change so new bundles fail closed.
function replaceOnce(text, from, to) {
  assert(
    text.indexOf(from) >= 0 && text.indexOf(from) === text.lastIndexOf(from),
    "Update the preview adapter for this Expo export: " + from,
  );
  return text.replace(from, to);
}
function rackFallback(text) {
  // React Native Skia requests a GL-only window surface. Bind CanvasKit's
  // CPU surface for the letter rack when the browser disables WebGL.
  text = replaceOnce(
    text,
    'if(!r)throw new Error("Could not create a WebGL context");',
    "if(!r){this.software=true;this.onResize();return}",
  );
  text = replaceOnce(
    text,
    "if(!this.grContext||this.isContextLost())return;",
    "if((!this.grContext&&!this.software)||this.isContextLost())return;",
  );
  return replaceOnce(
    text,
    "const n=CanvasKit.MakeOnScreenGLSurface(this.grContext,t.width,t.height,CanvasKit.ColorSpace.SRGB);",
    "const n=this.software?CanvasKit.MakeSWCanvasSurface(t):CanvasKit.MakeOnScreenGLSurface(this.grContext,t.width,t.height,CanvasKit.ColorSpace.SRGB);",
  );
}
function capture() {
  const scripts = [];
  let css = "";
  const doc = read(join(expo, "server/offline.html"))
    .replace(/<script src="([^"]+)"[^>]*><\/script>/g, (_, src) => {
      scripts.push(src);
      return "";
    })
    .replace(/<link [^>]+>/g, (t) => {
      if (t.includes('rel="stylesheet"')) css += read(client + t.match(/href="([^"]+)"/)[1]);
      return "";
    })
    .replace(/<script type="module">globalThis\.__EXPO_ROUTER_HYDRATE__=true;<\/script>/g, "")
    .replace("</head>", "<style>" + css + "</style></head>");
  const out = {};
  const add = (name, data) => {
    out[name] = [types[extname(name)], gzipSync(data, { level: 7 }).toString("base64")];
  };
  // Whitelist the assets used in the practice room, excluding all trailers,
  // lessons, shops and alternate skins. Fingerprints come from this export.
  const include = new Set([
    "simplewinscreen",
    "the-pot-chips-stack",
    "raise_button-2",
    "raise-button-4",
    "raise-button-3-forcefield-glass",
    "raise-press",
    "your-turn",
    "chips-transparent",
    "tabletop-landscape-5",
    "tabletop-portrait-6",
    "coin-bowl-shadow",
    "felt-mat",
    "phase-capsule-left",
    "phase-capsule-middle",
    "phase-capsule-right",
  ]);
  for (const file of readdirSync(client, { recursive: true }).sort()) {
    const url = "/" + file.replaceAll("\\", "/");
    const name = basename(file);
    const ext = extname(name);
    if (!types[ext] || name.startsWith("tavern-canvas-")) continue;
    if (
      !url.startsWith("/_expo/static/js/web/") &&
      !doc.includes(url) &&
      url !== "/canvaskit.wasm" &&
      !include.has(name.split(".")[0])
    )
      continue;
    let data = readFileSync(join(client, file));
    if (name.startsWith("__common-") && ext === ".js") data = rackFallback(data.toString());
    if (name.startsWith("entry-") && ext === ".js") {
      // TableScene already supplies the regular 2D backdrop when it skips
      // the default tavern canvas. Avoid running two Three scenes at once.
      const table = replaceOnce(
        data.toString(),
        "M=(0,n.useSyncExternalStore)(h,y,p);let T;",
        "M=(0,n.useSyncExternalStore)(h,p,p);let T;",
      );
      data = transformSync(table, {
        loader: "js",
        minifyWhitespace: true,
        legalComments: "inline",
        charset: "utf8",
        define: {
          "window.location": "globalThis.practiceAddress",
          location: "globalThis.practiceAddress",
        },
      }).code;
    }
    if (ext === ".js") {
      data = data
        .toString()
        .replace(
          /(uri:|exports=)(["'])(\/assets\/[^"']+\.(?:png|jpe?g|mp3|webp))\2/g,
          (_, key, quote, file) => key + "globalThis.resolveGameAsset(" + JSON.stringify(file) + ")",
        );
    }
    add(url, data);
  }
  for (const wasm of ["rive.wasm", "rive_fallback.wasm"])
    add("/" + wasm, readFileSync(join(root, "node_modules/@rive-app/canvas", wasm)));
  assert(scripts.length > 0 && scripts.every((url) => out[url]));
  assert(Object.keys(out).some((url) => url.includes("en_US-large")));
  return JSON.stringify({ scripts, doc, out }).replaceAll("<", "\\u003c");
}
const bundle =
  !existsSync(target) || process.argv.includes("--capture")
    ? capture()
    : read(target).match(/<script id="game" type="application\/json">([\s\S]*?)<\/script>/)[1];
const regular = read(preview);
const fields = {
  BUNDLE: bundle,
  MODEL: readFileSync(model, "base64"),
  SKIN: JSON.stringify(await compile("game.js")).replaceAll("<", "\\u003c"),
  BRIDGE: JSON.stringify(read(join(source, "offline.js"))).replaceAll("<", "\\u003c"),
  PLAYER: read(join(source, "player.js")),
  FONTS: regular.match(/@font-face\{[^}]*\}/g).join("\n"),
  LICENSES: regular.match(/<!-- ([\s\S]+) -->/)[1],
};
const html = read(join(source, "practice-shell.html")).replace(/@([A-Z]+)@/g, (_, name) => {
  assert(fields[name], name);
  return fields[name];
});
writeFileSync(target, html);
console.log(target, Buffer.byteLength(html), "bytes, offline game");
