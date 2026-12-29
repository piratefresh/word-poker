import { mount } from "./scene.js";
import { cues, sipStarts, landing, hammer } from "./hand.mjs";
import { rate, knock, drink, offsets, drinkLead } from "./knock.mjs";
// Fit the game's own offline view with the regular background. All bets,
// actions, timer transitions and outcomes belong to the Expo game.
const gameNode = (key) => document.querySelector('[data-testid="' + key + '"]');
const label = (key) => gameNode(key)?.textContent.toUpperCase() || "";
const canvas = document.createElement("canvas");
canvas.id = "regular-live";
const wide = () => innerWidth > innerHeight;
const initial = Number(wide());
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const prefs = parent.gameResources;
const sounds = [];
let audio;
function unlock() {
  if (!window.AudioContext || reduced.matches || prefs.mute) return;
  try {
    audio ??= new AudioContext({ latencyHint: "interactive" });
    if (audio.state === "suspended") audio.resume().catch(() => {});
    if (!sounds.length)
      for (let i = 0; i < 8; i++) {
        const data = i < 5 ? knock(i) : drink(i - 5);
        const buffer = audio.createBuffer(1, data.length, rate);
        buffer.copyToChannel(data, 0);
        sounds.push(buffer);
      }
  } catch {
    audio = undefined;
  }
}
function hit(i) {
  if (!audio || prefs.mute || reduced.matches || !sounds[i]) return;
  const fx = audio.createBufferSource();
  fx.buffer = sounds[i];
  fx.connect(audio.destination);
  fx.start();
}
async function setup() {
  if (!canvas.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "low-power" })) {
    prefs.state();
    return;
  }
  const s = await mount(canvas, new Uint8Array(prefs.model).buffer, initial);
  addEventListener("pointerdown", unlock, { passive: true, capture: true });
  addEventListener("keydown", unlock);
  document.body.prepend(canvas);
  const style = document.createElement("style");
  style.textContent =
    '[data-testid^="table-scene-"]{visibility:hidden!important}#regular-live{position:fixed;top:50%;left:50%;pointer-events:none;z-index:-1}body.cheers [data-testid="simple-win-overlay"]{visibility:hidden!important;pointer-events:none!important}';
  document.head.append(style);
  canvas.addEventListener(
    "webglcontextlost",
    () => {
      style.remove();
      canvas.hidden = true;
      release();
      document.body.classList.remove("cheers");
    },
    { once: true },
  );
  const anchors = Object.fromEntries(
    cues.slice(0, 5).map(({ phase, hand }) => [phase.toUpperCase(), hand]),
  );
  const effects = [[hammer, 0]];
  for (const [i, start] of sipStarts.entries()) {
    const at = start + landing;
    effects.push([at - drinkLead, 5 + i], [at, i + 1]);
  }
  let target = 0,
    hand = 0,
    win = 0,
    toast = false,
    prev = "",
    layout = 0,
    frame = 0,
    last,
    idle = 0;
  let waiting,
    active,
    lastDraw = 0;
  function render() {
    s.draw(reduced.matches ? 0 : idle, win, layout, hand);
    canvas.dataset.hand = hand.toFixed(4);
    canvas.dataset.win = win.toFixed(4);
    canvas.dataset.mode = String(layout);
  }
  function resize() {
    const turn = initial !== Number(wide());
    canvas.style.width = turn ? "100vh" : "100vw";
    canvas.style.height = turn ? "100vw" : "100vh";
    canvas.style.transform = "translate(-50%,-50%)" + (turn ? " rotate(90deg)" : "");
    s.setView(Number(wide()));
    render();
  }
  function step(now) {
    frame = 0;
    if (document.hidden || canvas.hidden || !active) return;
    const dt = Math.min(0.055, Math.max(0, (now - (last ?? now)) / 1000));
    last = now;
    if (reduced.matches) {
      hand = target;
      win = toast ? 0.99 : 0;
      document.body.classList.remove("cheers");
      render();
      return;
    }
    const moving = hand < target;
    const cheering = toast && win < 1.65;
    if (moving) {
      const old = hand;
      hand = Math.min(target, hand + dt);
      for (const [time, i] of effects) if (old < time && time <= hand) hit(i);
    } else if (cheering) {
      const t = win;
      win = Math.min(1.65, win + dt);
      if (t < offsets[4] && win >= offsets[4]) hit(4);
      if (win >= 1.64) document.body.classList.remove("cheers");
    }
    const bubbling = hand > 0 && hand < 6.6;
    if (bubbling) idle += dt;
    if (moving || cheering || (bubbling && now - lastDraw > 32)) {
      render();
      lastDraw = now;
    }
    if (hand < target || bubbling || (toast && win < 1.65)) frame = requestAnimationFrame(step);
  }
  function wake() {
    if (!frame && active && !document.hidden) {
      last = undefined;
      frame = requestAnimationFrame(step);
    }
  }
  function reset() {
    clearTimeout(waiting);
    target = hand = win = idle = 0;
    toast = false;
    document.body.classList.remove("cheers");
  }
  function read() {
    const game = gameNode("game-screen");
    if (!game) {
      active = null;
      return;
    }
    if (active !== game) {
      active = game;
      for (let n = game; n; n = n.parentElement)
        n.style.setProperty("background", "transparent", "important");
      prev = "";
      reset();
      resize();
    }
    const phase = label("phase-capsule").split(/[\s0-9]/)[0];
    const turn = label("seat-status-hero").includes("YOUR TURN");
    const payout = !!gameNode("simple-win-overlay");
    const seatedOut = !!gameNode("sit-out-banner");
    const watching = seatedOut || label("seat-status-hero").includes("FOLD");
    const key = [phase, turn, payout, seatedOut, watching].join();
    if (prev === key) return;
    prev = key;
    if (phase === "PREFLOP" && !payout) reset();
    if (phase === "FLOP" && target === 0) {
      if (turn) {
        target = 1.2;
        clearTimeout(waiting);
      } else {
        clearTimeout(waiting);
        waiting = setTimeout(
          () => {
            if (label("phase-capsule").startsWith("FLOP") && target === 0) {
              target = 1.2;
              wake();
            }
          },
          watching ? 2050 : 3600,
        );
      }
    } else if (anchors[phase] !== undefined) target = Math.max(target, anchors[phase]);
    if (payout && !toast && target > 0) {
      toast = true;
      if (!reduced.matches) document.body.classList.add("cheers");
    }
    // Betting controls overlay the same table at every wager.
    layout = seatedOut ? 2 : 0;
    canvas.dataset.stage = phase;
    canvas.dataset.target = String(target);
    prefs.state?.({ phase, turn, payout });
    render();
    wake();
  }
  const watch = new MutationObserver(read);
  watch.observe(document.body, { childList: true, subtree: true, characterData: true });
  window.addEventListener("resize", resize);
  reduced.addEventListener("change", wake);
  document.addEventListener("visibilitychange", wake);
  read();
  function release() {
    if (!window.releaseTable) return;
    window.releaseTable = undefined;
    active = null;
    watch.disconnect();
    clearTimeout(waiting);
    cancelAnimationFrame(frame);
    window.removeEventListener("pointerdown", unlock, true);
    window.removeEventListener("keydown", unlock);
    window.removeEventListener("resize", resize);
    reduced.removeEventListener("change", wake);
    document.removeEventListener("visibilitychange", wake);
    if (audio && audio.state !== "closed") audio.close().catch(() => {});
    s.gl.dispose();
  }
  window.releaseTable = release;
  window.addEventListener(
    "pagehide",
    (event) => {
      if (!event.persisted) release();
    },
    { once: true },
  );
}
setup().catch((error) => {
  prefs.state();
  console.warn("The original table is active", error.message);
});
