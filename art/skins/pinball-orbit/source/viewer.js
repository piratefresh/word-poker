import { mount } from "./scene.js";
import { pinballMotion } from "../../../../apps/mobile/src/components/screens/game/backdrop/pinball-motion";

const $ = (id) => document.getElementById(id);
const data = JSON.parse($("data").textContent);
$("data").remove();
const table = $("table");
const area = $("area");
const canvas = table.querySelector("canvas");
const rotate = matchMedia("(orientation: landscape)");
const preference = matchMedia("(prefers-reduced-motion: reduce)");
const sounds = Object.fromEntries(
  Object.entries(data.audio).map(([id, src]) => [id, new Audio(src)]),
);
const order = ["preflop", "flop", "turn", "river", "final", "win"];
const moves = {
  check: "flop",
  call: "preflop",
  bet: "flop",
  raise: "preflop",
  "all-in": "preflop",
};
const toys = { run: "allIn", gold: "solar", blue: "ice" };
const cues = {
  run: "Tap the ball to send it around again.",
  gold: "Try the gold bumper beside the letters.",
  blue: "Try the blue bumper beside the letters.",
  check: "The right flipper answers a check.",
  call: "The ball hops off the left flipper.",
  bet: "The ball springs back off the star.",
  raise: "A bank shot hits the gold bumper and the star.",
  "all-in": "Follow the ball from gold to blue and back.",
  flop: "Three targets light up the launch lane.",
  turn: "The planet tips as the moons advance.",
  river: "The star clicks into its next position.",
};
const pressed = (id, on) => $(id).setAttribute("aria-pressed", String(on));
let wide = rotate.matches;
let reduced = preference.matches;
let show = true,
  audible = true,
  stage = "river",
  scene;
let sample = null;
let clock = pinballMotion(hitSound);
let frame = 0,
  last = 0;
const name = () => (wide ? "landscape" : "portrait");
const key = () => name() + "-" + (moves[sample] ? "move-" + sample : stage);
const motion = () => !reduced && !!scene;
const bounds = () => (wide ? [844, 390] : [390, 844]);

function fit() {
  const [w, h] = bounds();
  const k = Math.min(2, area.clientWidth / w, area.clientHeight / h);
  table.style.width = w * k + "px";
  table.style.height = h * k + "px";
}

function hitSound(id, volume) {
  if (!audible || !motion() || !sounds[id]) return;
  const audio = sounds[id];
  audio.currentTime = 0;
  audio.volume = volume;
  audio.play().catch(() => {});
}
function silence() {
  for (const sound of Object.values(sounds)) sound.pause();
}

function present() {
  const win = stage === "win";
  $("stage").value = stage;
  $("move").value = sample || "win";
  $("replay-label").textContent = sample === "run" ? "Launch ball" : "Replay " + $("move").value;
  $("play").hidden = !show || win;
  $("score").hidden = !show || !win;
  if (!win && show) $("play").src = data.ui[key()];
  if (win && show) $("score").src = data.ui[key()];
  if (!scene) {
    $("score").style.opacity = "1";
    $("still").src =
      data.still[name() + "-" + (win ? "lit" : stage === "raise" ? "raise" : "rest")];
    $("still").hidden = false;
  }
  pressed("hud", show);
  pressed("motion", reduced);
  pressed("sound", audible);
  $("sound").disabled = !motion();
  $("tip").textContent = !scene
    ? "Still preview · WebGL is unavailable."
    : reduced
      ? "Reduced motion · Showing still poses."
      : sample && cues[sample]
        ? cues[sample]
        : win
          ? "The win lights hold until the next deal."
          : stage === "raise"
            ? "The right flipper clears the wager slider."
            : stage === "final"
              ? "Submit WIND to see the winning shot."
              : "Tap the ball to launch it, or try either bumper.";
}

function draw() {
  if (!scene) return;
  scene.draw(clock.pose);
  if (stage === "win" && show) {
    const t = motion() ? Math.max(0, Math.min(1, (clock.pose.win - 0.12) / 0.195)) : 1;
    $("score").style.opacity = String(1 - (1 - t) ** 3);
  }
}
function tick(now) {
  frame = 0;
  const pending = clock.step(last ? (now - last) / 1000 : 1 / 60);
  last = now;
  draw();
  if (pending && motion()) frame = requestAnimationFrame(tick);
  else last = 0;
}
function schedule() {
  if (!frame && motion()) frame = requestAnimationFrame(tick);
}
function state(phase) {
  return { id: phase, phase, handId: "preview", players: [], wordSubmission: stage === "final" };
}
function phase() {
  return ["raise", "wild", "sit", "final"].includes(stage) ? "river" : stage;
}
function sync(moving = motion()) {
  const celebratingWin = stage === "win";
  clock.sync(state(celebratingWin ? "payout" : phase()), {
    moving,
    wager: stage === "raise" ? "raise" : undefined,
    celebratingWin,
  });
}

function go(next, reset = false, clip = null) {
  const replay = next === "win";
  if (replay || reset || stage === "win" || sample) {
    clock = pinballMotion(hitSound);
    cancelAnimationFrame(frame);
    frame = last = 0;
    silence();
  }
  sample = clip;
  stage = next;
  if (reset && !moves[clip] && !toys[clip] && ["flop", "turn", "river"].includes(next)) {
    clock.sync(state(order[order.indexOf(next) - 1]), { moving: motion() });
  }
  if (replay) {
    clock.sync(state("river"), { moving: motion() });
    sync();
  } else {
    sync();
    if (moves[clip]) clock.act(clip);
    if (toys[clip]) clock.tap(toys[clip]);
  }
  present();
  draw();
  schedule();
}
function replay(clip) {
  go(toys[clip] ? "river" : moves[clip] || clip, true, clip);
}
function orient(value) {
  wide = value;
  scene?.orient(wide);
  fit();
  present();
  draw();
}
function setMotion(value) {
  reduced = value;
  if (reduced) {
    cancelAnimationFrame(frame);
    last = frame = 0;
    silence();
  }
  sync();
  present();
  draw();
}
function step(direction = 1) {
  const i = order.indexOf(stage);
  go(i < 0 ? "river" : order[(i + direction + order.length) % order.length]);
}

function fire(hit) {
  if (!motion() || !clock.tap(hit)) return;
  schedule();
}
function target(e) {
  const rect = table.getBoundingClientRect();
  const x = (e.clientX - rect.x) / rect.width,
    y = (e.clientY - rect.y) / rect.height;
  const [w, h] = bounds();
  function inside(box) {
    if (!box) return false;
    const [a, b, width, height] = box;
    return x * w >= a && y * h >= b && x * w <= a + width && y * h <= b + height;
  }
  if (stage === "win") return show && inside(data.advance[name()]) ? "deal" : null;
  if (show && inside(data.wager[key()])) return "raise";
  if (stage === "raise") return show ? "close" : null;
  if (show && inside(data.action[key()])) return "action";
  if (motion() && stage !== "final") return scene.views[Number(wide)].hit(x, y);
}

table.addEventListener("pointermove", (e) => {
  if (e.pointerType === "mouse") table.style.cursor = target(e) ? "pointer" : "default";
});
table.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  const hit = target(e);
  if (hit === "deal") go("preflop");
  else if (hit === "close" || hit === "raise") go(stage === "raise" ? "river" : "raise");
  else if (hit === "action") {
    if (stage !== "final") fire(stage === "flop" ? "kick" : "flick");
    step();
  } else if (hit) fire(hit);
});
$("stage").onchange = (e) => go(e.target.value, true);
$("next").onclick = () => step();
$("rotate").onclick = () => orient(!wide);
$("move").onchange = (e) => replay(e.target.value);
$("win").onclick = () => replay($("move").value);
$("hud").onclick = () => {
  show = !show;
  present();
  draw();
};
$("motion").onclick = () => setMotion(!reduced);
$("sound").onclick = () => {
  audible = !audible;
  if (!audible) silence();
  pressed("sound", audible);
};
$("focus").onclick = () => {
  const active = document.body.classList.toggle("focus");
  pressed("focus", active);
  $("focus").setAttribute("aria-label", active ? "Exit focus" : "Focus on the table");
  fit();
};
window.addEventListener("keydown", (e) => {
  if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.target.matches("select")) return;
  if (e.code === "Space" && e.target.matches("button,a")) return;
  const quick = {
    Digit1: "check",
    Digit2: "call",
    Digit3: "bet",
    Digit4: "raise",
    Digit5: "all-in",
    KeyB: "run",
    KeyG: "gold",
    KeyI: "blue",
    KeyW: "win",
  }[e.code];
  const control = {
    KeyU: "hud",
    KeyR: "rotate",
    KeyS: "sound",
    KeyF: "focus",
    Space: "win",
    KeyM: "motion",
  }[e.code];
  if (quick) replay(quick);
  else if (control) $(control).click();
  else if (e.code === "Escape" && document.body.classList.contains("focus")) $("focus").click();
  else if (e.code === "ArrowRight") step();
  else if (e.code === "ArrowLeft") step(-1);
  else if (e.code === "KeyA") fire("flick");
  else if (e.code === "KeyD") fire("kick");
  else return;
  e.preventDefault();
});

new ResizeObserver(fit).observe(area);
rotate.onchange = () => orient(rotate.matches);
preference.onchange = () => setMotion(preference.matches);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    silence();
    cancelAnimationFrame(frame);
    last = frame = 0;
    sync(false);
  } else setMotion(reduced);
});
async function start() {
  fit();
  try {
    const bytes = Uint8Array.fromBase64
      ? Uint8Array.fromBase64(data.glb)
      : Uint8Array.from(atob(data.glb), (c) => c.charCodeAt(0));
    scene = await mount(canvas, bytes.buffer, wide);
    $("still").hidden = true;
    canvas.addEventListener("webglcontextlost", fallback);
  } catch {
    fallback();
  }
  delete data.glb;
  const clip = location.hash.slice(1);
  if (Object.hasOwn(cues, clip) || clip === "win") replay(clip);
  else go(stage, true);
  $("loading").hidden = true;
}
function fallback() {
  scene = null;
  canvas.hidden = true;
  $("motion").disabled = true;
  setMotion(true);
}
start();
