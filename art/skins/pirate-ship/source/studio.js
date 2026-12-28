import { mount } from "./scene.js";
import { paintResults, place, resultsDuration, setupReview, showResults } from "./results.js";

const get = (id) => document.getElementById(id);
const main = document.querySelector("main");
const canvas = document.querySelector("canvas");
const data = JSON.parse(get("assets").textContent);
get("assets").remove();
const mobile = matchMedia("(max-width: 700px), (max-height: 500px)");
const prefersStill = matchMedia("(prefers-reduced-motion: reduce)");
const device = matchMedia("(orientation: landscape)");
const params = new URLSearchParams(location.search);
const proof = params.has("proof");
main.classList.toggle("proof", proof);
let table;
let wide = params.has("wide") || (mobile.matches && device.matches);
const initial = Number(wide);
let quiet = prefersStill.matches;
let paused = false;
let hud = true;
let seconds = 0;
let progress = 0;
let run = false;
let frame = 0;
let last = null;
let refresh = 0;
let drawn = 0;
let fps = 0;
let started = 0;
let compact = false;
let shown = -1;
let comparing = false;
const reading = () => !get("score").hidden;
const duration = () => (reading() ? resultsDuration : DURATION);
const DURATION = 34 / 24;
const DIMENSIONS = [
  [390, 844],
  [844, 390],
];
const counts = new Intl.NumberFormat("en-US");

function icon(id, name) {
  get(id)
    .querySelector("use")
    .setAttribute("href", "#" + name);
}

function fit() {
  const [w, h] = DIMENSIONS[Number(wide)];
  const { width, height } = get("frame").getBoundingClientRect();
  const scale = Math.min(width / w, height / h);
  const stage = get("stage");
  stage.style.width = w * scale + "px";
  stage.style.height = h * scale + "px";
  Object.assign(get("score").style, { width: w + "px", height: h + "px", transform: "scale(" + scale + ")" });
  const turned = initial !== Number(wide);
  canvas.style.width = (turned ? h : w) * scale + "px";
  canvas.style.height = (turned ? w : h) * scale + "px";
  canvas.style.transformOrigin = "0 0";
  canvas.style.transform = turned ? "translateX(" + w * scale + "px) rotate(90deg)" : "none";
  if (shown !== Number(wide) && table) {
    shown = Number(wide);
    table.setView(shown);
    paint();
  }
}

function reflow() {
  if (compact !== mobile.matches) {
    compact = mobile.matches;
    const holder = get("mini");
    if (compact) {
      holder.prepend(document.querySelector(".picker"));
      holder.prepend(get("show"));
      holder.append(get("meter"));
    } else {
      document.querySelector(".select-line").append(document.querySelector(".picker"));
      get("actions").prepend(get("show"));
      get("dimensions").append(get("meter"));
    }
  }
  fit();
}

function updateView() {
  get("wide").setAttribute("aria-pressed", String(wide));
  get("tall").setAttribute("aria-pressed", String(!wide));
  icon("rotate", wide ? "portrait" : "landscape");
  get("dimensions").firstChild.nodeValue = wide ? "844 × 390 " : "390 × 844 ";
  const [x, y, width, height] = wide ? [1, 24, 20, 48] : [1, 41, 21, 15];
  Object.assign(get("chest").style, {
    left: x + "%",
    top: y + "%",
    width: width + "%",
    height: height + "%",
  });
  displayHand();
  main.classList.toggle("wide", wide);
  fit();
}

function displayHand() {
  const ui = get("ui");
  const phase = get("street").value;
  const prefix = (wide ? "landscape" : "portrait") + "-";
  const key = prefix + phase;
  const meta = data.results[key];
  main.classList.toggle("reading", !!meta);
  showResults(meta ? key : null, meta, schedule);
  if (ui.dataset.key !== key) {
    if (!meta) ui.src = data.ui[key];
    ui.dataset.key = key;
  }
  ui.hidden = !hud || !ui.hasAttribute("src");
  ui.setAttribute("aria-hidden", String(!!meta || !hud));
  canvas.setAttribute("aria-hidden", String(!!meta));
  const end = phase === "payout" || phase === "xp";
  get("chest").hidden = !!meta || (end && hud);
  const advance = get("advance");
  advance.hidden = !hud || !(end || phase === "final");
  if (!advance.hidden) {
    const target = data.results[prefix + (phase === "xp" ? "loss" : "results")];
    place(advance, end ? target.advance : target.submit, ...DIMENSIONS[Number(wide)]);
    advance.setAttribute("aria-label", end ? "Continue to results" : "Submit WIND and show the payout");
  }
  ui.alt =
    phase === "payout"
      ? "WIND wins 1,040 for 22 points."
      : phase === "xp"
        ? "Third place. You earned 14 XP."
        : "Four-seat offline hand, " + get("street").selectedOptions[0].textContent;
  get("hud").setAttribute("aria-checked", String(hud));
  get("eyeToggle").setAttribute("aria-pressed", String(hud));
  get("explain").textContent = meta
    ? hud
      ? "Scroll down to rate the hand or sit out the next deal. Feedback stays in this preview."
      : "The map scrolls with the scores. The header stays fixed."
    : !hud
      ? "The deck stays fixed. Tap the chest to see the treasure and the two visitors."
      : end
        ? "Tap Continue to see where the chips went. The hand uses game captures."
        : phase === "final"
          ? "Tap the chest to play the win. Submit Word opens Payout, then Continue opens Results."
          : phase.startsWith("sit")
            ? "Your seat is sitting out. Select Results to review the hand again."
            : phase.startsWith("next")
              ? "The next deal uses the game’s carry stacks setting. Select Results to review the hand."
              : phase === "wild"
                ? "In this Wild hand, Vowel Magnet sits between the chest and the player in portrait."
                : "The hand uses game captures. Tap the chest to play the win at any stage.";
}

function updateControls() {
  const still = quiet || !table;
  document.body.classList.toggle("quiet", still);
  get("reduced").setAttribute("aria-checked", String(still));
  get("reduced").disabled = !table || prefersStill.matches;
  get("waves").setAttribute("aria-pressed", String(!still));
  get("waves").disabled = !table || prefersStill.matches;
  get("time").disabled = still || comparing || (reading() && !hud);
  get("pause").disabled = get("time").disabled || (reading() && !run);
  get("time").setAttribute("aria-label", reading() ? "Results timeline" : "Win timeline");
  const pauseText = paused ? "Resume animation" : "Pause animation";
  icon("pause", paused ? "play" : "still");
  get("pause").setAttribute("aria-label", pauseText);
  get("pause").title = pauseText;
  const label = still
    ? progress
      ? "Close chest"
      : "Show win"
    : run
      ? paused
        ? "Resume win"
        : "Pause win"
      : progress > 0
        ? "Replay win"
        : "Play win";
  icon("win", run && !paused ? "still" : "play");
  get("win").querySelector("span").textContent = label;
  get("chest").setAttribute("aria-label", label);
  get("reset").disabled = progress === 0 && !run;
  get("hint").textContent = still
    ? progress
      ? "Chest open"
      : "Still sea"
    : run
      ? paused
        ? "Win paused"
        : "Win playing"
      : progress === 1
        ? "Treasure revealed"
        : "Table ready";
  get("time").value = Math.round(1000 * progress);
  get("stamp").textContent = (progress * duration()).toFixed(2) + " s";
  const resetLabel = reading() ? "Replay results" : "Reset win";
  get("reset").title = resetLabel;
  get("reset").setAttribute("aria-label", resetLabel);
  get("win").title = reading() ? "Compare the original and Pirate ship results" : "Play or pause the win (W)";
  if (reading()) {
    icon("win", "eye");
    get("win").querySelector("span").textContent = comparing ? "Show pirate" : "Show original";
    get("reset").disabled = still;
    get("hint").textContent = comparing ? "Current results" : "Pirate ship results";
  } else if (hud && ["payout", "xp"].includes(get("street").value)) {
    get("win").querySelector("span").textContent = "View results";
    get("win").title = "Continue to results";
    get("reset").disabled = true;
    get("time").disabled = true;
    get("hint").textContent = "Continue to results.";
  }
}

function paint() {
  const meter = get("meter");
  if (reading()) {
    paintResults(progress, comparing, hud);
    meter.textContent = (comparing ? "Original felt" : "Pirate ship") + " · Scroll to review";
  } else if (table) {
    const { calls, triangles } = table.draw(seconds, progress);
    const pace = quiet ? "Still" : paused ? "Paused" : fps > 0 ? fps + " fps" : "Live";
    const label = pace + " · " + calls + " draws · " + counts.format(triangles) + " tris";
    if (meter.textContent !== label) meter.textContent = label;
  } else {
    const key = (wide ? "landscape" : "portrait") + (progress ? "-win" : "");
    get("poster").src = data.posters[key];
    get("poster").hidden = false;
    meter.textContent = "Still preview · WebGL unavailable";
  }
  if (run) {
    get("time").value = Math.round(1000 * progress);
    get("stamp").textContent = (progress * duration()).toFixed(2) + " s";
  }
}

function draw(now) {
  const dt = last === null ? 0 : Math.min((now - last) / 1000, 0.1);
  last = now;
  if (!reading()) seconds = (seconds + dt) % 12;
  const moving = run;
  if (run) {
    progress = Math.min(1, progress + dt / duration());
    if (progress === 1) {
      run = false;
      updateControls();
    }
  }
  // The same 30 fps ambient cadence as the tavern, with a full-rate one-shot on a win.
  if (moving || now >= refresh - 1) {
    if (moving || now - refresh > 100) refresh = now;
    refresh += 1000 / 30;
    if (now - started >= 1000) {
      fps = Math.round((drawn * 1000) / (now - started));
      drawn = 0;
      started = now;
    }
    drawn++;
    paint();
  }
  if (reading() && !run) return;
  frame = requestAnimationFrame(draw);
}

function schedule() {
  cancelAnimationFrame(frame);
  frame = 0;
  last = null;
  fps = drawn = refresh = 0;
  started = performance.now();
  updateControls();
  if (document.hidden && !proof) return;
  paint();
  if (reading() && (!run || !get("score").dataset.ready)) return;
  if (table && !quiet && !paused && !proof) frame = requestAnimationFrame(draw);
}

function closeWager() {
  if (get("street").value === "raise") {
    get("street").value = "final";
    displayHand();
  }
}

function play() {
  if (hud && ["payout", "xp"].includes(get("street").value)) {
    get("advance").click();
    return;
  }
  if (reading()) {
    comparing = !comparing;
    hud = true;
    run = paused = false;
    progress = 1;
    displayHand();
    schedule();
    return;
  }
  if (run) {
    paused = !paused;
    schedule();
    return;
  }
  closeWager();
  run = !quiet && Boolean(table);
  progress = run ? 0 : Number(!progress);
  paused = false;
  schedule();
}

function reduce(value) {
  quiet = prefersStill.matches || value;
  if (quiet) {
    if (run || progress || reading()) progress = 1;
    run = false;
    paused = false;
  }
  schedule();
}

function toggleGame() {
  hud = !hud;
  if (reading()) {
    comparing = run = paused = false;
    progress = 1;
  }
  displayHand();
  schedule();
}

function selectHand(phase, settled = false) {
  get("street").value = phase;
  const result = phase === "results" || phase === "loss";
  comparing = false;
  hud = true;
  if (result || reading()) paused = false;
  run = result && !settled && !quiet && !!table && !proof;
  progress = run ? 0 : Number(result || phase === "payout");
  displayHand();
  schedule();
}

function focus(value) {
  main.classList.toggle("focus", value);
  get("hint").textContent = value ? "Full view. Tap the table to return." : "Preview controls shown.";
  fit();
}

function rotate(value) {
  wide = value;
  updateView();
  if (!table) paint();
}

function listen() {
  get("win").onclick = play;
  // A fling can swallow the next click, even on the comparison button outside the scroll area.
  get("win").ontouchend = (event) => {
    if (!reading() || !event.cancelable || event.touches.length || event.changedTouches.length !== 1) return;
    const touch = event.changedTouches[0];
    if (!event.currentTarget.contains(document.elementFromPoint(touch.clientX, touch.clientY))) return;
    event.preventDefault();
    play();
  };
  get("chest").onclick = (event) => {
    event.stopPropagation();
    play();
  };
  get("reset").onclick = () => {
    if (reading()) {
      const scroll = get("resultScroll");
      scroll.scrollTop = Number(scroll.dataset.start);
      selectHand(get("street").value);
      return;
    }
    run = false;
    progress = 0;
    schedule();
  };
  get("pause").onclick = () => {
    paused = !paused;
    schedule();
  };
  get("tall").onclick = () => rotate(false);
  get("wide").onclick = () => rotate(true);
  get("rotate").onclick = () => rotate(!wide);
  get("hud").onclick = get("eyeToggle").onclick = toggleGame;
  get("reduced").onclick = get("waves").onclick = () => reduce(!quiet);
  get("expand").onclick = get("zoom").onclick = () => focus(true);
  get("frame").onclick = () => {
    if (main.classList.contains("focus")) focus(false);
  };
  get("time").oninput = (e) => {
    closeWager();
    run = false;
    progress = Number(e.target.value) / 1000;
    schedule();
  };
  get("street").onchange = () => selectHand(get("street").value);
  get("advance").onclick = (event) => {
    event.stopPropagation();
    const phase = get("street").value;
    selectHand(phase === "final" ? "payout" : phase === "xp" ? "loss" : "results");
    if (reading()) get("resultScroll").focus({ preventScroll: true });
  };
  get("resultDeal").onclick = get("oldDeal").onclick = (event) => {
    event.stopPropagation();
    const phase = !comparing && get("sitOut").getAttribute("aria-pressed") === "true" ? "sit" : "next";
    selectHand(phase + (get("street").value === "results" ? "" : "-loss"));
  };
  get("resultMenu").onclick =
    get("oldMenu").onclick =
    get("resultBack").onclick =
      (event) => {
        event.stopPropagation();
        selectHand("river");
        if (main.classList.contains("focus")) focus(false);
      };
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && main.classList.contains("focus")) {
      focus(false);
      get(compact ? "zoom" : "expand").focus();
      return;
    }
    if (
      event.repeat ||
      event.metaKey ||
      event.altKey ||
      event.ctrlKey ||
      /SELECT|INPUT|TEXTAREA/.test(event.target.tagName)
    )
      return;
    if (event.key.toLowerCase() === "g") toggleGame();
    if (event.key.toLowerCase() === "w") play();
    if (event.key.toLowerCase() === "r") rotate(!wide);
  });
  prefersStill.addEventListener("change", () => reduce(prefersStill.matches));
  device.addEventListener("change", () => {
    if (mobile.matches) rotate(device.matches);
  });
  mobile.addEventListener("change", reflow);
  document.addEventListener("visibilitychange", schedule);
  new ResizeObserver(fit).observe(get("frame"));
}

async function boot() {
  try {
    const binary = Uint8Array.from(atob(data.glb), (c) => c.charCodeAt(0));
    const density = proof ? 2 : Math.min(2, Math.max(1.5, devicePixelRatio));
    table = await mount(canvas, binary.buffer, initial, density);
  } catch (error) {
    console.warn("Showing baked stills", error);
    table = null;
  }
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    table = null;
    canvas.hidden = true;
    reduce(true);
  });
  canvas.addEventListener("webglcontextrestored", () => location.reload());
  get("stage").hidden = false;
  setupReview(data.review);
  reflow();
  const direct = params.has("results") || location.hash === "#results";
  if (direct) get("street").value = params.has("loss") ? "loss" : "results";
  updateView();
  listen();
  if (direct) selectHand(get("street").value, params.has("review"));
  else schedule();
  if (!reading()) await get("ui").decode();
  get("loading").hidden = true;
  main.dataset.ready = table ? "live" : "still";
  if (proof) {
    focus(true);
    window.proof = {
      table,
      data,
      render(index, clock, fraction) {
        if (wide !== Boolean(index)) rotate(Boolean(index));
        seconds = clock;
        progress = fraction;
        run = false;
        paint();
      },
    };
  }
}
boot().catch((err) => {
  get("message").hidden = false;
  get("message").textContent = "The preview could not open. " + err.message;
});
