import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { archive } from "../../regular/source/pack.mjs";
import { compile, here, model, review, root, screens, source, work } from "./studio.mjs";

const preview = join(here, "index.html");
const regular = readFileSync(join(here, "../regular/index.html"), "utf8");
const assets = join(root, "apps/mobile/assets");
const { ui, action, wager } = archive();
const advance = {},
  still = {};
const audio = Object.fromEntries(
  ["flipper", "bumper", "shot"].map((id) => [
    id,
    "data:audio/mpeg;base64," +
      readFileSync(join(assets, "sounds", "pinball-" + id + ".mp3"), "base64"),
  ]),
);

function capture(key, png) {
  if (!existsSync(png)) {
    const saved = readFileSync(preview, "utf8").match(
      /id="data" type="application\/json">(.*?)<\/script>/s,
    );
    const image = JSON.parse(saved[1]).ui[key];
    if (!image) throw Error("Run play-test.mjs to capture " + key);
    return image;
  }
  const buf = execFileSync(
    "ffmpeg",
    ["-loglevel", "error", "-i", png, "-c:v", "libwebp", "-lossless", "1", "-f", "webp", "pipe:1"],
    { windowsHide: true, maxBuffer: 8_000_000 },
  );
  return "data:image/webp;base64," + buf.toString("base64");
}

for (const { name, width, height } of screens) {
  delete ui[name + "-payout"];
  delete action[name + "-payout"];
  ui[name + "-win"] = capture(name + "-win", join(work, name, "score.png"));
  for (const move of ["check", "call", "bet", "raise", "all-in"]) {
    const key = name + "-move-" + move;
    ui[key] = capture(key, join(work, name + "-" + move, "move.png"));
  }
  const size = Math.min(400, width * 0.59, height - 116);
  advance[name] = [(width - 160) / 2, (height + size - 50) / 2, 160, 50];
  for (const id of ["rest", "lit", "raise"]) {
    const suffix = id === "rest" ? "" : "-" + id;
    const file = join(assets, "images/ui/pinball-" + name + suffix + ".webp");
    still[name + "-" + id] = "data:image/webp;base64," + readFileSync(file, "base64");
  }
}

const fields = {
  ASSETS: JSON.stringify({
    ui,
    action,
    wager,
    advance,
    still,
    audio,
    glb: readFileSync(model, "base64"),
  }).replaceAll("<", "\\u003c"),
  ENGINE: (await compile("viewer.js")).replace(/<\/script/gi, "<\\/script"),
  CSS: readFileSync(join(source, "preview.css"), "utf8"),
  ICON:
    "data:image/png;base64," + readFileSync(join(review, "icon.png"), "base64"),
  FONTS: regular.match(/@font-face\{[^}]*\}/g).join("\n"),
  LICENSES: regular.match(/<!-- ([\s\S]+) -->/)[1],
};
const html = readFileSync(join(source, "preview.html"), "utf8").replace(/@([A-Z]+)@/g, (_, key) => {
  if (!fields[key]) throw new Error("Missing " + key);
  return fields[key];
});
writeFileSync(preview, html);
console.log(preview, Buffer.byteLength(html), "bytes, offline");
