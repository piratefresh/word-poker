// Fixed-step render of the glTF at 2x with the game's captured transparent HUD.
// Two game views show the taps and win. A third film compares each confirmed move.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { bare, here, launch, review, root, screens } from "./studio.mjs";

const html = readFileSync(join(here, "index.html"), "utf8");
const { ui } = JSON.parse(html.match(/id="data" type="application\/json">(.*?)<\/script>/s)[1]);
const rate = 60;
const cues = {
  solar: 12,
  ice: 32,
  run: 58,
  bump: 207,
  orbit: 242,
  kick: 293,
  flick: 327,
  final: 376,
  win: 442,
};
function runSounds(start) {
  return [["flipper", start + 13, 0.26], ...[28, 79, 102].map((f) => ["bumper", start + f, 0.26])];
}
const sounds = [
  ["bumper", cues.solar],
  ["bumper", cues.ice],
  ...runSounds(cues.run),
  ["bumper", cues.bump],
  ["flipper", cues.kick],
  ["flipper", cues.flick],
  ["shot", cues.win, 0.4],
];
const frames = cues.win + 156;
const time = (frame, at, len) => (frame < at || frame >= at + len ? 0 : (frame - at) / rate);
const sound = (id) => join(root, "apps/mobile/assets/sounds", "pinball-" + id + ".mp3");
function video(file, length, sounds) {
  const tracks = sounds.map(
    ([, at, volume = 0.34], i) =>
      "[" +
      (i + 1) +
      ":a]adelay=" +
      Math.round((at * 1000) / rate) +
      ":all=1,volume=" +
      volume +
      "[a" +
      i +
      "]",
  );
  const mix =
    sounds.map((_, i) => "[a" + i + "]").join("") +
    "amix=inputs=" +
    sounds.length +
    ":normalize=0,apad=whole_len=" +
    (length * 48000) / rate +
    "[audio]";
  return spawn(
    "ffmpeg",
    [
      "-v",
      "error",
      "-y",
      "-f",
      "image2pipe",
      "-framerate",
      String(rate),
      "-vcodec",
      "mjpeg",
      "-i",
      "pipe:0",
      ...sounds.flatMap(([id]) => ["-i", sound(id)]),
      "-filter_complex",
      [...tracks, mix].join(";"),
      "-map",
      "0:v",
      "-map",
      "[audio]",
      "-c:v",
      "libx264",
      "-crf",
      "15",
      "-vf",
      "scale=out_color_matrix=bt709",
      "-colorspace",
      "bt709",
      "-color_primaries",
      "bt709",
      "-color_trc",
      "bt709",
      "-threads",
      "4",
      "-pix_fmt",
      "yuv420p",
      "-preset",
      "fast",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      "-movflags",
      "+faststart",
      file,
    ],
    { stdio: ["pipe", "ignore", "inherit"], windowsHide: true },
  );
}

function overview() {
  const sequence = [];
  for (let i = 0; i < frames; i++) {
    const win = Math.min(84, Math.max(0, i - cues.win)) / rate;
    const pose = {
      hand: 1.2,
      win,
      solar: time(i, cues.solar, 22),
      ice: time(i, cues.ice, 22),
      allIn: time(i, cues.run, 136),
      bump: time(i, cues.bump, 26),
      kick: time(i, cues.kick, 20),
      flick: time(i, cues.flick, 35),
      orbit: time(i, cues.orbit, 45),
    };
    const stage = i < cues.final ? "river" : i < cues.win ? "final" : "win";
    sequence.push({ pose, stage });
  }
  return { sequence, sounds };
}

function actions() {
  const sequence = [];
  const sounds = [];
  const moves = [
    ["move-check", "Check", "A quick kick from the right flipper", "kick", 24, 20],
    ["move-call", "Call", "A short hop off the left flipper", "flick", 0, 35],
    ["move-bet", "Bet", "The star sends the ball back to the flipper", "bet", 24, 40],
    ["move-raise", "Raise", "A bank shot off the gold bumper and the star", "raise", 0, 52],
    ["move-all-in", "All-in", "Around the top rail, into blue and out of gold", "allIn", 0, 136],
    ["flop", "Flop", "Three targets light up below the star", "hand", 0, 24],
    ["turn", "Turn", "The planet tips and the moons swing around", "hand", 24, 24],
    ["river", "River", "The star turns one notch", "hand", 48, 24],
    ["win", "Win", "The jackpot lights the whole cabinet", "win", 72, 84],
  ];
  for (const [index, [key, title, text, clip, hand, duration]] of moves.entries()) {
    const lead = 31;
    const start = sequence.length + lead;
    if (clip === "bet") sounds.push(["bumper", start + 13, 0.26]);
    if (clip === "raise") sounds.push(["bumper", start + 18, 0.26]);
    if (clip === "allIn") sounds.push(...runSounds(start));
    if (clip === "win") sounds.push(["shot", start, 0.4]);
    const label = { title, text, index, count: moves.length };
    for (let i = -lead; i < duration + (clip === "win" ? 60 : 39); i++) {
      const pose = { hand: hand / rate };
      const at = Math.max(0, Math.min(duration, i)) / rate;
      if (clip === "hand") pose.hand += at;
      else pose[clip] = at;
      const stage = clip === "win" && i < 0 ? "final" : key;
      sequence.push({ pose, stage, label });
    }
  }
  return { sequence, sounds };
}

async function render(browser, screen, film = overview()) {
  const { name } = screen;
  const { sequence, sounds } = film;
  const comparison = !!sequence[0].label;
  const file = comparison ? "actions" : name;
  const page = await bare(browser, screen);
  const stages = new Set(sequence.map((frame) => frame.stage));
  const images = Object.fromEntries([...stages].map((s) => [s, ui[name + "-" + s]]));
  if (comparison) {
    await page.addStyleTag({ content: html.match(/@font-face\{[^}]*\}/g).join("\n") });
    images.icon = html.match(/rel="icon" href="(.*?)"/)[1];
  }
  await page.evaluate(async (images) => {
    const plates = {};
    for (const [key, src] of Object.entries(images)) {
      const img = new Image();
      img.src = src;
      await img.decode();
      plates[key] = img;
    }
    const view = machine.gl.domElement;
    const canvas = document.createElement("canvas");
    canvas.width = view.width;
    canvas.height = images.icon ? 950 : view.height;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (images.icon)
      await Promise.all([
        document.fonts.load("60px Lilita"),
        document.fonts.load("500 32px Rubik"),
      ]);
    function caption({ title, text, index, count }) {
      const bg = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
      bg.addColorStop(0, "#302040");
      bg.addColorStop(0.55, "#151129");
      bg.addColorStop(1, "#0d132a");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.beginPath();
      ctx.arc(109, 88, 55, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(plates.icon, 54, 33, 110, 110);
      ctx.restore();
      ctx.font = "61px Lilita";
      ctx.fillStyle = "#ffda86";
      ctx.fillText(title, 196, 86);
      ctx.font = "500 32px Rubik";
      ctx.fillStyle = "#fff3df";
      ctx.fillText(text, 196, 133);
      ctx.font = "44px Lilita";
      ctx.textAlign = "right";
      ctx.fillText("Pinball Orbit", 1626, 83);
      ctx.textAlign = "left";
      for (let n = 0; n < count; n++) {
        ctx.fillStyle = n === index ? "#fff1b2" : n < index ? "#ec984a" : "#52435e";
        ctx.beginPath();
        ctx.arc(1360 + n * 32, 121, n === index ? 10 : 7, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.translate(40, 172);
      ctx.scale(1608 / view.width, 1608 / view.width);
      ctx.beginPath();
      ctx.roundRect(0, 0, view.width, view.height, 38);
      ctx.clip();
    }
    window.renderFrame = ({ pose, stage, label, still }) => {
      machine.draw(pose);
      ctx.save();
      if (label) caption(label);
      ctx.drawImage(view, 0, 0);
      if (stage === "win") {
        const t = Math.min(1, Math.max(0, (pose.win - 0.12) / 0.195));
        ctx.globalAlpha = 1 - (1 - t) ** 3;
      }
      ctx.drawImage(plates[stage], 0, 0, view.width, view.height);
      ctx.restore();
      return canvas.toDataURL(still ? "image/png" : "image/jpeg", 0.975).split(",")[1];
    };
  }, images);
  const encoder = video(join(review, file + ".mp4"), sequence.length, sounds);
  const done = once(encoder, "close");
  let prior, pixels;
  try {
    for (const [i, data] of sequence.entries()) {
      const key = JSON.stringify(data);
      if (prior !== key) {
        pixels = Buffer.from(await page.evaluate((x) => window.renderFrame(x), data), "base64");
        prior = key;
      }
      if (!comparison && (i === 0 || i === cues.win + 84)) {
        const png = await page.evaluate((x) => window.renderFrame(x), { ...data, still: true });
        writeFileSync(join(review, name + (i ? "-win" : "") + ".png"), Buffer.from(png, "base64"));
      }
      if (!encoder.stdin.write(pixels)) await once(encoder.stdin, "drain");
    }
  } finally {
    encoder.stdin.end();
    await page.close();
  }
  const [code] = await done;
  if (code !== 0) throw new Error("Encoder exited " + code);
  console.log(file, sequence.length, "frames at", rate, "fps");
}
const browser = await launch();
try {
  await render(
    browser,
    screens.find((screen) => screen.wide),
    actions(),
  );
  if (!process.argv.includes("--actions"))
    for (const screen of screens) await render(browser, screen);
} finally {
  await browser.close();
}
