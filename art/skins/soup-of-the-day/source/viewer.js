import { mount } from "../../hologram-table/source/scene.js";
import { begin, cues, duration, pose, step } from "../../hologram-table/source/hand.mjs";

const get = (id) => document.getElementById(id);
const main = document.querySelector("main");
const canvas = document.querySelector("canvas");
const assets = JSON.parse(get("data").textContent);
get("data").remove();
const query = new URLSearchParams(location.search);
const device = matchMedia("(orientation: landscape)");
const preference = matchMedia("(prefers-reduced-motion: reduce)");
const onPhone = () => matchMedia("(max-height: 560px), (max-width: 700px)").matches;
const initial = Number(query.has("wide") || (onPhone() && device.matches));
const rescue = begin(cues.at(-1));
const streets = cues.map((cue) => cue.screen).concat("win");
let table, running, current, lastDraw, sample;
let wide = Boolean(initial);
let elapsed = 0;
let paused = false;
let wholeHand = false;
let tick = 0;
const quiet = () => get("reduce").checked || !table;
const phase = () => get("view").value;
const dimensions = () => wide ? [844, 390] : [390, 844];

function fit() {
  const [w, h] = dimensions();
  const { width, height } = get("frame").getBoundingClientRect();
  const scale = Math.min(width / w, height / h);
  const stage = get("stage");
  stage.style.width = w * scale + "px";
  stage.style.height = h * scale + "px";
  const turned = initial !== Number(wide);
  canvas.style.width = (turned ? h : w) * scale + "px";
  canvas.style.height = (turned ? w : h) * scale + "px";
  canvas.style.transform = turned ? "translateX(" + w * scale + "px) rotate(90deg)" : "none";
}

function target(id, bounds, label) {
  const element = get(id);
  element.hidden = !bounds;
  if (!bounds) return;
  if (label) element.setAttribute("aria-label", label);
  const [x, y, width, height] = bounds;
  const [w, h] = dimensions();
  Object.assign(element.style, {
    left: x * 100 / w + "%", top: y * 100 / h + "%",
    width: width * 100 / w + "%", height: height * 100 / h + "%",
  });
}

function draw(view, moment = 0) {
  const mode = view === "raise" ? 1 : view === "sit" ? 2 : 0;
  const won = view === "win" || view === "payout";
  const frame = won ? (quiet() || view === "payout" ? 219 : 117 + moment) : 117;
  const prefix = (wide ? "landscape" : "portrait") + "-";
  const key = prefix + view;
  const shown = get("game").checked;
  const state = prefix + view + shown;
  // Only change the captured plates on a street or layout change.
  if (state !== current) {
    current = state;
    get("view").value = view;
    const hud = get("hud");
    if (hud.dataset.key !== key) {
      hud.src = assets.ui[key];
      hud.dataset.key = key;
    }
    hud.hidden = !shown;
    get("exit").classList.toggle("back", shown && view !== "payout");
    const panel = view === "raise";
    target("wager", shown && assets.wager[key], panel ? "Close Raise panel" : "Open Raise panel");
    target("submit", shown && assets.action[key], view === "final" ? "Replay win" : view === "payout" ? "Restart hand" : "Next street");
    target("egg", wide ? [619, 102, 85, 90] : [19, 393, 68, 76]);
    target("captain", wide ? [97, 99, 102, 111] : (panel ? [316, 310, 57, 62] : [293, 314, 74, 86]));
    if (!table) get("poster").src = assets.posters[prefix + (mode ? view : frame === 219 ? "win" : "clean")];
  }
  const stamp = prefix + frame + "/" + mode;
  if (stamp === lastDraw) return;
  lastDraw = stamp;
  table?.draw(frame, mode);
  get("moment").value = frame - 117;
  get("time").textContent = ((frame - 117) / 60).toFixed(2) + " / 1.70 s";
}

function orient(next) {
  if (wide !== next) {
    sample = null;
    if (table) get("note").textContent = "Offline replay";
  }
  wide = next;
  main.toggleAttribute("data-wide", wide);
  get("portrait").setAttribute("aria-pressed", String(!wide));
  get("landscape").setAttribute("aria-pressed", String(wide));
  table?.setView(Number(wide));
  fit();
  draw(phase(), Number(get("moment").value));
}

function transport() {
  get("hand").querySelector("span").textContent = running ? "Pause" : paused ? "Resume" : "Play hand";
  get("symbol").setAttribute("d", running ? "M6 5h3v14H6zM15 5h3v14h-3z" : "M6 4v16l13-8Z");
  get("win").querySelector("span").textContent = quiet() ? "Show win" : "Replay win";
  get("moment").disabled = quiet();
}

function stop(pause = false) {
  cancelAnimationFrame(tick);
  running = false;
  paused = pause;
  transport();
}

function play(time, all = false) {
  stop();
  wholeHand = all;
  running = true;
  transport();
  const start = performance.now() - time * 1000;
  // Count actual WebGL redraws, excluding the held pose, interrupted replays and camera changes.
  sample = time <= rescue && !quiet() ? {} : null;
  if (table) get("note").textContent = "Offline replay";
  function advance(now) {
    elapsed = Math.max(time, (now - start) / 1000);
    if (elapsed < rescue) draw(step(elapsed).screen);
    else {
      const moment = Math.round(pose(elapsed)) - 117;
      draw("win", moment);
      if (sample && !sample.begin) {
        sample = { begin: now, draws: table.gl.info.render.frame };
      } else if (sample && moment === 102) {
        const fps = (table.gl.info.render.frame - sample.draws) * 1000 / (now - sample.begin);
        get("note").textContent = fps.toFixed(1) + " fps · replay";
        sample = null;
      }
    }
    if (elapsed < duration) tick = requestAnimationFrame(advance);
    else if (wholeHand) select("payout");
    else stop();
  }
  advance(performance.now());
}

function select(view) {
  stop();
  draw(view, view === "win" ? 102 : 0);
}

function replay() {
  if (quiet()) select("win");
  else play(rescue);
}

function toggle() {
  if (running) stop(true);
  else play(paused ? elapsed : 0, !paused || wholeHand);
}

function full(enabled) {
  main.classList.toggle("full", enabled);
  fit();
  if (!query.has("proof")) get(enabled ? "exit" : "expand").focus({ preventScroll: true });
}

function setQuiet(value) {
  if (table) get("note").textContent = "Offline replay";
  get("reduce").checked = value || !table;
  select(phase());
}

function fallback() {
  table = null;
  current = lastDraw = null;
  canvas.hidden = true;
  get("poster").hidden = false;
  get("note").textContent = "Still preview";
  get("reduce").disabled = true;
  setQuiet(true);
}

async function start() {
  main.classList.toggle("proof", query.has("proof"));
  get("game").checked = !query.has("clean");
  get("reduce").checked = preference.matches || query.has("still");
  if (query.has("proof")) full(true);
  const buffer = Uint8Array.from(atob(assets.glb), (char) => char.charCodeAt(0)).buffer;
  delete assets.glb;
  try {
    table = await mount(canvas, buffer, initial, 2);
    canvas.addEventListener("webglcontextlost", fallback);
  } catch (error) {
    console.warn(error.message);
    fallback();
  }
  if (query.has("win")) get("view").value = "win";
  orient(wide);
  select(phase());
  new ResizeObserver(fit).observe(get("frame"));
  preference.onchange = () => setQuiet(preference.matches);
  device.onchange = () => { if (onPhone()) orient(device.matches); };
  get("portrait").onclick = () => orient(false);
  get("landscape").onclick = () => orient(true);
  get("hand").onclick = toggle;
  get("win").onclick = get("captain").onclick = get("egg").onclick = replay;
  get("wager").onclick = () => select(phase() === "raise" ? "river" : "raise");
  get("submit").onclick = () => {
    if (phase() === "payout") select("preflop");
    else if (phase() === "final") replay();
    else select(streets[streets.indexOf(phase()) + 1]);
  };
  get("reduce").onchange = () => setQuiet(get("reduce").checked);
  get("game").onchange = () => draw(phase(), Number(get("moment").value));
  get("view").onchange = () => select(phase());
  get("moment").oninput = () => {
    const frame = Number(get("moment").value);
    wholeHand = false;
    elapsed = rescue + frame / 60;
    stop(frame < 102);
    draw("win", frame);
  };
  get("expand").onclick = () => full(true);
  get("exit").onclick = () => full(false);
  document.addEventListener("visibilitychange", () => { if (document.hidden && running) stop(true); });
  document.addEventListener("keydown", (e) => {
    if (e.altKey || e.metaKey || e.ctrlKey || e.repeat) return;
    if (e.key === "Escape" && main.classList.contains("full")) return full(false);
    if (e.target.matches("select, input")) return;
    if (e.code === "KeyR") orient(!wide);
    if (e.code === "KeyW") replay();
    if (e.code === "KeyG") get("game").click();
    if (e.code === "Space" && !e.target.matches("button")) {
      e.preventDefault();
      toggle();
    }
  });
  if (query.has("proof")) window.proof = { table, select, draw, orient };
  main.dataset.ready = "true";
}

start();
