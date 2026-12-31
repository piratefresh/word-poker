// Render the actual GLB and the unscaled practice hand, one deterministic frame at a time.
import { spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { once } from "node:events";
import { join } from "node:path";
import { bare, launch, open, preview, review, root, screens, work, json } from "./studio.mjs";
import { cues, hammer, length, sample, station, landing, sipStarts } from "./hand.mjs";
import { contact, knock, offsets, rate, drink, drinkLead } from "./knock.mjs";

// The app covers GPU startup with the same camera. Its picker reuses the wide view.
async function tableStill(browser, screen) {
  const page = await bare(browser, screen);
  const image = await page.evaluate((index) => {
    const view = table.views[index];
    const jug = view.scene.getObjectByName((index ? "Wide" : "Tall") + "Jug");
    jug.visible = false;
    table.draw(0, 0, 0, 0);
    return table.gl.domElement.toDataURL("image/webp", 0.92);
  }, screen.index);
  const file = screen.index ? "regular-table.webp" : "regular-table-portrait.webp";
  writeFileSync(join(root, "apps/mobile/assets/images/table-skins", file), Buffer.from(image.split(",")[1], "base64"));
  await page.close();
}

async function stills(browser, screen) {
  const page = await open(browser, screen);
  for (const [key, seconds, ui] of [
    ["preflop", 0, true],
    ["clean", station("flop"), false],
    ["slam", cues[1].at + hammer + 6 / 60, true],
    ["game", station("flop"), true],
    ["sip", cues[3].at + 11 / 60, true],
    ["away", cues[3].at + 0.67, true],
    ["river", station("river"), true],
    ["win", station("win"), false],
    ["winner", station("win"), true],
    ["raise", station("river"), true],
    ["original", station("flop"), true],
  ]) {
    await page.evaluate(
      async ({ key, seconds, ui }) => {
        const show = document.querySelector("#game");
        if (show.checked !== ui) show.click();
        if (key === "original") proof.original(true);
        proof.seek(seconds, key === "raise" ? key : null);
        await document.querySelector("#hud").decode();
        await document.querySelector("#fallback").decode();
      },
      { key, seconds, ui },
    );
    const path = join(
      key === "original" ? work : review,
      screen.name + "-" + key + (key === "original" ? "-game" : "") + ".png",
    );
    await page.screenshot({ path });
  }
  if (page.issues.length) throw Error(page.issues.join("\n"));
  await page.close();
}

function encoder(name, fps, close, frames = fps * length, impacts = contact) {
  const track = new Float32Array(Math.round((rate * frames) / fps));
  for (const [i, time] of impacts.entries()) {
    const clip = knock(name === "hammer" ? 0 : i);
    if (name !== "hammer" && i > 0 && i < 4)
      track.set(drink(i - 1), Math.round((time - drinkLead) * rate));
    const start = Math.round(time * rate);
    if (name === "hammer" && i === 1) {
      // Match the lower pitch of the preview during a slow replay.
      for (let n = 0; n * 0.78 < clip.length - 1; n++) {
        const k = Math.floor(n * 0.78);
        track[start + n] = clip[k] + (clip[k + 1] - clip[k]) * (n * 0.78 - k);
      }
    } else track.set(clip, start);
  }
  const soundtrack = join(work, name + "-hits.f32");
  writeFileSync(soundtrack, Buffer.from(track.buffer));
  const ratio = close ? "scale=1920:1080:" : "scale=";
  const filter =
    ratio +
    "in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709:flags=lanczos,format=yuv420p";
  return spawn(
    "ffmpeg",
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-f",
      "image2pipe",
      "-framerate",
      String(fps),
      "-vcodec",
      "mjpeg",
      "-i",
      "pipe:0",
      "-f",
      "f32le",
      "-ar",
      String(rate),
      "-ac",
      "1",
      "-i",
      soundtrack,
      "-af",
      "volume=-0.65dB",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-vf",
      filter,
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
      "-preset",
      "medium",
      "-crf",
      "15",
      "-threads",
      "6",
      "-g",
      String(fps * 2),
      "-movflags",
      "+faststart",
      "-metadata",
      "title=Word Poker · Regular · " + name,
      join(review, name + ".mp4"),
    ],
    { windowsHide: true, stdio: ["pipe", "ignore", "inherit"] },
  );
}

// The compositor can present a given WebGL frame one or two refreshes
// after its animation timestamp. Match the lower hoop at contact against
// the nearby frames in each recording before placing the audio sample.
async function findHits(browser, screen, expected, files) {
  const page = await bare(browser, screen);
  const frames = [];
  try {
    for (const [i, estimate] of expected.entries()) {
      const first = Math.round(estimate) - 2;
      const candidates = files
        .slice(first, first + 6)
        .map((file) => "data:image/jpeg;base64," + readFileSync(file, "base64"));
      const match = await page.evaluate(
        async ({ candidates, pose, wide }) => {
          const [x, y, w, h] = (wide ? [40, 206, 87, 53] : [289, 462, 63, 39]).map((v) => 2 * v);
          const scratch = document.createElement("canvas");
          scratch.width = w;
          scratch.height = h;
          const ctx = scratch.getContext("2d", { willReadFrequently: true });
          function crop(image) {
            ctx.drawImage(image, x, y, w, h, 0, 0, w, h);
            return ctx.getImageData(0, 0, w, h).data;
          }
          table.draw(0, pose.win, 0, pose.hand);
          const model = crop(table.gl.domElement);
          let best = Infinity,
            index = 0;
          for (const [j, data] of candidates.entries()) {
            const image = new Image();
            image.src = data;
            await image.decode();
            const frame = crop(image);
            let delta = 0;
            for (let n = 0; n < model.length; n += 4)
              delta +=
                Math.abs(model[n] - frame[n]) +
                Math.abs(model[n + 1] - frame[n + 1]) +
                Math.abs(model[n + 2] - frame[n + 2]);
            if (delta < best) {
              best = delta;
              index = j;
            }
          }
          return index;
        },
        { candidates, pose: sample(contact[i]), wide: screen.index },
      );
      frames.push(first + match);
    }
  } finally {
    await page.close();
  }
  return frames;
}

// The local Expo integration run supplies real frames and real timestamps.
// Frames can arrive out of order. Repeat each frame only until its successor.
async function live(browser, screen) {
  const { name } = screen;
  const folder = join(work, "practice", name);
  const { frames, starts } = json(join(folder, "take.json"));
  const order = frames.map((at, i) => ({ at, i })).sort((a, b) => a.at - b.at);
  const start = order[0].at,
    fps = 60;
  const count = Math.round(((order.at(-1).at - start) * fps) / 1000) + 1;
  let j = 0;
  const files = Array.from({ length: count }, (_, f) => {
    const time = start + ((f + 0.5) * 1000) / fps;
    while (j + 1 < order.length && order[j + 1].at <= time) j++;
    return join(folder, order[j].i + ".jpg");
  });
  const expected = offsets.map((d, i) => (d + (starts[cues[i + 1].phase] - start) / 1000) * fps + 1);
  const hits = await findHits(browser, screen, expected, files);
  const impacts = hits.map((frame) => frame / fps);
  console.log("practice", name, count, "frames. Contact frames", hits);
  await encodeLive(name, files, impacts, fps);
  const index = join(review, "contact-frames.json");
  const framesByView = existsSync(index) ? json(index) : {};
  framesByView[name] = hits;
  writeFileSync(index, JSON.stringify(framesByView, null, 2) + "\n");
  // A continuous full-speed excerpt for reviewing the entrance in context.
  // Preserve the live deal, checked action, opponent responses and first sip.
  const from = Math.max(0, hits[0] - 132);
  const to = Math.min(count, hits[1] + 69);
  const excerpt = hits.slice(0, 2).map((f) => (f - from) / fps);
  const clip = name === "portrait" ? "portrait-slam" : "gameplay-slam";
  await encodeLive(clip, files.slice(from, to), excerpt, fps);
  if (name === "portrait" && starts.closed) {
    // The poker controller owns this entire interaction. Show the stationary
    // jug just before opening, under the sliding panel and after dismissal.
    const from = Math.floor(((starts.raise - start) / 1000 - 0.58) * fps);
    const to = Math.ceil(((starts.closed - start) / 1000 + 0.26) * fps);
    await encodeLive("wager", files.slice(from, to), [], fps);
  }
}

async function encodeLive(name, files, impacts, fps) {
  const proc = encoder(name, fps, false, files.length, impacts);
  const done = once(proc, "close");
  try {
    for (const file of files) {
      const frame = readFileSync(file);
      if (!proc.stdin.write(frame)) await once(proc.stdin, "drain");
    }
  } finally {
    proc.stdin.end();
  }
  const [code] = await done;
  if (code !== 0) throw Error("Encoding " + name + " failed");
}

// A single locked-off reference take. The same hand and win clocks as
// gameplay, with half a second of reading time between the pickups.
const holdTime = 0.5;
const leadIn = 0.35;
const winAt = leadIn + 6.6 + holdTime * 3 + 0.25;
const refHits = [
  leadIn + hammer,
  ...sipStarts.map((t, i) => leadIn + t + holdTime * (i + 1) + landing),
  winAt + offsets.at(-1),
];
function closeup(time) {
  let hand = Math.max(0, time - leadIn);
  for (const start of sipStarts) if (hand > start) hand = Math.max(start, hand - holdTime);
  return { hand: Math.min(hand, 6.6), win: Math.min(1.65, Math.max(0, time - winAt)), layout: 0 };
}

async function film(browser, screen, name) {
  const reference = name === "offscreen",
    slam = name === "hammer";
  const page = await bare(browser, screen, 3);
  if (slam) {
    const fonts = readFileSync(preview, "utf8")
      .match(/@font-face\{[^}]*\}/g)
      .join("\n");
    await page.addStyleTag({ content: fonts });
    await page.evaluate(() => document.fonts.load("600 33px Rubik").then(() => true));
  }
  await page.evaluate(
    ({ index, slam, reference }) => {
      const gl = table.gl.domElement;
      const capture = document.createElement("canvas");
      capture.height = gl.height;
      capture.width = (gl.height * 16) / 9;
      const ctx = capture.getContext("2d", { alpha: false, willReadFrequently: true });
      function tag(slow) {
        const text = slow ? "¼×   Slow motion" : "1×   Real time";
        ctx.save();
        ctx.font = "600 33px Rubik";
        const w = ctx.measureText(text).width + 54;
        ctx.translate(58, capture.height - 117);
        ctx.beginPath();
        ctx.roundRect(0, 0, w, 68, 18);
        ctx.fillStyle = "rgba(33,14,16,.84)";
        ctx.fill();
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = "rgba(247,199,120,.42)";
        ctx.stroke();
        ctx.fillStyle = "#ffcf76";
        ctx.fillText(text, 27, 46);
        ctx.restore();
      }
      window.renderShot = ({ hand, win, layout, time, slow }) => {
        const s = table.views[index];
        const jug = s.scene.getObjectByName("WideJug");
        const p = jug.position,
          k = jug.scale.x;
        if (reference) {
          s.frame(1.95 / k, p.x + 0.13 * k, p.y + 0.02 * k, 0.29, 0.43, 0.776 * k);
        } else if (slam) {
          // Both takes are locked off, so the only movement is the jug.
          if (slow) s.frame(1.94 / k, p.x + 0.13 * k, p.y + 0.02 * k, 0.255, 0.465, 0.766 * k);
          else s.frame(1.9 / k, p.x + 0.13 * k, p.y + 0.02 * k, 0.07, 0.3, 0.728 * k);
        } else {
          // Hold the camera until the jug has landed. Then orbit past
          // the handle and look into the empty barrel at the end.
          const u = Math.max(0, (time - 2.75) / 13.25);
          const a = (2 * Math.PI * (u < 0.12 ? (u * u) / 0.24 : u - 0.06)) / 0.94;
          const yaw = 0.52 * Math.sin(a - 0.56);
          const tilt = 0.19 + 0.21 * Math.sin(a + 0.65);
          const zoom = 1.38 + 0.045 * (1 - Math.cos(a));
          s.frame((1.25 * zoom) / k, p.x + 0.13 * k, p.y + 0.018 * k, yaw, tilt, 0.78 * k);
        }
        table.draw(time, win, layout, hand);
        ctx.drawImage(gl, Math.round((capture.width - gl.width) / 2), 0);
        if (slam) tag(slow);
        return capture.toDataURL("image/jpeg", 0.988).split(",")[1];
      };
    },
    { index: screen.index, slam, reference },
  );
  const fps = 60;
  const lead = 0.45,
    cut = 2.1;
  const count = reference
    ? Math.round(fps * (winAt + 1.95))
    : slam
      ? Math.round(fps * 7.1)
      : fps * length;
  const proc = encoder(
    name,
    fps,
    true,
    count,
    reference ? refHits : slam ? [lead + hammer, cut + 4 * hammer] : contact,
  );
  const done = once(proc, "close");
  try {
    for (let f = 0; f < count; f++) {
      const time = f / fps;
      const slow = slam && time >= cut;
      const pose = reference
        ? closeup(time)
        : slam
          ? {
              hand: Math.max(0, Math.min(1.2, slow ? (time - cut) * 0.25 : time - lead)),
              win: 0,
              layout: 0,
              slow,
            }
          : sample(time);
      const data = await page.evaluate((args) => window.renderShot(args), {
        ...pose,
        time: slam ? pose.hand : time,
      });
      if (!proc.stdin.write(Buffer.from(data, "base64"))) await once(proc.stdin, "drain");
      if (f % 240 === 0) console.log(name, time + " s");
    }
  } finally {
    proc.stdin.end();
    await page.close();
  }
  const [code] = await done;
  if (code !== 0) throw Error("Encoding " + name + " failed");
}

const requested = process.argv.slice(2);
const browser = await launch();
try {
  for (const screen of screens) {
    if (requested.includes("--table")) await tableStill(browser, screen);
    if (!requested.length || requested.includes("--stills")) await stills(browser, screen);
    // Only captures of the running game should write the two gameplay movies.
    if (requested.includes("--live") || requested.includes("--" + screen.name))
      await live(browser, screen);
  }
  if (!requested.length || requested.includes("--tankard")) await film(browser, screens[1], "tankard");
  if (!requested.length || requested.includes("--hammer")) await film(browser, screens[1], "hammer");
  if (!requested.length || requested.includes("--offscreen"))
    await film(browser, screens[1], "offscreen");
} finally {
  await browser.close();
}
