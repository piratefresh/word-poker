import { atRest, begin, cues, duration, finish, pose, step } from "./hand.mjs";
import { mount } from "./scene.js";
import { jumpToReview, paintResults, place, resultsDuration, setupReview, showResults } from "./results.js";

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
let time = duration;
let until = null;
let frame = 0;
let last = null;
let compact = false;
let shown = -1;
let comparing = false;
let lastPose;
let firstWinFrame = 0;
let winDraws = 0;
const reading = () => !get("score").hidden;
const still = () => quiet || !table;
const length = () => (reading() ? resultsDuration : duration);
const phase = () => get("street").value;
const payout = () => ["payout", "xp"].includes(phase());
const cue = () => cues.find((c) => c.screen === phase());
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
  Object.assign(get("score").style, {
    width: w + "px",
    height: h + "px",
    transform: "scale(" + scale + ")",
  });
  const turned = initial !== Number(wide);
  canvas.style.width = (turned ? h : w) * scale + "px";
  canvas.style.height = (turned ? w : h) * scale + "px";
  canvas.style.transformOrigin = "0 0";
  canvas.style.transform = turned ? "translateX(" + w * scale + "px) rotate(90deg)" : "none";
  if (shown !== Number(wide) && table) {
    shown = Number(wide);
    table.setView(shown);
    lastPose = undefined;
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
  const raise = phase === "raise";
  const left = wide ? [47, 102, 94, 88] : [4, 287, 60, 84];
  const right = wide
    ? raise ? [656, 113, 55, 64] : [692, 100, 78, 87]
    : raise ? [324, 276, 48, 55] : [321, 293, 66, 75];
  for (const [id, [x, y, width, height]] of [["bunny", left], ["lilac", right]]) {
    const target = get(id);
    target.hidden = !["final", "river", "wild", "raise"].includes(phase);
    if (!target.hidden) place(target, { x, y, width, height }, ...DIMENSIONS[Number(wide)]);
  }
  const wager = get("wager");
  wager.hidden = !hud || !data.wager[key];
  if (!wager.hidden) {
    place(wager, data.wager[key], ...DIMENSIONS[Number(wide)]);
    wager.setAttribute("aria-label", phase === "raise" ? "Close Raise panel" : "Open Raise panel");
  }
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
}

function instructions() {
  const screen = phase();
  if (reading()) {
    if (comparing) return "This is the original capture. Choose Show sofa to edit the review.";
    return hud
      ? "Scroll to rate the hand. Your note stays in this preview."
      : "Scroll to see the full card. The heading stays in place.";
  }
  if (!hud) return still()
    ? "The win pose shows both bunnies tucked down and the vacuum parked."
    : "The lilac bunny hears the vacuum first. Watch its ears as the brushes turn.";
  if (payout()) return "Tap Continue to see the scores and review the hand.";
  if (screen.startsWith("sit")) return "You’re sitting out this deal. Results opens the previous hand.";
  if (screen.startsWith("next")) return "The next deal carries over the stacks. Results opens the previous hand.";
  if (screen === "raise") return "Tap Close to return to the river. The lost things move back into place.";
  if (screen === "river") return "Tap Raise to check the panel or tap either bunny to see the win.";
  if (screen === "wild") return "The Wild capture shows the Vowel Magnet beside your seat.";
  if (screen === "final") return still()
    ? "Tap either bunny to return to the river. Submit Word opens the payout."
    : "Tap either bunny to replay the win. Submit Word opens the payout.";
  return "Choose River to open Raise, or Final word to see the win.";
}

function updateTime() {
  get("time").value = Math.round((1000 * time) / length());
  get("stamp").textContent = time.toFixed(2) + " s";
}

function updateControls() {
  const reduce = still();
  const moving = until !== null;
  document.body.classList.toggle("quiet", reduce);
  get("reduced").setAttribute("aria-checked", String(reduce));
  get("reduced").disabled = !table || prefersStill.matches;
  get("waves").setAttribute("aria-pressed", String(!reduce));
  get("waves").disabled = !table || prefersStill.matches;
  get("time").disabled = reduce || comparing || (reading() && !hud);
  get("pause").disabled = !moving || get("time").disabled;
  get("time").setAttribute("aria-label", reading() ? "Results timeline" : "Hand timeline");
  const pauseText = paused ? "Resume animation" : "Pause animation";
  icon("pause", paused ? "play" : "still");
  get("pause").setAttribute("aria-label", pauseText);
  get("pause").title = pauseText;
  let label = reduce
    ? phase() === "final"
      ? "New hand"
      : ["river", "wild", "raise"].includes(phase())
        ? "Show win"
        : "Next street"
    : moving
      ? paused
        ? "Resume"
        : "Pause"
      : "Play hand";
  let hint = reduce ? "Reduced motion" : moving ? (paused ? "Hand paused" : "Hand playing") : "Table ready";
  let title = "Play or pause the hand (Space)";
  const action = reduce && time === duration ? "Return to the river" : "Play the win";
  for (const id of ["bunny", "lilac"]) {
    get(id).setAttribute("aria-label", (id === "bunny" ? "Peach" : "Lilac") + " bunny. " + action);
    get(id).title = action;
  }
  const resetLabel = reading() ? "Replay results" : action + " (W)";
  icon("reset", reading() ? "back" : "lit");
  get("reset").title = resetLabel;
  get("reset").setAttribute("aria-label", resetLabel);
  get("reset").disabled = reading() && reduce;
  get("explain").textContent = instructions();
  get("shortcut").textContent = reading()
    ? comparing || !hud ? "Review" : get("reviewJump").firstElementChild.textContent
    : "Results";
  icon("win", moving && !paused ? "still" : "play");
  if (reading()) {
    icon("win", "eye");
    label = comparing ? "Show sofa" : "Show original";
    title = "Compare the original and Sofa results";
    hint = comparing ? "Current results" : "Sofa results";
  } else if (hud && payout()) {
    label = "Continue";
    hint = title = "Continue to results";
  }
  get("win").querySelector("span").textContent = label;
  get("win").title = title;
  get("hint").textContent = hint;
  updateTime();
}

function paint(exactFrame) {
  const meter = get("meter");
  if (reading()) {
    paintResults(time / resultsDuration, comparing, hud);
    meter.textContent = comparing ? "Original · Read only" : hud ? "Sofa · Scroll to review" : "Sofa · Artwork";
    lastPose = undefined;
    return;
  }
  const at = exactFrame ?? pose(time);
  const poster = get("poster");
  poster.hidden = !still();
  const layout = phase().startsWith("sit") ? 2 : phase() === "raise" ? 1 : 0;
  if (poster.hidden) {
    // Do not redraw during the reading holds between streets.
    const key = at + layout * 220;
    if (exactFrame === undefined && lastPose === key) return;
    const { calls, triangles } = table.draw(at, layout);
    lastPose = key;
    let label = calls + " draws · " + counts.format(triangles) + " tris";
    // Count only actual submissions during an uninterrupted win. No idle frame loop or logging.
    if (!proof && phase() === "final" && until !== null && !paused && at > 117) {
      const now = performance.now();
      if (winDraws++ === 0) firstWinFrame = now;
      const span = now - firstWinFrame;
      if (at === 219 && span >= 1500) {
        const rate = ((winDraws - 1) * 1000) / span;
        label = "Win " + rate.toFixed(1) + " fps · " + calls + " draws";
      }
    }
    if (meter.textContent !== label) meter.textContent = label;
  } else {
    // Reduced motion shares the same parked render from deal to river.
    // No WebGL submission, subpixel resampling or blinking between streets.
    const key = (wide ? "landscape-" : "portrait-") + (layout === 1 ? "raise" : layout === 2 ? "sit" : at >= 218.5 ? 219 : 1);
    if (poster.dataset.pose !== key) {
      poster.dataset.pose = key;
      poster.src = data.posters[key];
    }
    lastPose = undefined;
    meter.textContent = table ? "Still preview · Reduced motion" : "Still preview · WebGL unavailable";
  }
}

function syncScreen() {
  const selected = step(time).screen;
  if (selected !== phase()) {
    get("street").value = selected;
    displayHand();
    updateControls();
  }
}

function draw(now) {
  const dt = last === null ? 0 : Math.min((now - last) / 1000, 0.1);
  last = now;
  time = Math.min(until, time + dt);
  if (!reading()) syncScreen();
  paint();
  updateTime();
  if (time === until) {
    until = null;
    updateControls();
    return;
  }
  frame = requestAnimationFrame(draw);
}

function schedule() {
  cancelAnimationFrame(frame);
  winDraws = 0;
  last = null;
  updateControls();
  if (document.hidden && !proof) return;
  paint();
  if (reading() && !get("score").dataset.ready) return;
  if (!still() && !paused && until !== null && !proof) frame = requestAnimationFrame(draw);
}

function selectHand(screen, settled = false, keepUI = false) {
  get("street").value = screen;
  comparing = paused = false;
  if (!keepUI) hud = true;
  const result = screen === "results" || screen === "loss";
  until = null;
  time = result ? resultsDuration : atRest(screen);
  if (!settled && !still() && !proof && (result || (cue() && time))) {
    until = result ? resultsDuration : finish(cue());
    time = result ? 0 : begin(cue());
  }
  displayHand();
  schedule();
}

function play() {
  if (hud && payout()) return get("advance").click();
  if (reading()) {
    comparing = !comparing;
    hud = true;
    paused = false;
    until = null;
    time = resultsDuration;
  } else if (until !== null) {
    paused = !paused;
  } else if (still()) {
    const index = cues.indexOf(cue());
    const next =
      phase() === "raise" || phase() === "wild" ? "final" : cues[(index + 1) % cues.length].screen;
    return selectHand(next, true, true);
  } else {
    get("street").value = "preflop";
    time = 0;
    until = duration;
    paused = false;
  }
  displayHand();
  schedule();
}

function replay() {
  if (reading()) {
    const scroll = get("resultScroll");
    scroll.scrollTop = Number(scroll.dataset.start);
    selectHand(phase());
  } else selectHand(still() && time === duration ? "river" : "final", false, true);
}

function reduce(value) {
  quiet = prefersStill.matches || value;
  if (still()) {
    time = reading() ? resultsDuration : atRest(phase());
    until = null;
    paused = false;
  }
  schedule();
}

function toggleGame() {
  hud = !hud;
  if (reading()) {
    comparing = paused = false;
    until = null;
    time = resultsDuration;
  }
  displayHand();
  schedule();
}

function focus(value) {
  main.classList.toggle("focus", value);
  get("hint").textContent = value ? "Full view. Tap the table to return." : "Preview controls shown.";
  fit();
}

function rotate(value) {
  winDraws = 0;
  wide = value;
  updateView();
  if (!table) paint();
}

function listen() {
  get("win").onclick = play;
  // A fling can swallow the next click, even on the comparison button outside the scroll area.
  get("win").ontouchend = (event) => {
    if (!reading() || !event.cancelable || event.touches.length || event.changedTouches.length !== 1)
      return;
    const touch = event.changedTouches[0];
    if (!event.currentTarget.contains(document.elementFromPoint(touch.clientX, touch.clientY))) return;
    event.preventDefault();
    play();
  };
  get("bunny").onclick = get("lilac").onclick = (event) => {
    event.stopPropagation();
    replay();
  };
  get("reset").onclick = replay;
  get("shortcut").onclick = () => {
    if (!reading()) return selectHand(phase() === "xp" || phase().endsWith("-loss") ? "loss" : "results");
    const open = comparing || !hud;
    comparing = paused = false;
    until = null;
    hud = true;
    time = resultsDuration;
    displayHand();
    schedule();
    jumpToReview(open);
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
    time = (Number(e.target.value) * length()) / 1000;
    until = time < length() ? length() : null;
    paused = until !== null;
    if (!reading()) syncScreen();
    schedule();
  };
  get("street").onchange = () => {
    // Carry the clean view across streets. Receipts and scores always open with controls.
    const keepUI = !reading() && !payout() && !["results", "loss"].includes(phase());
    selectHand(phase(), false, keepUI);
  };
  get("wager").onclick = (event) => {
    event.stopPropagation();
    selectHand(phase() === "raise" ? "river" : "raise", true);
  };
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
        selectHand("river", true);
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
    if (event.key.toLowerCase() === "w" && !get("reset").disabled) replay();
    if (
      event.code === "Space" &&
      event.target.tagName !== "BUTTON" &&
      event.target !== get("resultScroll")
    ) {
      event.preventDefault();
      play();
    }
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
  const direct =
    params.has("results") || params.has("loss") || params.has("review") || location.hash === "#results";
  if (direct) get("street").value = params.has("loss") ? "loss" : "results";
  updateView();
  listen();
  if (direct) selectHand(get("street").value, params.has("review"));
  else schedule();
  if (!reading()) {
    await get("ui").decode();
    if (still()) await get("poster").decode();
  }
  get("loading").hidden = true;
  main.dataset.ready = table ? "live" : "still";
  if (proof) {
    focus(true);
    window.proof = {
      table,
      data,
      render(index, exactFrame, fraction = 1) {
        if (wide !== Boolean(index)) rotate(Boolean(index));
        until = null;
        if (reading()) time = resultsDuration * fraction;
        paint(exactFrame);
      },
    };
  }
}
boot().catch((err) => {
  get("message").hidden = false;
  get("message").textContent = "The preview could not open. " + err.message;
});
