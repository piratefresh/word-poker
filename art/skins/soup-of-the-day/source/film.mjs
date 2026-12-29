import { readFileSync, copyFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { cues } from "../../hologram-table/source/hand.mjs";
import { launch, screens } from "../../hologram-table/source/pack.mjs";
import { work, review, root, open, json } from "./pack.mjs";

const browser = await launch();

async function gameplay() {
  for (const screen of screens) {
    const page = await open(browser, screen);
    for (const [phase, name] of [["river", "game"], ["win", "winner"]]) {
      const path = join(review, screen.name + "-" + name + ".png");
      const live = join(work, "game", screen.name + "-" + phase + "-live.png");
      if (existsSync(live) && process.argv.includes("--live")) {
        copyFileSync(live, path);
      } else {
        await page.evaluate(async (phase) => {
          window.proof.select(phase);
          await document.querySelector("#hud").decode();
        }, phase);
        await page.screenshot({ path });
      }
    }
    await page.close();
  }
}

async function overview() {
  const font = (p) => "url(data:font/ttf;base64," + readFileSync(join(root, p), "base64") + ")";
  const page = await browser.newPage({ viewport: { width: 1720, height: 1004 } });
  function panel(name, pose, title) {
    const dim = name === "portrait" ? "390 × 844" : "844 × 390";
    const image = readFileSync(join(review, name + "-" + pose + ".png"), "base64");
    return '<section class="' + name + '"><h2>' + title + '<span>' + dim +
      '</span></h2><div><img src="data:image/png;base64,' + image + '"></div></section>';
  }
  await page.setContent(`<style>
@font-face{font-family:Lilita;src:${font("node_modules/@expo-google-fonts/lilita-one/400Regular/LilitaOne_400Regular.ttf")}}
@font-face{font-family:Rubik;src:${font("apps/mobile/assets/fonts/rubik-semibold.ttf")}}
*{box-sizing:border-box;margin:0}body{margin:0 28px;color:#ffefd6;background:radial-gradient(ellipse at 32% 100%,#46263d 0,#26172e 65%,#1c1324 100%);font-family:Rubik}
header,main,h2{display:flex;align-items:center;justify-content:space-between}
header{height:86px;border-bottom:1px solid #ffefcd36;color:#ffb65b;font:15px Rubik;letter-spacing:2px}
h1{font:42px Lilita;letter-spacing:0;color:#ffefd6}
h2{font:18px Rubik;color:#fff0d4;height:46px}span{font:14px Rubik;color:#c8accc}
section{width:390px}div{position:relative;overflow:hidden;width:390px;height:844px;border-radius:20px;outline:1px solid #ffedc227;box-shadow:0 4px 16px #11081b45}
.landscape,.landscape div{width:844px}.landscape div{height:390px}img{position:absolute;inset:0;width:100%;height:100%}
article{display:grid;gap:18px}
</style><header><h1>Soup of the day</h1>WORD POKER &nbsp; / &nbsp; STO-1342</header><main>
${panel("portrait","game","River · gameplay")}
${panel("portrait","win","Rescue · clean")}
<article>${panel("landscape","winner","Winning hand · gameplay")}${panel("landscape","clean","Before the rescue · clean")}</article></main>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({path: join(review, "overview.png")});
  await page.close();
}

async function movie(screen) {
  const { name } = screen;
  const page = await open(browser, screen);
  const folder = join(work, "hd", name);
  const live = process.argv.includes("--live") && existsSync(join(folder, "take.json"));
  const encoder = spawn("ffmpeg", [
    "-v", "error", "-y", "-f", "image2pipe", "-framerate", "60", "-vcodec", "mjpeg", "-i", "pipe:0",
    "-an", "-vf", "scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p",
    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
    "-c:v", "libx264", "-profile:v", "high", "-level:v", "4.2", "-maxrate", "12M", "-bufsize", "20M",
    "-preset", "medium", "-crf", "16", "-threads", "6", "-g", "120", "-movflags", "+faststart",
    "-metadata", "title=Word Poker · Soup of the day · " + name, join(review, name + ".mp4"),
  ], { windowsHide: true, stdio: ["pipe", "ignore", "inherit"] });
  const closed = once(encoder, "close");
  let frames = 0;
  async function hold(jpeg, count = 1) {
    frames += count;
    for (let i = 0; i < count; i++) if (!encoder.stdin.write(jpeg)) await once(encoder.stdin, "drain");
  }
  try {
    await page.evaluate(async (live) => {
      const { table, select } = window.proof;
      const source = table.gl.domElement;
      const canvas = document.createElement("canvas");
      canvas.width = source.width;
      canvas.height = source.height;
      const ctx = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
      const hud = document.querySelector("#hud"), images = {};
      const plates = live ? [] : ["preflop", "flop", "turn", "river", "raise", "final"];
      for (const phase of [...plates, "win", "payout"]) {
        select(phase);
        await hud.decode();
        images[phase] = await createImageBitmap(hud);
      }
      window.capture = ([frame, phase, overlay]) => {
        table.draw(frame, phase === "raise" ? 1 : 0);
        ctx.globalAlpha = 1;
        ctx.drawImage(source, 0, 0);
        if (phase) ctx.drawImage(images[phase], 0, 0);
        if (overlay) {
          ctx.globalAlpha = overlay;
          ctx.drawImage(images.payout, 0, 0);
        }
        return canvas.toDataURL("image/jpeg", 0.985).split(",")[1];
      };
    }, live);
    const picture = async (f, phase, overlay) =>
      Buffer.from(await page.evaluate((args) => window.capture(args), [f, phase, overlay]), "base64");
    async function rescue(phase) {
      await hold(await picture(117, phase), phase ? 6 : 31);
      for (let f = 118; f < 219; f++) await hold(await picture(f, phase));
      await hold(await picture(219, phase), 48);
    }
    // First show the clean rescue. Then show the hand from its opening bet through the payout.
    await rescue(null);
    if (live) {
      // A Playwright recording of the CPU game. Hold real frames to their original timestamps.
      const { recording } = json(join(folder, "take.json"));
      let j = 0;
      const end = Math.round((recording.at(-1) - recording[0]) * 0.06);
      for (let i = 0; i <= end; i++) {
        const time = recording[0] + i * 1000 / 60;
        while (j + 1 < recording.length && recording[j + 1] <= time) j++;
        await hold(readFileSync(join(folder, j + ".jpg")));
      }
    } else {
      // Reproducible without the raw screen recording, using the offline plates in index.html.
      for (const { screen } of cues) {
        await hold(await picture(117, screen), 78);
        if (screen === "river") await hold(await picture(117, "raise"), 60);
      }
    }
    await rescue("win");
    for (let i = 1; i <= 12; i++) await hold(await picture(219, "win", i / 12));
    await hold(await picture(219, "payout"), 80);
  } finally {
    encoder.stdin.end();
    await page.close();
  }
  assert.equal((await closed)[0], 0);
  assert.deepEqual(page.issues, []);
  console.log(name, live ? "offline recording" : "captured streets", frames, "frames");
}

async function closeup() {
  const page = await open(browser, screens[1], "proof&clean");
  const encoder = spawn("ffmpeg", [
    "-v", "error", "-y", "-f", "image2pipe", "-framerate", "60", "-vcodec", "png", "-i", "pipe:0",
    "-vf", "tpad=start_mode=clone:start=30:stop_mode=clone:stop=92,format=bgra",
    "-c:v", "libwebp_anim", "-lossless", "1", "-compression_level", "3", "-loop", "0",
    join(review, "rescue.webp"),
  ], { windowsHide: true, stdio: ["pipe", "ignore", "inherit"] });
  const closed = once(encoder, "close");
  try {
    for (let frame = 117; frame <= 219; frame++) {
      const png = await page.evaluate((frame) => {
        const { table } = window.proof;
        const picture = document.createElement("canvas");
        picture.width = 844;
        picture.height = 390;
        table.draw(frame);
        picture.getContext("2d").drawImage(table.gl.domElement, 0, 0, 844, 390);
        return picture.toDataURL().split(",")[1];
      }, frame);
      if (!encoder.stdin.write(Buffer.from(png, "base64"))) await once(encoder.stdin, "drain");
    }
  } finally {
    encoder.stdin.end();
    await page.close();
  }
  assert.equal((await closed)[0], 0);
}

try {
  await gameplay();
  await overview();
  await closeup();
  if (!process.argv.includes("--stills")) {
    for (const screen of screens) await movie(screen);
  }
} finally {
  await browser.close();
}
