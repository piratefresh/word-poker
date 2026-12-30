// Compose review stills at exact game proportions and render a close-up strip directly from the rig.
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { bare, launch, preview, review, screens, work } from "./studio.mjs";
import { cues, hammer, sample, station } from "./hand.mjs";

const faces = readFileSync(preview, "utf8")
  .match(/@font-face\{[^}]*\}/g)
  .join("\n");
const style =
  faces +
  String.raw`
*{box-sizing:border-box}
body{margin:0;padding:0 40px 40px;background:
  radial-gradient(ellipse at 18% -9%,#492e2c 0%,transparent 58%),
  radial-gradient(ellipse at 80% 63%,#3d261b 0%,transparent 48%),#190f14;color:#fff0d0;font:500 19px Rubik}
header,header>div,figcaption,.strip{display:flex;align-items:center}
header,figcaption{justify-content:space-between}
header{height:120px;border-bottom:1px solid #ffdb9f36;margin-bottom:23px}
header>div{gap:14px;font:33px Lilita;color:#ffce62}
.logo{display:inline-flex;margin-right:4px}
i{display:block;padding:3px 0 1px;text-align:center;border-radius:7px;box-shadow:0 5px 0 #aa541f,0 8px 10px #1e070aae,inset 0 1px 0 white;background:#ffefd3;font:25px Lilita;width:34px;height:37px;color:#411c0b;transform:rotate(-10deg) translateY(1px)}
i+i{background:#ffc04d;transform:rotate(8deg)}
h1{margin:0 0 0 15px;padding-left:29px;font:46px/1 Lilita;border-left:1px solid #ffdda751;color:#ffe7c7;text-shadow:0 3px 0 #744328}
header span{font:500 22px Rubik;color:#e5c6ab}
section{display:grid;grid-template-columns:390px 390px 844px;gap:28px}
article{display:flex;flex-direction:column;justify-content:space-between}
figure{margin:0}
figcaption{height:42px;padding:0 1px 12px;font:27px Lilita}
small{color:#ddb79a;font:500 18px Rubik}
img{display:block;width:100%;border-radius:20px;box-shadow:0 0 0 1px #ffce864a,0 7px 19px #14070883}
article img{height:390px}
.strip{gap:20px}
.strip img{width:320px;height:358px;border-radius:15px}
.strip figcaption{height:auto;padding:18px 0 2px;justify-content:center;gap:12px}
.strip small{color:#ffcb74}
.board{display:grid;grid-template-columns:repeat(3,1fr);gap:35px 25px;padding-top:6px}
.board figcaption{height:48px;font-size:31px;padding:0 4px 14px;gap:15px}
.board figcaption b{color:#ffbf54;font:27px Lilita}
.board figcaption small{margin-left:auto;font-size:21px;font-variant-numeric:tabular-nums}
.board img{aspect-ratio:4/3}
.board small.zero{color:#ffcc68}

`;
const photo = (name, original = false) =>
  "data:image/png;base64," + readFileSync(join(original ? work : review, name + ".png"), "base64");
// Use the original, continuous gameplay recordings for the overview.
const hits = JSON.parse(readFileSync(join(review, "contact-frames.json"), "utf8"));
function gameFrame(view, frame) {
  const png = execFileSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-nostdin",
      "-ss",
      String(frame / 60),
      "-i",
      join(review, view + ".mp4"),
      "-frames:v",
      "1",
      "-f",
      "image2pipe",
      "-c:v",
      "png",
      "pipe:1",
    ],
    { windowsHide: true, maxBuffer: 8 * 1024 * 1024 },
  );
  if (!png.length) throw Error("Missing gameplay frame " + view + " / " + frame);
  return "data:image/png;base64," + png.toString("base64");
}
const fig = (src, title, note) =>
  "<figure><figcaption>" +
  title +
  "<small>" +
  note +
  '</small></figcaption><img src="' +
  src +
  '"></figure>';

async function save(browser, key, title, body) {
  const page = await browser.newPage({ viewport: { width: 1760, height: 640 } });
  const header =
    '<header><div><b class="logo"><i>W</i><i>P</i></b>Word Poker<h1>Regular</h1></div><span>' +
    title +
    "</span></header>";
  await page.setContent(
    '<!doctype html><meta charset="utf-8"><style>' + style + "</style>" + header + body,
  );
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((im) => im.decode()));
  });
  const height = await page.evaluate(() => Math.ceil(document.body.getBoundingClientRect().height));
  await page.setViewportSize({ width: 1760, height });
  await page.screenshot({ path: join(review, key + ".png"), fullPage: true });
  await page.close();
}

async function detail(browser) {
  const page = await bare(browser, screens[1], 3);
  const photos = [];
  for (const [title, time] of [
    ["First slam", cues[1].at + hammer + 8 / 60],
    ["Two thirds", station("turn")],
    ["One third", station("river")],
    ["Empty", station("final")],
    ["Win toast", station("win")],
  ]) {
    const src = await page.evaluate(
      ({ time, hand, win }) => {
        const s = table.views[1];
        const obj = s.scene.getObjectByName("WideJug");
        const p = obj.position,
          k = obj.scale.x;
        s.frame(1.77 / k, p.x + 0.12 * k, p.y + 0.025 * k, -0.09, -0.14, 0.67 * k);
        table.draw(time, win, 0, hand);
        const canvas = document.createElement("canvas");
        canvas.width = 640;
        canvas.height = 716;
        const ctx = canvas.getContext("2d");
        ctx.imageSmoothingQuality = "high";
        const src = table.gl.domElement,
          crop = Math.round((src.height * 640) / 716);
        ctx.drawImage(src, (src.width - crop) / 2, 0, crop, src.height, 0, 0, 640, 716);
        return canvas.toDataURL();
      },
      { time, ...sample(time) },
    );
    photos.push(
      '<figure><img src="' +
        src +
        '"><figcaption><small>0' +
        (photos.length + 1) +
        "</small>" +
        title +
        "</figcaption></figure>",
    );
  }
  await page.close();
  return '<div class="strip">' + photos.join("") + "</div>";
}

async function storyboard(browser, sequence = false) {
  const page = await bare(browser, screens[1], 3);
  const cuts = sequence
    ? [
        [9, "Arrival"],
        [27, "First slam"],
        [34, "Foam breaks"],
        [81, "Lift"],
        [91, "Leaving the frame"],
        [112, "Offscreen sip"],
        [136, "Return"],
        [144, "Over the table"],
        [153, "Two thirds full"],
      ]
    : [
        [-10, "Held high"],
        [0, "Impact"],
        [6, "Foam breaks"],
        [11, "Droplets rise"],
        [20, "Over the rim"],
        [48, "At rest"],
      ];
  const frames = await page.evaluate(
    ({ cuts, hammer, sequence }) => {
      const view = table.views[1];
      const jug = view.scene.getObjectByName("WideJug");
      const p = jug.position,
        k = jug.scale.x;
      // All cuts use the same viewpoint and ground line.
      view.frame(1.95 / k, p.x + 0.13 * k, p.y + 0.02 * k, 0.29, 0.43, 0.776 * k);
      const src = table.gl.domElement;
      const canvas = document.createElement("canvas");
      canvas.width = 1088;
      canvas.height = 816;
      const context = canvas.getContext("2d");
      context.imageSmoothingQuality = "high";
      const w = (src.height * 4) / 3;
      return cuts.map(([f]) => {
        const time = (sequence ? 0 : hammer) + f / 60;
        table.draw(time, 0, 0, time);
        context.drawImage(src, (src.width - w) / 2, 0, w, src.height, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL();
      });
    },
    { cuts, hammer, sequence },
  );
  await page.close();
  return (
    '<div class="board">' +
    cuts
      .map(([f, title], i) => {
        const ms = Math.round((f * 1000) / 60);
        const label = sequence
          ? (f / 60).toFixed(2) + " s"
          : ms === 0
            ? "0 ms"
            : (ms < 0 ? "−" : "+") + Math.abs(ms) + " ms";
        return (
          "<figure><figcaption><b>0" +
          (i + 1) +
          "</b>" +
          title +
          '<small class="' +
          ((sequence ? f === 27 || f === 153 : ms === 0) ? "zero" : "") +
          '">' +
          label +
          '</small></figcaption><img src="' +
          frames[i] +
          '"></figure>'
        );
      })
      .join("") +
    "</div>"
  );
}

const browser = await launch();
try {
  await save(
    browser,
    "overview",
    "Offline practice   ·   Recorded gameplay",
    "<section>" +
      fig(gameFrame("portrait", 83), "Preflop", "Clear table") +
      fig(gameFrame("portrait", hits.portrait[0] + 7), "Flop", "First slam") +
      "<article>" +
      fig(gameFrame("landscape", hits.landscape[1] + 124), "Turn", "After the first sip") +
      fig(gameFrame("landscape", hits.landscape[4] - 20), "Win", "WIND   ·   22 pts") +
      "</article></section>",
  );
  await save(
    browser,
    "comparison",
    "Same hand on the flop",
    "<section>" +
      fig(photo("portrait-original-game", true), "Original 2D", "Portrait") +
      fig(photo("portrait-game"), "Regular 3D", "Portrait") +
      "<article>" +
      fig(photo("landscape-original-game", true), "Original 2D", "Landscape") +
      fig(photo("landscape-game"), "Regular 3D", "Landscape") +
      "</article></section>",
  );
  await save(browser, "jug", "The beer jug", await detail(browser));
  await save(browser, "first-hit", "First slam   ·   60 fps", await storyboard(browser));
  await save(browser, "storyboard", "First slam and sip   ·   60 fps", await storyboard(browser, true));
} finally {
  await browser.close();
}
