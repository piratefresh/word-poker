// Ship the actual Expo practice route as a double-clickable, network-free demo.
// Reuse Regular's offline player and session fixture. The app itself loads this skin.
import assert from "node:assert/strict";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, basename, extname } from "node:path";
import { gzipSync } from "node:zlib";
import { transformSync } from "esbuild";
import { here, root } from "./studio.mjs";

const read = (file) => readFileSync(file, "utf8");
const expo = join(root, "apps/mobile/.expo/pinball-web");
const client = join(expo, "client");
const sibling = join(here, "../regular/source");
const scripts = [];
let css = "";
const doc = read(join(expo, "server/offline.html"))
  .replace(/<script src="([^"]+)"[^>]*><\/script>/g, (_, url) => {
    scripts.push(url);
    return "";
  })
  .replace(/<link [^>]+>/g, (node) => {
    if (node.includes('rel="stylesheet"')) css += read(client + node.match(/href="([^"]+)"/)[1]);
    return "";
  })
  .replace(/<script type="module">globalThis\.__EXPO_ROUTER_HYDRATE__=true;<\/script>/, "")
  .replace("</head>", "<style>" + css + "</style></head>");
const content = {
  ".js": "text/javascript",
  ".ttf": "font/ttf",
  ".wasm": "application/wasm",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".mp3": "audio/mpeg",
  ".glb": "model/gltf-binary",
  ".riv": "application/octet-stream",
};
const art = new Set([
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
  "preflop",
  "flop",
  "turn",
  "river",
  "nudge-1",
  "nudge-2",
  "nudge-3",
  "nudge-4",
]);
const out = {};
function add(url, bytes) {
  out[url] = [content[extname(url)], gzipSync(bytes, { level: 7 }).toString("base64")];
}
for (const file of readdirSync(client, { recursive: true }).sort()) {
  const url = "/" + file.replaceAll("\\", "/");
  const name = basename(file),
    ext = extname(name);
  if (!content[ext]) continue;
  if (
    !url.startsWith("/_expo/static/js/web/") &&
    !doc.includes(url) &&
    url !== "/canvaskit.wasm" &&
    !name.startsWith("pinball-") &&
    !art.has(name.split(".")[0])
  )
    continue;
  if (/^(tavern|street)-canvas-/.test(name)) continue;
  let bytes = readFileSync(join(client, file));
  if (ext === ".js") {
    let code = bytes.toString();
    // Point the router in this copy at its local /offline address and map
    // Metro's image, sound, and glTF references to the in-memory archive.
    if (name.startsWith("entry-"))
      code = transformSync(code, {
        loader: "js",
        minifyWhitespace: true,
        charset: "utf8",
        legalComments: "inline",
        define: {
          "window.location": "globalThis.practiceAddress",
          location: "globalThis.practiceAddress",
        },
      }).code;
    bytes = code.replace(
      /(uri:|exports=)(["'])(\/assets\/[^"']+\.(?:png|jpe?g|webp|glb|mp3))\2/g,
      (_, key, quote, asset) => key + "globalThis.resolveGameAsset(" + JSON.stringify(asset) + ")",
    );
  }
  add(url, bytes);
}
for (const wasm of ["rive.wasm", "rive_fallback.wasm"])
  add("/" + wasm, readFileSync(join(root, "node_modules/@rive-app/canvas", wasm)));
assert(scripts.length && scripts.every((url) => out[url]));
assert(Object.keys(out).some((url) => url.endsWith(".glb")));
const ready =
  "const watch=new MutationObserver(()=>{if(document.querySelector('[data-testid=table-scene-ready],[data-testid=table-scene-failed],[data-testid=pinball-poster]')){parent.gameResources.state();watch.disconnect()}});watch.observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['data-testid']});";
// Keep the demo's selection private, including when file URLs have no storage.
const preferences = `{
  const data = new Map([["offline-skin", "pinball-orbit"]]);
  Object.defineProperty(window, "localStorage", { value: {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: key => data.delete(key)
  }});
}`;
const safe = (data) => JSON.stringify(data).replaceAll("<", "\\u003c");
const regular = read(join(here, "../regular/index.html"));
const fields = {
  BUNDLE: safe({ doc, scripts, out }),
  MODEL: "",
  SKIN: safe(ready),
  BRIDGE: safe(preferences + read(join(sibling, "offline.js"))),
  PLAYER: read(join(sibling, "player.js")),
  FONTS: regular.match(/@font-face\{[^}]*\}/g).join("\n"),
  LICENSES: regular.match(/<!-- ([\s\S]+) -->/)[1],
};
const html = read(join(sibling, "practice-shell.html"))
  .replaceAll("Regular", "Pinball Orbit")
  .replace("#523029,#241417 51%,#120c11", "#34204f,#15122f 51%,#09081a")
  .replaceAll("#291b18", "#110c28")
  .replaceAll("#3e2624", "#27203f")
  .replaceAll("#67432e", "#483866")
  .replace("#0d8055,#06523c 65%,#033325", "#43296a,#25183e 65%,#17102c")
  .replace("@MODEL@", "")
  .replace(/@([A-Z]+)@/g, (_, key) => {
    assert(fields[key], key);
    return fields[key];
  });
writeFileSync(join(here, "practice.html"), html);
console.log("Packaged", Object.keys(out).length, "resources,", Buffer.byteLength(html), "bytes");
