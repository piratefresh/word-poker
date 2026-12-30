import { mount } from "./scene.js";
import { contact, knock, rate, drink, soundTimes } from "./knock.mjs";
import {
  hammer,
  label,
  length,
  level,
  sample,
  station,
  toast,
  hold,
  cues,
  drinking,
  onTable,
  sipStarts,
  landing,
} from "./hand.mjs";

const $ = (id) => document.getElementById(id);
const main = document.querySelector("main");
const canvas = document.querySelector("canvas");
const asset = JSON.parse($("data").textContent);
$("data").remove();
const query = new URLSearchParams(location.search);
const proof = query.has("proof");
const device = matchMedia("(orientation: landscape)");
const preference = matchMedia("(prefers-reduced-motion: reduce)");
const initial = Number(query.has("wide") || (!proof && !query.has("tall") && device.matches));
const stops = document.querySelectorAll("[data-phase]");
const size = () => (wide ? [844, 390] : [390, 844]);
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
let table, panel, capture, rendered, frame, last, lastIdle, pointer;
let wide = Boolean(initial);
let time = station("flop"),
  ambient = 0;
let playing = false,
  paused = false,
  until = length,
  compare = false;
const defaultPitch = 0.38;
const defaultYaw = () => (wide ? 0.235 : 0.19);
let inspection = false,
  yaw = 0,
  pitch = 0;
const quiet = () => $("reduce").checked;
let slow = query.has("slow");
const pace = () => (slow && !quiet() && !compare ? 0.25 : 1);
let pickup = null;
function view() {
  if (pickup && time < cues[1].at && !quiet() && !compare) {
    const u = time - (cues[1].at - hammer);
    // Replay from a full, partly full or empty jug. For the empty jug
    // retrace its last set-down. Switch clips only when fully off camera.
    const r = u / hammer;
    const hand = pickup.reverse
      ? pickup.hand - u
      : pickup.hand >= 6.6
        ? // The last landing runs backwards. Ease out of the resting pose
          // so lifting the empty jug doesn't start at impact speed.
          sipStarts.at(-1) + landing - u * r * (2 - r)
        : pickup.hand + u;
    return { ...pickup, hand, win: 0, lifting: true };
  }
  return sample(time, panel, quiet() || compare);
}

let audio;
const knocks = [];
async function toggleSound() {
  if (compare || quiet() || !window.AudioContext) return;
  const on = $("sound").getAttribute("aria-pressed") !== "true";
  $("sound").setAttribute("aria-pressed", String(on));
  if (!on) return;
  try {
    audio ||= new AudioContext({ latencyHint: "interactive" });
    await audio.resume();
    if (!knocks.length) {
      for (const i of soundTimes.keys()) {
        const data = i < contact.length ? knock(i) : drink(i - contact.length);
        const clip = audio.createBuffer(1, data.length, rate);
        clip.copyToChannel(data, 0);
        knocks.push(clip);
      }
    }
  } catch {
    $("sound").setAttribute("aria-pressed", "false");
    $("sound").disabled = true;
  }
}

function impacts(from, to) {
  if (
    !audio ||
    quiet() ||
    compare ||
    to - from > 0.25 ||
    $("sound").getAttribute("aria-pressed") !== "true"
  )
    return;
  const i = soundTimes.findIndex((at) => from < at && at <= to);
  if (!knocks[i]) return;
  const sound = audio.createBufferSource();
  sound.buffer = knocks[i];
  if (pace() < 1) sound.playbackRate.value = 0.78;
  sound.connect(audio.destination);
  sound.start();
}

function fit() {
  const [w, h] = size();
  const { width, height } = $("frame").getBoundingClientRect();
  const k = Math.min(width / w, height / h);
  Object.assign($("stage").style, { width: w * k + "px", height: h * k + "px" });
  const turned = initial !== Number(wide);
  canvas.style.width = (turned ? h : w) * k + "px";
  canvas.style.height = (turned ? w : h) * k + "px";
  canvas.style.transform = turned ? "translateX(" + w * k + "px) rotate(90deg)" : "none";
}

function hotspot(id, bounds, text) {
  const node = $(id);
  node.hidden = !bounds;
  if (!bounds) return;
  node.setAttribute("aria-label", text);
  const [x, y, w, h] = bounds;
  const [width, height] = size();
  Object.assign(node.style, {
    left: (x * 100) / width + "%",
    top: (y * 100) / height + "%",
    width: (w * 100) / width + "%",
    height: (h * 100) / height + "%",
  });
}

function foreground({ phase, hand }) {
  const orientation = wide ? "landscape" : "portrait";
  const key = orientation + "-" + phase;
  const game = $("game").checked && !inspection;
  const grounded = onTable(hand);
  const state = [key, game, compare, inspection, grounded, main.classList.contains("full")].join();
  if (capture === state) return;
  capture = state;
  main.classList.toggle("showing-game", game && phase !== "payout");
  if ($("hud").dataset.key !== key) {
    $("hud").dataset.key = key;
    $("hud").src = asset.ui[key];
    $("hud").alt = "Word Poker practice hand · " + label[phase];
  }
  if ($("fallback").dataset.key !== orientation) {
    $("fallback").dataset.key = orientation;
    $("fallback").src = asset.original[orientation];
  }
  $("hud").hidden = !game;
  $("fallback").hidden = !compare;
  canvas.hidden = compare;
  $("view").value = phase;
  for (const node of stops) {
    const active = node.dataset.phase === phase;
    node.setAttribute("aria-current", active ? "step" : "false");
  }
  const raising = phase === "raise";
  // Bound the visible right-facing grip and rim. Keep clear of the seat.
  const jug = wide ? [14, 113, 161, 164] : [275, 400, 110, 117];
  // The front panel owns taps over the tankard while a portrait wager is open.
  const covered = game && !wide && raising;
  hotspot(
    "jug",
    !inspection && !compare && grounded && !covered && phase !== "payout" && jug,
    "Inspect jug",
  );
  hotspot("wager", game && asset.wager[key], raising ? "Close Raise" : "Open Raise");
  hotspot(
    "next",
    game && asset.action[key],
    phase === "final" ? "Show win" : phase === "payout" ? "Restart hand" : "Next street",
  );
  const full = main.classList.contains("full");
  hotspot(
    "back",
    game && phase !== "payout" && (wide ? [18, 6, 52, 52] : [20, 6, 52, 52]),
    full ? "Leave full view" : "Restart hand",
  );
  $("exit").setAttribute("aria-label", inspection ? "Return to table" : "Leave full view");
  $("inspect").disabled = compare;
  $("game").disabled = inspection;
  $("inspect").setAttribute("aria-pressed", String(inspection));
  $("inspect").querySelector("span").textContent = inspection ? "Back to table" : "Inspect jug";
  $("inspect").setAttribute("aria-label", inspection ? "Back to table" : "Inspect jug");
  $("orbit").hidden = !inspection;
  document.querySelector(".tip").hidden = !inspection || proof;
  $("note").hidden = !compare;
  $("note").textContent = table ? "Original table" : "2D fallback";
  $("sip").hidden = compare;
  $("slam").hidden = compare;
  $("sound").hidden = compare || !window.AudioContext;
  const serving = hand === 0 || ["final", "win", "payout", "wild", "sit", "preflop"].includes(phase);
  $("sip").querySelector("span").textContent = serving ? "Serve jug" : "Take a sip";
}

function camera() {
  if (!table) return;
  const s = table.views[Number(wide)];
  if (!inspection) return s.frame();
  const anchor = s.scene.getObjectByName((wide ? "Wide" : "Tall") + "Jug");
  const p = anchor.position,
    k = anchor.scale.x;
  // Leave headroom for the lift, even at the most oblique inspection angle.
  const zoom = wide
    ? 2.11 - 0.19 * Math.abs(yaw) - 0.48 * Math.abs(pitch) - 0.08 * pitch
    : 2.2 - 0.71 * (1 - Math.exp(-3.8 * Math.abs(yaw)));
  const target = wide ? 0.7 + 0.35 * pitch : 0.63;
  s.frame(zoom / k, p.x + (wide ? 0.13 : 0.12) * k, p.y + 0.025 * k, yaw, pitch, target * k);
}

function draw(force = false) {
  const pose = view();
  foreground(pose);
  const { phase, hand, layout, win } = pose;
  const fill = level(hand);
  const status = pose.lifting
    ? "Lifting"
    : compare || fill === null
      ? label[phase]
      : hand < hammer
        ? "Serving"
        : hand < hammer + 0.41 && !quiet()
          ? "First slam"
          : drinking(hand)
            ? "Taking a sip"
            : (phase === "final" ? "Final" : label[phase]) +
              " · " +
              (fill === 0 ? "Empty" : fill + "% full");
  if ($("status").textContent !== status) $("status").textContent = status;
  const step = Math.round(time * 60);
  if (Number($("moment").value) !== step || force) {
    $("moment").value = step;
    $("moment").setAttribute("aria-valuetext", status + " · " + time.toFixed(1) + " seconds");
    $("moment").style.setProperty("--at", (100 * time) / length + "%");
    $("time").textContent = time.toFixed(1) + " / 16 s";
  }
  if (!table || compare) return;
  const idle = quiet() || hand <= 0 || hand >= 6.6 ? 0 : ambient;
  const stamp = [wide, hand, win, layout, idle, inspection, yaw, pitch].join();
  if (!force && stamp === rendered) return;
  rendered = stamp;
  // The close-up follows the selected layout, without changing the GLB.
  if (inspection) {
    const s = table.views[Number(wide)];
    if (s.layout) s.layout.time = layout;
    s.mixer.update(0);
    camera();
  }
  table.draw(idle, win, layout, hand);
}

function redraw() {
  cancelAnimationFrame(frame);
  frame = 0;
  const pose = view();
  const alive = !compare && !quiet() && !paused && pose.hand > 0 && pose.hand < 6.6;
  if (document.hidden || (!playing && !alive)) return;
  frame = requestAnimationFrame(tick);
}

function tick(now) {
  if (last == null) last = now;
  if (lastIdle == null) lastIdle = now;
  if (playing) {
    const from = time;
    time = Math.min(until, time + ((now - last) * pace()) / 1000);
    impacts(from, time);
    last = now;
    if (time >= until) {
      playing = false;
      paused = false;
      buttons();
    }
  }
  if (now - lastIdle >= 1000 / 30 - 0.5 || playing) {
    ambient += ((now - lastIdle) / 1000) * (playing ? pace() : 1);
    lastIdle = now;
  }
  draw();
  redraw();
}

function buttons() {
  main.toggleAttribute("data-playing", playing);
  $("sip").disabled = playing;
  $("sound").disabled = quiet();
  $("hand").querySelector("span").textContent = playing ? "Pause" : paused ? "Resume" : "Play hand";
  $("symbol").setAttribute("d", playing ? "M5 4h5v16H5zM14 4h5v16h-5z" : "M6 4v16l13-8Z");
  $("win").title = quiet() || compare ? "Show win (W)" : "Replay win (W)";
  $("win").querySelector("span").textContent = compare ? "Show win" : "Win";
  $("slam").disabled = quiet() || playing;
  $("speed").hidden = quiet() || compare;
  $("speed").setAttribute("aria-pressed", String(slow));
  $("speed").querySelector("span").textContent = slow ? "¼×" : "1×";
  $("speed").title = slow ? "Switch to normal speed (Q)" : "Switch to quarter speed (Q)";
}

function refresh() {
  last = lastIdle = null;
  draw(true);
  buttons();
  redraw();
}

function pause() {
  playing = false;
  paused = true;
  refresh();
}

function select(phase) {
  pickup = null;
  if (inspection && ["preflop", "sit", "payout"].includes(phase)) inspect(false);
  panel = ["sit", "raise", "wild"].includes(phase) ? phase : null;
  time = station(phase);
  playing = paused = false;
  refresh();
}

function play(start = 0, end = length, from = null) {
  pickup = from;
  panel = null;
  time = start;
  until = end;
  playing = true;
  paused = false;
  refresh();
}

function perform(phase) {
  const cue = cues.find((c) => c.phase === phase);
  if (phase === "win") return replay();
  if (phase === "preflop" || !cue || compare || quiet()) return select(phase);
  if (phase === "flop") return slam();
  play(cue.at, station(phase));
}

function slam() {
  if (compare || quiet() || playing) return;
  const pose = view();
  const { hand } = pose;
  const entry = cues[1].at,
    end = station("flop");
  if (pose.lifting) return play(time, end, pickup);
  if (pose.phase === "payout") return play(entry, end);
  if (hand < hammer) return play(entry + hand, end);

  // A paused or scrubbed jug can be in midair. Continue the lift or
  // retrace the incoming path from that exact pose until it clears the edge.
  const start = sipStarts.find((s) => s <= hand && hand < s + landing);
  if (start !== undefined) {
    const u = hand - start;
    const reverse = u > landing / 2;
    const elapsed = Math.min(hammer, reverse ? landing - u : u);
    return play(entry - hammer + elapsed, end, {
      ...pose,
      reverse,
      hand: reverse ? start + landing : start,
    });
  }
  const rest = sipStarts.find((s) => s >= hand) ?? 6.6;
  play(entry - hammer, end, { ...pose, hand: rest });
}
function sip() {
  if (compare || playing) return;
  const { phase, lifting } = view();
  if (paused && !quiet()) {
    if (lifting) return play(time, station("flop"), pickup);
    // Finish an interrupted drink before going on to the next one.
    if (["flop", "turn", "river", "final"].includes(phase) && time < station(phase))
      return play(time, station(phase));
  }
  const next = { flop: "turn", turn: "river", river: "final", raise: "final" };
  perform(next[phase] || "flop");
}

function toggle() {
  if (playing) pause();
  else if (paused && time < until) play(time, until, pickup);
  else play();
}

function replay() {
  if (compare || quiet()) select("win");
  else play(toast, hold - 0.15);
}

function seek(t, override = null) {
  pickup = null;
  panel = override;
  until = length;
  time = clamp(t, 0, length);
  // Scrubbing addresses the bubbles too, so revisiting a pose is reproducible.
  ambient = time;
  playing = false;
  paused = time > 0 && time < length;
  refresh();
}

function orient(next) {
  const homeView = inspection && Math.abs(yaw - defaultYaw()) < 0.0001;
  wide = next;
  if (homeView) yaw = defaultYaw();
  main.toggleAttribute("data-wide", wide);
  $("portrait").setAttribute("aria-pressed", String(!wide));
  $("landscape").setAttribute("aria-pressed", String(wide));
  table?.setView(Number(wide));
  camera();
  fit();
  refresh();
}

function full(on) {
  main.classList.toggle("full", on);
  fit();
  draw(true);
  if (!proof) {
    const target = on ? (inspection ? "orbit" : $("back").hidden ? "exit" : "back") : "expand";
    $(target).focus({ preventScroll: true });
    $(target).blur();
  }
}

function inspect(on) {
  if (on && (compare || !table)) return;
  if (on && (view().hand < hammer || view().phase === "payout")) select("flop");
  inspection = on;
  yaw = on ? defaultYaw() : 0;
  pitch = on ? defaultPitch : 0;
  camera();
  refresh();
}

function original(on) {
  if (inspection) inspect(false);
  compare = on || !table;
  $("original").setAttribute("aria-pressed", String(compare));
  $("live").setAttribute("aria-pressed", String(!compare));
  $("live").disabled = !table;
  refresh();
}

function fallback(event) {
  event?.preventDefault();
  table = null;
  original(true);
  if (proof && window.proof) window.proof.table = null;
}

function orbit(dx, dy) {
  yaw = clamp(yaw + dx, -1.2, 1.2);
  pitch = clamp(pitch + dy, -0.4, 0.47);
  draw(true);
}

function wire() {
  new ResizeObserver(fit).observe($("frame"));
  preference.onchange = () => {
    $("reduce").checked = preference.matches;
    refresh();
  };
  device.onchange = () => {
    if (!proof && !query.has("wide") && !query.has("tall")) orient(device.matches);
  };
  $("portrait").onclick = () => orient(false);
  $("landscape").onclick = () => orient(true);
  $("original").onclick = () => original(true);
  $("live").onclick = () => original(false);
  $("hand").onclick = toggle;
  $("slam").onclick = slam;
  $("speed").onclick = () => {
    slow = !slow;
    buttons();
  };
  $("win").onclick = replay;
  $("sip").onclick = sip;
  $("sound").onclick = toggleSound;
  $("inspect").onclick = $("jug").onclick = () => inspect(!inspection);
  $("game").onchange = $("reduce").onchange = refresh;
  $("view").onchange = () => select($("view").value);
  for (const node of stops) node.onclick = () => perform(node.dataset.phase);
  $("moment").oninput = () => seek(Number($("moment").value) / 60);
  $("expand").onclick = () => full(true);
  $("exit").onclick = () => (inspection ? inspect(false) : full(false));
  $("back").onclick = () => (main.classList.contains("full") ? full(false) : select("preflop"));
  $("wager").onclick = () => select(view().phase === "raise" ? "river" : "raise");
  $("next").onclick = () => {
    const phase = view().phase;
    if (phase === "payout") return play();
    if (phase === "final") return play(toast);
    const i = cues.findIndex((cue) => cue.phase === phase);
    if (i >= 0 && i < 4) play(cues[i + 1].at, station(cues[i + 1].phase) + 0.01);
  };
  const pane = $("orbit");
  pane.onpointerdown = (e) => {
    pointer = { id: e.pointerId, x: e.clientX, y: e.clientY };
    pane.setPointerCapture(e.pointerId);
  };
  pane.onpointermove = (e) => {
    if (e.pointerId !== pointer?.id) return;
    orbit((e.clientX - pointer.x) * 0.008, (e.clientY - pointer.y) * 0.007);
    pointer.x = e.clientX;
    pointer.y = e.clientY;
  };
  pane.onpointerup = pane.onlostpointercapture = () => {
    pointer = null;
  };
  pane.ondblclick = () => orbit(defaultYaw() - yaw, defaultPitch - pitch);
  pane.onkeydown = (e) => {
    const delta = {
      ArrowUp: [0, -0.08],
      ArrowDown: [0, 0.08],
      ArrowLeft: [-0.14, 0],
      ArrowRight: [0.14, 0],
      Home: [defaultYaw() - yaw, defaultPitch - pitch],
    }[e.key];
    if (delta) {
      e.preventDefault();
      orbit(...delta);
    }
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && playing) pause();
    else refresh();
  });
  document.addEventListener("keydown", (e) => {
    if (e.altKey || e.metaKey || e.ctrlKey || e.repeat) return;
    if (e.key === "Escape") return inspection ? inspect(false) : full(false);
    if (e.target.matches("select, input")) return;
    if (e.code === "KeyR") orient(!wide);
    if (e.code === "KeyI") inspect(!inspection);
    if (e.code === "KeyG" && !inspection) $("game").click();
    if (e.code === "KeyW") replay();
    if (e.code === "KeyH") slam();
    if (e.code === "KeyQ" && !quiet() && !compare) $("speed").click();
    if (e.code === "KeyS") sip();
    if (e.code === "KeyM") $("sound").click();
    if (e.code === "KeyF") full(!main.classList.contains("full"));
    if (e.code === "KeyB") original(!compare);
    if (e.code === "Space" && !e.target.matches("button")) {
      e.preventDefault();
      toggle();
    }
  });
}

async function start() {
  main.classList.toggle("proof", proof);
  $("game").checked = !query.has("clean");
  $("reduce").checked = preference.matches || query.has("still");
  $("moment").max = length * 60;
  const bytes = Uint8Array.from(atob(asset.glb), (c) => c.charCodeAt(0)).buffer;
  delete asset.glb;
  if (!query.has("fallback")) {
    try {
      table = await mount(canvas, bytes, initial);
      table.draw();
      canvas.addEventListener("webglcontextlost", fallback);
    } catch (error) {
      table = null;
      console.warn("Using 2D table", error.message);
    }
  }
  if (proof) window.proof = { table, select, seek, orient, inspect, original, view, play, orbit };
  original(!table || query.has("2d"));
  if (proof) full(true);
  orient(wide);
  const phase = query.get("phase");
  select(Object.hasOwn(label, phase) ? phase : "flop");
  wire();
  if (query.has("inspect")) inspect(true);
  if (query.has("slam") && !quiet() && !compare) play(cues[1].at, station("flop"));
  else if (query.has("play")) play();
  main.dataset.ready = "true";
}
start();
