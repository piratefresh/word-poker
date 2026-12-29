// Run Expo at the native game dimensions, then fit the entire frame.
// Resizing the iframe keeps the same React tree, game state and GLB clock.
const $ = (id) => document.getElementById(id);
const frame = $("table");
const area = $("area");
const orientation = matchMedia("(orientation: landscape)");
let wide = orientation.matches;
function fit() {
  const [w, h] = wide ? [844, 390] : [390, 844];
  const s = Math.min(2, area.clientWidth / w, area.clientHeight / h);
  frame.width = w;
  frame.height = h;
  frame.style.transform = "scale(" + s + ")";
  $("window").style.width = w * s + "px";
  $("window").style.height = h * s + "px";
}
new ResizeObserver(fit).observe(area);
orientation.onchange = () => {
  wide = orientation.matches;
  fit();
};
$("rotate").onclick = () => {
  wide = !wide;
  fit();
};
fit();

function bytes(value) {
  return Uint8Array.fromBase64
    ? Uint8Array.fromBase64(value)
    : Uint8Array.from(atob(value), (v) => v.charCodeAt(0));
}
function blob(data, type = "text/javascript") {
  return URL.createObjectURL(new Blob([data], { type }));
}
const assets = new Map();
let page;
const resources = (window.gameResources = {
  model: bytes($("model").textContent),
  assets,
  mute: !window.AudioContext,
  state: () => {
    $("message").hidden = true;
  },
  leave: () => {
    if (!$("end").hidden) return;
    frame.contentDocument?.defaultView?.releaseTable?.();
    frame.srcdoc = "<!doctype html><title>Practice ended</title>";
    frame.inert = true;
    $("message").hidden = true;
    $("end").hidden = false;
    $("deal").focus();
  },
});
$("model").remove();
$("sound").hidden = resources.mute;
$("sound").onclick = () => {
  resources.mute = !resources.mute;
  $("sound").setAttribute("aria-pressed", String(!resources.mute));
};
function restart() {
  if (!page) return;
  $("end").hidden = true;
  frame.inert = false;
  $("message").textContent = "Dealing a practice hand…";
  $("message").hidden = false;
  frame.contentDocument?.defaultView?.releaseTable?.();
  frame.srcdoc = page;
}
$("again").onclick = $("deal").onclick = restart;
async function start() {
  const { doc, scripts, out } = JSON.parse($("game").textContent);
  $("game").remove();
  await Promise.all(
    Object.entries(out).map(async ([url, [type, encoded]]) => {
      const stream = new Blob([bytes(encoded)]).stream().pipeThrough(new DecompressionStream("gzip"));
      assets.set(url, blob(await new Response(stream).arrayBuffer(), type));
    }),
  );
  const add = (src) => '<script src="' + src + '"><\/script>';
  let template = doc;
  for (const [name, url] of assets)
    if (template.includes(name)) template = template.replaceAll(name, url);
  page = template
    .replace("<head>", "<head>" + add(blob(offline)))
    .replace(
      "</body>",
      () => add(blob(engine)) + scripts.map((src) => add(assets.get(src))).join("\n") + "</body>",
    );
  restart();
}
start().catch((e) => {
  $("message").textContent = "Open this file in a current desktop browser.";
  console.error(e.message);
});
