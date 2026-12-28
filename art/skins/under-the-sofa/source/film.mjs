import { pose, step } from "./hand.mjs";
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
// button lift, tag selection and local confirmation have the same timing as in the viewer.
async function readFooter(page) {
  const region = page.locator("#resultScroll");
  const initial = await region.evaluate((s) => s.scrollTop);
  const header = page.locator("#resultHeader");
  await page.waitForSelector('#reviewJump[data-end="false"]');
  const startHeader = await header.screenshot();
  const end = await region.evaluate((s) => (s.scrollTop = s.scrollHeight - s.clientHeight));
  await page.waitForSelector('#reviewJump[data-end="true"]');
  const endHeader = await header.screenshot();
  const footer = await page.locator("#afterHand").screenshot();
  await region.evaluate((s, y) => (s.scrollTop = y), initial);
  await page.evaluate(
    async ({ images, end }) => {
      const [controls, startHeader, endHeader] = await Promise.all(images.map(async (src) => {
        const img = new Image();
        img.src = "data:image/png;base64," + src;
        await img.decode();
        return img;
      }));
      window.actions = { controls, startHeader, endHeader, end: 2 * end };
    },
    { images: [footer, startHeader, endHeader].map((buf) => buf.toString("base64")), end },
  );
  return end;
}

async function filmReview(page) {
  const end = await readFooter(page);
  const beats = new Map([
    [7 * rate, '.rating-chip input[value="4"]'],
    [8 * rate + 20, "#more"],
    [9 * rate + 18, "#tags button:nth-child(4)"],
    [12 * rate + 18, "#sendRating"],
  ]);
  let previous,
    step = 0;
  return async (frame) => {
    if (frame < 7 * rate || frame >= 14 * rate + 1) return;
    if (beats.has(frame)) {
      step = 0;
      await page.evaluate(
        ({ selector, end }) => {
          const scroll = document.getElementById("resultScroll");
          const main = document.querySelector("main");
          if (selector.startsWith(".rating-chip")) {
            scroll.scrollTop = end;
            // Resume touch feedback without replaying the screen's entrance at the cut.
            document.getElementById("score").style.animation = "none";
            main.classList.remove("proof");
          }
          document.querySelector(selector).click();
          const tracks = document.getElementById("resultContent").getAnimations({ subtree: true });
          for (const anim of tracks) anim.pause();
          window.poseReview = (ms) => {
            for (const anim of tracks) anim.currentTime = ms;
          };
        },
        { selector: beats.get(frame), end },
      );
    }
    const message = "Love those ears!";
    const typed = frame - 10 * rate;
    // Drive the real counter with local input events. Keep the caret out of this deterministic take.
    if (typed >= 0 && typed % 6 === 0 && typed / 6 < message.length) {
      await page.locator("#note").evaluate(
        (el, value) => {
          el.value = value;
          el.dispatchEvent(new Event("input", { bubbles: true }));
        },
        message.slice(0, 1 + typed / 6),
      );
      previous = await page.screenshot();
    }
    if (step <= 22) {
      await page.evaluate((ms) => window.poseReview(ms), (step * 1000) / rate);
      previous = await page.screenshot();
    }
    step++;
    if (frame === 14 * rate) {
      assert.ok(await page.isVisible("#thanks"));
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
  const duration = results ? 23 : 14;
  // Open on the unobstructed win. Deal with the ordinary rack and Raise panel,
  // then repeat at the same speed over the player's word and loop back to the violet card.
  const hand = Array.from({ length: duration * rate }, (_, i) => {
    const t = i / rate;
    if (t < 2.8) return [Math.min(219, Math.max(117, 117 + i - 18)), null];
    const play = (i - 168) / rate;
    if (play >= 5.5 && play < 6.65) return [117, "raise"];
    if (play >= 9.7) return [219, "payout"];
    const at = play >= 6.65 ? play - 0.6 : play;
    return [pose(at), step(at).screen];
  });
  const { index, name, width, height } = screen;
  const file = (results ? "results-" : "") + name;
  const page = await openPreview(browser, screen);
  if (results) {
    await page.selectOption("#street", "results", { force: true });
    await page.waitForSelector('#score[data-ready="' + name + '-results"]');
  }
  const feedback = results ? await filmReview(page) : null;
  await page.evaluate(
    async ({ index, name, rate, results, hand }) => {
      const { table, data, render } = window.proof;
      const scene = table.gl.domElement;
      const ui = {};
      for (const state of results
        ? ["next", "final", "payout", "xp", "sit-loss"]
        : ["preflop", "flop", "turn", "river", "raise", "final", "payout"]) {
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
      window.recordFrame = (i) => {
        const t = i / rate;
        const ramp = (start, length) => Math.min(1, Math.max(0, (t - start) / length));
        function show(ctx, p, card) {
          table.draw(p, card === "raise" ? 1 : card === "sit-loss" ? 2 : 0);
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
            show(front, 117 + 102 * ramp(0.1, 1.7), "final");
            dissolve(1.8, 0.2, 219, "payout");
          } else if (t < 3.1) {
            show(front, 219, "payout");
          } else if (t < 7 || (t >= 16.75 && t < 20.2)) {
            const win = t < 7;
            const open = win ? 3.1 : 16.75;
            const p = ramp(open, 1.14);
            if (p !== lastScore) {
              render(index, win ? 219 : 117, p);
              lastScore = p;
            }
            const smooth = (at, duration) => {
              const x = ramp(at, duration);
              return x * x * (3 - 2 * x);
            };
            const { controls, end, startHeader, endHeader } = window.actions;
            const y = Math.round(start + (end - start) * smooth(win ? 5.48 : 18.7, 0.84));
            const opacity = smooth(open, 0.16);
            if (opacity < 1) show(front, win ? 219 : 117, win ? "payout" : "xp");
            front.globalAlpha = opacity;
            front.drawImage(y >= end - 4 ? endHeader : startHeader, 0, 0);
            const h = scene.height - bar.height;
            front.drawImage(score, 0, bar.height + y, scene.width, h, 0, bar.height, scene.width, h);
            front.globalAlpha = ramp(open + 0.74, 0.2);
            front.drawImage(controls, 0, scene.height + end - y - controls.height);
          } else if (t < 14.3) {
            front.globalAlpha = 1;
            front.drawImage(window.lastReview, 0, 0);
            dissolve(14.1, 0.2, 1, "next");
          } else if (t < 16.75) {
            // A short dip to burgundy separates the alternate outcome of this hand.
            if (t < 15.6) show(front, 1, "next");
            else show(front, 117, "xp");
            front.fillStyle = "#180d19";
            front.globalAlpha = t < 15.6 ? ramp(15.4, 0.2) : 1 - ramp(15.6, 0.2);
            front.fillRect(0, 0, scene.width, scene.height);
          } else if (t < 21.6) {
            front.globalAlpha = 1;
            front.drawImage(window.satOut, 0, 0);
            dissolve(21.4, 0.2, 1, "sit-loss");
          } else {
            show(front, 1, "sit-loss");
          }
        } else {
          const [pose, ui] = hand[i];
          show(front, pose, ui);
          if (t < 2.8) dissolve(2.55, 0.25, 1, "preflop");
          else if (t < 12.5) dissolve(12.3, 0.2, 219, "payout");
          else dissolve(13.65, 0.35, 117);
        }
        return front.canvas.toDataURL("image/png").split(",")[1];
      };
    },
    { index, name, rate, results, hand },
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
      "-profile:v",
      "high",
      "-level:v",
      "4.2",
      "-maxrate",
      "12M",
      "-bufsize",
      "20M",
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
      "title=Word Poker · Under the sofa · " + file,
      tmp,
    ],
    { windowsHide: true, stdio: ["pipe", "ignore", "inherit"] },
  );
  const done = once(encoder, "close");
  encoder.stdin.on("error", (err) => console.error("Encoder", err.message));
  try {
    let buf;
    for (let frame = 0; frame < duration * rate; frame++) {
      const t = frame / rate;
      const staticHand =
        !results &&
        frame > 0 &&
        hand[frame][0] === hand[frame - 1][0] &&
        hand[frame][1] === hand[frame - 1][1] &&
        !(t >= 2.55 && t <= 2.8) &&
        !(t >= 12.3 && t <= 12.5) &&
        t < 13.65;
      const staticResult =
        results && ((t > 2 && t < 3.1) || (t > 4.27 && t < 5.48) || (t > 6.35 && t < 7) ||
          (t > 14.32 && t < 15.4) || (t > 15.8 && t < 16.75) || (t > 17.92 && t < 18.7) ||
          (t > 19.57 && t < 20.2) || (t > 20.2 && t < 21.4) || t > 21.62);
      if (results && frame === 16 * rate) {
        await page.evaluate(() => document.querySelector("main").classList.add("proof"));
        await page.selectOption("#street", "loss", { force: true });
        await page.waitForSelector('#score[data-ready="' + name + '-loss"]');
        await readFooter(page);
      }
      if (results && frame === 20 * rate + 12) {
        await page.evaluate(() => {
          document.getElementById("resultScroll").scrollTop = window.actions.end / 2;
          document.getElementById("sitOut").click();
        });
        assert.equal(await page.getAttribute("#sitOut", "aria-pressed"), "true");
        await page.evaluate(async (data) => {
          const still = new Image();
          still.src = "data:image/png;base64," + data;
          await still.decode();
          window.satOut = still;
        }, (await page.screenshot()).toString("base64"));
      }
      if (results && frame === 21 * rate + 24) {
        await page.evaluate(() => document.getElementById("resultDeal").click());
        assert.equal(await page.inputValue("#street"), "sit-loss");
      }
      if (!staticHand && !staticResult)
        buf =
          (feedback && (await feedback(frame))) ||
          Buffer.from(await page.evaluate((i) => window.recordFrame(i), frame), "base64");
      if (!results && frame === 12 * rate) writeFileSync(join(output, name + ".png"), buf);
      if (results && frame === 14 * rate) {
        await page.evaluate(() => document.getElementById("resultDeal").click());
        assert.equal(await page.inputValue("#street"), "next");
      }
      if (!encoder.stdin.write(buf)) await once(encoder.stdin, "drain");
      if (!(frame % (2 * rate))) console.log(file, frame / rate, "s");
    }
  } finally {
    encoder.stdin.end();
    assert.deepEqual(page.issues, []);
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
  assert.equal(stream.r_frame_rate, rate + "/1");
  const stamps = execFileSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-select_streams",
      "v:0",
      "-of",
      "csv=p=0",
      "-show_entries",
      "frame=best_effort_timestamp_time",
      tmp,
    ],
    { encoding: "utf8", windowsHide: true },
  )
    .split(/\r?\n/)
    .map(parseFloat)
    .filter(Number.isFinite);
  assert.equal(stamps.length, rate * duration);
  stamps.forEach((t, i) => assert.ok(Math.abs(t - i / rate) < 0.000002));
  const header = readFileSync(tmp);
  assert.ok(header.indexOf("moov") < header.indexOf("mdat"));
  copyFileSync(tmp, join(output, file + ".mp4"));
  console.log(file, JSON.stringify(info));
}

async function sheets(browser) {
  const screen = { width: 1752, height: 1016, index: 1 };
  const page = await openPreview(browser, screen, true, { deviceScaleFactor: 1 });
  const original = join(here, "../../table-scene-revisions/renders/sofa-portrait-win.png");
  await page.evaluate(
    async ({ before, after, budget }) => {
      const { data, table } = window.proof;
      const take = (pose) => {
        table.draw(pose || 117, !pose);
        return table.gl.domElement.toDataURL();
      };
      const raise = take(0);
      const clean = take(219);
      document.querySelector("main").hidden = true;
      document.getElementById("field").style.display = "none";
      const sheet = document.createElement("article");
      sheet.id = "sheet";
      sheet.innerHTML = `
      <style>
        #sheet{padding:24px 38px 30px;display:grid;grid-template-columns:390px 390px 844px;column-gap:26px;row-gap:20px}
        #sheet header{display:flex;align-items:center;gap:20px;grid-column:1/-1;height:64px;border-bottom:1px solid var(--line);padding-bottom:16px}
        #sheet header svg{width:33px;height:33px;color:var(--gold)}
        #sheet h1{font-size:44px;margin:0 10px 0 -8px}
        #sheet .eyebrow{font-size:14px}
        #sheet header p{margin-left:auto;color:#ffcfaf;font-size:16px}
        #sheet figure{margin:0}
        #sheet figcaption{height:34px;font-size:18px;font-weight:600;display:flex;justify-content:space-between}
        #sheet figcaption span{font-weight:500;font-size:15px;color:var(--faded)}
        #sheet picture{position:relative;display:block;height:844px;border-radius:19px;overflow:hidden;box-shadow:0 0 0 1px #ffdeb72c}
        #sheet img{display:block;width:100%;height:100%;position:absolute;inset:0}
        #sheet section picture{height:390px}
        #sheet section figure+figure{margin-top:30px}
      </style>
      <header><svg><use href="#sofaMark"/></svg><h1>Under the sofa</h1>
        <div class="eyebrow">Word Poker <b>/</b> Skins <b>/</b> STO-1340</div>
        <p></p>
      </header>
      <figure><figcaption>Sofa study<span>390 × 844</span></figcaption><picture><img><img></picture></figure>
      <figure><figcaption>The bunnies duck<span>390 × 844</span></figcaption><picture><img></picture></figure>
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
      before: "data:image/png;base64," + readFileSync(original, "base64"),
      after: "data:image/png;base64," + readFileSync(join(output, "portrait.png"), "base64"),
      budget: (() => {
        const { asset, portrait, landscape } = JSON.parse(readFileSync(join(output, "measurements.json")));
        return (
          (asset.bytes / 1e6).toFixed(2) +
          " MB GLB     ·     " +
          asset.uniqueTriangles.toLocaleString("en-US") +
          " triangles     ·     " +
          Math.max(portrait.regular.calls, landscape.regular.calls) +
          " draw calls"
        );
      })(),
    },
  );
  async function capture(name) {
    await page.screenshot({ path: join(output, name + ".png") });
  }
  await capture("comparison");
  for (const review of [false, true]) {
    const names = review
      ? ["portrait-actions", "portrait-details", "landscape-details", "landscape-confirmation"]
      : ["portrait", "portrait-loss", "landscape", "landscape-loss"];
    await page.evaluate(
      async ({ review, images }) => {
        const sheet = document.getElementById("sheet");
        sheet.querySelector("h1").textContent = review ? "Hand review" : "Hand results";
        sheet.querySelector("header p").textContent = review
          ? "Under the sofa   ·   Rate the hand"
          : "Under the sofa   ·   Two outcomes for hand #1";
        const captions = review
          ? ["After scrolling", "Tell us more", "Four out of five", "Confirmation and sit out"]
          : ["WIND   ·   22 points", "IN   ·   4 points", "You win $700", "Jay wins $700"];
        await Promise.all(
          [...sheet.querySelectorAll("figure")].map(async (el, i) => {
            el.querySelector("figcaption").firstChild.nodeValue = captions[i];
            const img = new Image();
            img.src = images[i];
            await img.decode();
            el.querySelector("picture").replaceChildren(img);
          }),
        );
      },
      {
        review,
        images: names.map(
          (key) =>
            "data:image/png;base64," + readFileSync(join(output, "results-" + key + ".png"), "base64"),
        ),
      },
    );
    await capture(review ? "hand-review" : "results");
  }
  await page.setViewportSize({ width: 1752, height: 866 });
  await page.evaluate(
    async (steps) => {
      const sheet = document.getElementById("sheet");
      sheet.querySelector("h1").textContent = "Under the sofa";
      sheet.querySelector("header p").textContent = "One hand on the violet card";
      sheet.querySelector("section").remove();
      const template = sheet.querySelector("figure");
      sheet.querySelectorAll("figure").forEach((el) => el.remove());
      sheet.style.gridTemplateColumns = "repeat(5,314px)";
      const { data, table } = window.proof;
      table.setView(0);
      for (const [screen, frame, label, detail] of steps) {
        const plate = new Image();
        plate.src = data.ui["portrait-" + screen];
        await plate.decode();
        const item = template.cloneNode(true);
        const caption = item.querySelector("figcaption");
        caption.firstChild.nodeValue = label;
        caption.lastElementChild.textContent = detail;
        const canvas = document.createElement("canvas");
        canvas.width = 780;
        canvas.height = 1688;
        canvas.style.width = "100%";
        const ctx = canvas.getContext("2d");
        ctx.save();
        ctx.translate(780, 0);
        ctx.rotate(Math.PI / 2);
        table.draw(frame);
        ctx.drawImage(table.gl.domElement, 0, 0);
        ctx.restore();
        ctx.drawImage(plate, 0, 0);
        const picture = item.querySelector("picture");
        picture.style.height = "679.5px";
        picture.replaceChildren(canvas);
        sheet.append(item);
      }
    },
    [
      ["preflop", 1, "Preflop", "Opening deal"],
      ["flop", 39, "Flop", "Three tiles"],
      ["turn", 78, "Turn", "Fourth tile"],
      ["river", 117, "River", "Fifth tile"],
      ["final", 219, "Win", "Bunnies duck"],
    ],
  );
  await capture("streets");
  assert.deepEqual(page.issues, []);
  await page.close();
}

const browser = await launch();
try {
  const target = process.argv[2];
  for (const screen of screens) {
    if (!target || target === screen.name) await record(browser, screen);
    if (!target || target === "results" || target === "results-" + screen.name)
      await record(browser, screen, true);
  }
  if (!target || target === "sheets") await sheets(browser);
} finally {
  await browser.close();
}
