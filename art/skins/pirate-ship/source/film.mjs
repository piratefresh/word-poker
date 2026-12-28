// Record the local GLB, captured game and live review controls at 2x.
import assert from "node:assert/strict";
import { once } from "node:events";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { launch, openPreview, here, scratch, screens } from "./pack.mjs";

const output = join(here, "review");
mkdirSync(output, { recursive: true });
mkdirSync(scratch, { recursive: true });
const rate = 60;

// Record the DOM controls themselves. Seek their CSS animations in frame increments so the
// coin lift, tag selection and local confirmation have the same timing as in the viewer.
async function filmReview(page) {
  const region = page.locator("#resultScroll");
  const initial = await region.evaluate((s) => s.scrollTop);
  const end = await region.evaluate((s) => (s.scrollTop = s.scrollHeight - s.clientHeight));
  const footer = await page.locator("#afterHand").screenshot();
  await region.evaluate((s, y) => (s.scrollTop = y), initial);
  await page.evaluate(
    async ({ image, end }) => {
      const controls = new Image();
      controls.src = "data:image/png;base64," + image;
      await controls.decode();
      window.actions = { controls, end: 2 * end };
    },
    { image: footer.toString("base64"), end },
  );
  const beats = new Map([
    [7 * rate, '.coin input[value="4"]'],
    [8 * rate + 20, "#more"],
    [9 * rate + 30, "#tags button:nth-child(2)"],
    [11 * rate + 12, "#sendRating"],
  ]);
  let previous,
    step = 0;
  return async (frame) => {
    if (frame < 7 * rate || frame >= 12 * rate + 40) return;
    if (beats.has(frame)) {
      step = 0;
      await page.evaluate(
        ({ selector, end }) => {
          const scroll = document.getElementById("resultScroll");
          const main = document.querySelector("main");
          if (selector.startsWith(".coin")) {
            scroll.scrollTop = end;
            // Resume touch feedback without replaying the screen's entrance at the cut.
            document.getElementById("score").style.animation = "none";
            main.classList.remove("proof");
          }
          document.querySelector(selector).click();
          const tracks = document.getElementById("paper").getAnimations({ subtree: true });
          for (const anim of tracks) anim.pause();
          window.poseReview = (ms) => {
            for (const anim of tracks) anim.currentTime = ms;
          };
        },
        { selector: beats.get(frame), end },
      );
    }
    if (step <= 22) {
      await page.evaluate((ms) => window.poseReview(ms), (step * 1000) / rate);
      previous = await page.screenshot();
    }
    step++;
    if (frame === 12 * rate + 39) {
      await page.evaluate(async (data) => {
        const still = new Image();
        still.src = "data:image/png;base64," + data;
        await still.decode();
        window.lastReview = still;
      }, previous.toString("base64"));
    }
    return previous;
  };
}

async function record(browser, screen, results = false) {
  const duration = results ? 14 : 12;
  const { index, name, width, height } = screen;
  const file = (results ? "results-" : "") + name;
  const page = await openPreview(browser, screen);
  if (results) {
    await page.selectOption("#street", "results", { force: true });
    await page.waitForSelector('#score[data-ready="' + name + '-results"]');
  }
  const feedback = results ? await filmReview(page) : null;
  await page.evaluate(
    async ({ index, name, rate, results }) => {
      const { table, data, render } = window.proof;
      const scene = table.gl.domElement;
      const ui = {};
      for (const state of [results ? "next" : "river", "final", "payout"]) {
        const img = new Image();
        img.src = data.ui[name + "-" + state];
        await img.decode();
        if (img.naturalWidth !== scene.width || img.naturalHeight !== scene.height)
          throw Error("Plate size mismatch");
        ui[state] = img;
      }
      function layer() {
        const el = document.createElement("canvas");
        el.width = scene.width;
        el.height = scene.height;
        return el.getContext("2d", { alpha: false, willReadFrequently: true });
      }
      const front = layer(),
        rear = layer();
      const score = document.getElementById("resultSheet");
      const bar = document.getElementById("resultHeader");
      const start = 2 * document.getElementById("resultScroll").scrollTop;
      let lastScore = -1;
      // The first take holds the final hand for the reveal, then cuts to the actual dimmed overlay.
      // A second, unobstructed take plays the same one-shot. The water clock never stops or rewinds.
      window.recordFrame = (i) => {
        const t = i / rate;
        const ramp = (start, length) => Math.min(1, Math.max(0, (t - start) / length));
        function show(ctx, p, card) {
          if (results) table.draw(Math.min(t, 3.1) + Math.max(0, t - 12.84), p);
          else render(index, t, p);
          ctx.globalAlpha = 1;
          ctx.drawImage(scene, 0, 0);
          if (card) ctx.drawImage(ui[card], 0, 0);
        }
        function dissolve(start, length, p, card) {
          const a = ramp(start, length);
          if (a === 0) return;
          show(rear, p, card);
          front.globalAlpha = a * a * (3 - 2 * a);
          front.drawImage(rear.canvas, 0, 0);
        }
        if (results) {
          if (t < 2) {
            show(front, ramp(0.1, table.seconds), "final");
            dissolve(1.8, 0.2, 1, "payout");
          } else if (t < 3.1) {
            show(front, 1, "payout");
          } else if (t < 7) {
            const p = ramp(3.1, 1.14);
            if (p !== lastScore) {
              render(index, 3.1, p);
              lastScore = p;
            }
            const smooth = (at, duration) => {
              const x = ramp(at, duration);
              return x * x * (3 - 2 * x);
            };
            const { controls, end } = window.actions;
            const y = Math.round(start + (end - start) * smooth(5.48, 0.84));
            const opacity = smooth(3.1, 0.16);
            if (opacity < 1) show(front, 1, "payout");
            front.globalAlpha = opacity;
            front.drawImage(bar, 0, 0);
            const h = scene.height - bar.height;
            front.drawImage(score, 0, bar.height + y, scene.width, h, 0, bar.height, scene.width, h);
            front.globalAlpha = ramp(4, 0.22);
            front.drawImage(controls, 0, scene.height + end - y - controls.height);
          } else if (t < 12.84) {
            front.globalAlpha = 1;
            front.drawImage(window.lastReview, 0, 0);
            dissolve(12.68, 0.16, 0, "next");
          } else {
            show(front, 0, "next");
          }
        } else if (t < 1.5) {
          show(front, 0, "river");
        } else if (t < 5) {
          show(front, ramp(2.4, table.seconds), "final");
          dissolve(4.8, 0.2, 1, "payout");
        } else if (t < 6.6) {
          show(front, 1, "payout");
          dissolve(6.34, 0.26, 0);
        } else if (t < 11.2) {
          show(front, ramp(7.85, table.seconds));
          dissolve(10.98, 0.22, 0);
        } else {
          show(front, 0);
          dissolve(11.2, 0.24, 0, "river");
        }
        return front.canvas.toDataURL("image/png").split(",")[1];
      };
    },
    { index, name, rate, results },
  );
  const tmp = join(scratch, file + "-master.mp4");
  const encoder = spawn(
    "ffmpeg",
    [
      "-loglevel",
      "error",
      "-y",
      "-f",
      "image2pipe",
      "-framerate",
      String(rate),
      "-vcodec",
      "png",
      "-i",
      "pipe:0",
      "-an",
      "-vf",
      "scale=out_color_matrix=bt709,format=yuv420p",
      "-colorspace",
      "bt709",
      "-color_primaries",
      "bt709",
      "-color_trc",
      "bt709",
      "-c:v",
      "libx264",
      "-preset",
      "slow",
      "-crf",
      "16",
      "-g",
      String(rate * 2),
      "-threads",
      "5",
      "-movflags",
      "+faststart",
      "-metadata",
      "title=Word Poker · Pirate ship · " + file,
      tmp,
    ],
    { windowsHide: true, stdio: ["pipe", "ignore", "inherit"] },
  );
  const done = once(encoder, "close");
  encoder.stdin.on("error", (err) => console.error("Encoder", err.message));
  try {
    for (let frame = 0; frame < duration * rate; frame++) {
      const buf =
        (feedback && (await feedback(frame))) ||
        Buffer.from(await page.evaluate((i) => window.recordFrame(i), frame), "base64");
      if (!results && frame === 4 * rate) writeFileSync(join(output, name + ".png"), buf);
      if (!encoder.stdin.write(buf)) await once(encoder.stdin, "drain");
      if (!(frame % (2 * rate))) console.log(file, frame / rate, "s");
    }
  } finally {
    encoder.stdin.end();
    await page.close();
  }
  const [code] = await done;
  assert.equal(code, 0);
  const info = JSON.parse(
    execFileSync(
      "ffprobe",
      [
        "-v",
        "error",
        "-of",
        "json",
        "-show_entries",
        "stream=width,height,codec_name,pix_fmt,nb_frames,duration,r_frame_rate:format=size",
        tmp,
      ],
      { windowsHide: true, encoding: "utf8" },
    ),
  );
  assert.equal(info.streams.length, 1);
  const stream = info.streams[0];
  assert.equal(stream.width, 2 * width);
  assert.equal(stream.height, 2 * height);
  assert.equal(stream.codec_name, "h264");
  assert.equal(stream.pix_fmt, "yuv420p");
  assert.equal(+stream.duration, duration);
  assert.equal(+stream.nb_frames, duration * rate);
  const header = readFileSync(tmp);
  assert.ok(header.indexOf("moov") < header.indexOf("mdat"));
  copyFileSync(tmp, join(output, file + ".mp4"));
  console.log(file, JSON.stringify(info));
}

async function compare(browser, results = false) {
  const screen = { width: 1752, height: 1016, index: 1 };
  const page = await openPreview(browser, screen, true, { deviceScaleFactor: 1 });
  const original = join(here, "source/blockout.webp");
  await page.evaluate(
    async ({ before, after, budget }) => {
      const { data, table, render } = window.proof;
      const take = (pose) => {
        render(1, 4, pose);
        return table.gl.domElement.toDataURL();
      };
      const raise = take(0);
      const clean = take(1);
      document.querySelector("main").hidden = true;
      document.getElementById("rose").style.display = "none";
      const sheet = document.createElement("article");
      sheet.id = "sheet";
      sheet.innerHTML = `
      <style>
        #sheet{padding:24px 38px 30px;display:grid;grid-template-columns:390px 390px 844px;column-gap:26px;row-gap:20px}
        #sheet header{display:flex;align-items:center;gap:20px;grid-column:1/-1;height:64px;border-bottom:1px solid var(--line);padding-bottom:16px}
        #sheet header svg{width:33px;height:33px;color:var(--gold)}
        #sheet h1{font-size:44px;margin:0 10px 0 -8px}
        #sheet .eyebrow{font-size:14px}
        #sheet header p{margin-left:auto;color:#c1d3e0;font-size:16px}
        #sheet figure{margin:0}
        #sheet figcaption{height:34px;font-size:18px;font-weight:600;display:flex;justify-content:space-between}
        #sheet figcaption span{font-weight:500;font-size:15px;color:var(--faded)}
        #sheet picture{position:relative;display:block;height:844px;border-radius:19px;overflow:hidden;box-shadow:0 0 0 1px #ffdeb72c}
        #sheet img{display:block;width:100%;height:100%;position:absolute;inset:0}
        #sheet section picture{height:390px}
        #sheet section figure+figure{margin-top:30px}
      </style>
      <header><svg><use href="#compass"/></svg><h1>Pirate ship</h1>
        <div class="eyebrow">Word Poker <b>/</b> Skins <b>/</b> STO-1337</div>
        <p></p>
      </header>
      <figure><figcaption>Original blockout<span>390 × 844</span></figcaption><picture><img><img></picture></figure>
      <figure><figcaption>Updated skin<span>390 × 844</span></figcaption><picture><img></picture></figure>
      <section>
        <figure><figcaption>Raise panel<span>844 × 390</span></figcaption><picture><img><img></picture></figure>
        <figure><figcaption>Win with game UI hidden<span>844 × 390</span></figcaption><picture><img></picture></figure>
      </section>`;
      document.body.append(sheet);
      sheet.querySelector("header p").textContent = budget;
      const images = [before, data.ui["portrait-final"], after, raise, data.ui["landscape-raise"], clean];
      await Promise.all(
        [...sheet.querySelectorAll("img")].map((img, i) => {
          img.src = images[i];
          return img.decode();
        }),
      );
      await document.fonts.ready;
    },
    {
      before: "data:image/webp;base64," + readFileSync(original, "base64"),
      after: "data:image/png;base64," + readFileSync(join(output, "portrait.png"), "base64"),
      budget: (() => {
        const { asset, portrait, landscape } = JSON.parse(readFileSync(join(output, "measurements.json")));
        return (
          (asset.bytes / 1e6).toFixed(2) +
          " MB GLB     ·     " +
          asset.uniqueTriangles.toLocaleString("en-US") +
          " triangles     ·     " +
          Math.max(portrait.peak.calls, landscape.peak.calls) +
          " peak draw calls"
        );
      })(),
    },
  );
  if (!results) await page.screenshot({ path: join(output, "comparison.png") });
  else
    for (const controls of [false, true]) {
      const views = controls
        ? ["portrait-actions", "landscape-review", "landscape-details"]
        : ["portrait", "landscape", "landscape-actions"];
      await page.evaluate(
        async ({ controls, views }) => {
          const sheet = document.getElementById("sheet");
          sheet.querySelector("h1").textContent = controls ? "Hand review" : "Hand results";
          sheet.querySelector("header p").textContent = controls
            ? "Pirate ship   ·   Hand #1"
            : "WIND · 22 points · $1,040 across two pots · +$700 net";
          const meta = window.proof.data.results["portrait-results"];
          let before = meta.original;
          if (controls) {
            // Reproduce the first Pirate study with the stock footer at the bottom of the scroll.
            const picture = document.createElement("canvas");
            picture.width = 780;
            picture.height = 1688;
            const c = picture.getContext("2d");
            for (const src of [meta.deck, meta.foreground]) {
              const img = new Image();
              img.src = src;
              await img.decode();
              const header = meta.header * 2,
                h = picture.height - header;
              c.drawImage(img, 0, 0, img.width, header, 0, 0, img.width, header);
              c.drawImage(img, 0, img.height - h, img.width, h, 0, header, img.width, h);
            }
            before = picture.toDataURL();
          }
          const labels = controls
            ? ["Previous preview", "New controls", "Four coins", "Tell us more"]
            : ["Current game", "Pirate ship", "Landscape", "After scrolling"];
          const images = [before, ...views];
          await Promise.all(
            [...sheet.querySelectorAll("figure")].map(async (figure, i) => {
              const label = figure.querySelector("figcaption");
              label.firstChild.nodeValue = labels[i];
              const picture = figure.querySelector("picture");
              const img = new Image();
              img.src = images[i];
              if (!i) img.style.height = "auto";
              await img.decode();
              picture.replaceChildren(img);
            }),
          );
        },
        {
          controls,
          views: views.map(
            (suffix) =>
              "data:image/png;base64," + readFileSync(join(output, "results-" + suffix + ".png"), "base64"),
          ),
        },
      );
      await page.screenshot({ path: join(output, controls ? "hand-review.png" : "results.png") });
    }
  assert.deepEqual(page.issues, []);
  await page.close();
}

const browser = await launch();
try {
  const target = process.argv[2];
  for (const screen of screens) {
    if (!target || target === screen.name) await record(browser, screen);
    if (!target || target === "results") await record(browser, screen, true);
  }
  if (!target || target === "compare") await compare(browser);
  if (!target || target === "results" || target === "results-compare") await compare(browser, true);
} finally {
  await browser.close();
}
