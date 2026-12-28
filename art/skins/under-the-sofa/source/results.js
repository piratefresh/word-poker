// Scroll the whole hand under the app's fixed header. Only the 1.14 s entrance needs redraws.
export const resultsDuration = 1.14;
const byId = (id) => document.getElementById(id);
const strip = byId("resultSheet");
const head = byId("resultHeader");
const scroll = byId("resultScroll");
const ctx = strip.getContext("2d", { alpha: false });
// Compose each changing plate before fading it. Otherwise the final amount and the
// counting amount are both visible during the first few frames.
const piece = document.createElement("canvas");
const local = piece.getContext("2d");
let sheet, key;
const content = byId("resultContent");
const footer = byId("afterHand");
let openAtEnd = new URLSearchParams(location.search).has("review");
const atEnd = () => scroll.scrollTop >= scroll.scrollHeight - scroll.clientHeight - 2;
let clearReview;
const jump = byId("reviewJump");

function updateJump() {
  const end = atEnd();
  const label = end ? "Scores" : "Review";
  if (jump.dataset.end !== String(end)) {
    jump.dataset.end = String(end);
    jump.firstElementChild.textContent = label;
  }
  if (!jump.hidden && !byId("score").hidden && byId("shortcut").textContent !== label)
    byId("shortcut").textContent = label;
}

export function jumpToReview(forceOpen = false) {
  const quiet = document.body.classList.contains("quiet") || document.querySelector("main.proof");
  scroll.scrollTo({
    top: !forceOpen && atEnd() ? Number(scroll.dataset.start) : scroll.scrollHeight,
    behavior: quiet ? "auto" : "smooth",
  });
  // An instant jump can finish before the next scroll event.
  updateJump();
}

function cancelResize() {
  for (const a of content.getAnimations({ subtree: true })) if (a.id === "review-toggle") a.cancel();
}

// Keep Show less and Confirm under the thumb. The button row, score and choices
// retain their scale while the empty frame opens up between them.
function resizeReview(change) {
  const ids = ["resultSheet", "dealOptions", "ratePrompt", "ratingChips", "ratingCaption", "more", "sendRating"];
  const patch = byId("patch");
  const quiet = document.body.classList.contains("quiet") || document.querySelector("main.proof");
  const bounds = () => [patch, ...ids.map(byId)].map((el) => el.getBoundingClientRect());
  const before = quiet ? null : bounds();
  cancelResize();
  change();
  scroll.scrollTop = scroll.scrollHeight;
  if (!before) return;
  const after = bounds();
  const scale = scroll.getBoundingClientRect().width / scroll.clientWidth;
  const opening = footer.classList.contains("expanded");
  const duration = opening ? 250 : 200;
  const timing = { duration, easing: "cubic-bezier(.23,1,.32,1)", id: "review-toggle" };
  for (const [i, node] of [patch, ...ids.map(byId)].entries()) {
    const a = before[i], b = after[i];
    if (!a.width || !b.width) continue;
    const dx = (a.left + a.right - b.left - b.right) / (2 * scale);
    const dy = (a.top + a.bottom - b.top - b.bottom) / (2 * scale);
    if (Math.abs(dx) + Math.abs(dy) < 0.1) continue;
    const resize = node === patch ? " scaleY(" + a.height / b.height + ")" : "";
    node.animate([{ transform: "translate(" + dx + "px," + dy + "px)" + resize }, { transform: "none" }], timing);
  }
  if (opening) {
    const delay = scroll.clientWidth > scroll.clientHeight ? 80 : 105;
    byId("details").animate(
      [{ opacity: 0, visibility: "hidden" }, { opacity: 1, visibility: "visible" }],
      { ...timing, delay, duration: duration - delay, fill: "backwards" },
    );
  }
}

// The mockup never submits a form or stores the note. Use the captured game's own scale and tags.
export function setupReview({ summary, captions, tags, limit }) {
  // The actions sit below the fold in landscape, even in the full-screen viewer.
  scroll.addEventListener("scroll", updateJump, { passive: true });
  jump.onclick = (event) => {
    event.stopPropagation();
    jumpToReview();
  };
  const sit = byId("sitOut");
  const more = byId("more");
  const details = byId("details");
  const ratingChips = byId("ratingChips");
  const note = byId("note");
  const send = byId("sendRating");
  const thanks = byId("thanks");
  const form = byId("rateForm");
  const caption = (level) => {
    byId("ratingCaption").textContent = captions[level - 1] ?? "Tap a button to rate · Local preview";
  };
  for (const [i, text] of summary.split(" · ").entries()) {
    if (i) byId("handSummary").append(document.createElement("i"));
    byId("handSummary").append(" " + text.toLowerCase() + " ");
  }
  // Taps in the review panel should not dismiss full view.
  footer.onclick = (e) => e.stopPropagation();
  let rating = 0;
  function eligible() {
    byId("count").textContent = note.value.length + " / " + limit;
    send.disabled = !rating && !byId("tags").querySelector('[aria-pressed="true"]') && !note.value.trim();
  }
  function select(level) {
    rating = level;
    for (const [i, item] of [...ratingChips.children].entries()) {
      item.classList.toggle("lit", i < rating);
      item.firstChild.checked = i + 1 === level;
    }
    caption(level);
    eligible();
  }
  for (const [index, title] of captions.entries()) {
    const label = document.createElement("label");
    const level = index + 1;
    label.className = "rating-chip";
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "rating";
    radio.value = String(level);
    radio.setAttribute("aria-label", level + " of " + captions.length + ". " + title);
    radio.onchange = () => select(level);
    radio.onfocus = () => caption(level);
    radio.onblur = () => caption(rating);
    label.onpointerenter = (e) => {
      if (e.pointerType === "mouse") caption(level);
    };
    label.onpointerleave = () => caption(rating);
    const number = document.createElement("span");
    number.textContent = String(level);
    label.append(radio, number);
    ratingChips.append(label);
  }
  for (const tag of tags) {
    const toggle = document.createElement("button");
    toggle.textContent = tag;
    toggle.setAttribute("aria-pressed", "false");
    toggle.onclick = () => {
      toggle.setAttribute("aria-pressed", String(toggle.getAttribute("aria-pressed") !== "true"));
      eligible();
    };
    byId("tags").append(toggle);
  }
  note.maxLength = limit;
  note.oninput = eligible;
  function expand(open) {
    footer.classList.toggle("expanded", open);
    more.setAttribute("aria-expanded", String(open));
    more.querySelector("span").textContent = open ? "Show less" : "Tell us more";
    details.hidden = !open;
  }
  more.onclick = () => resizeReview(() => expand(details.hidden));
  send.onclick = () => {
    if (send.disabled) return;
    const complete = () => {
      form.hidden = true;
      thanks.hidden = false;
      expand(false);
    };
    if (details.hidden) complete();
    else resizeReview(complete);
    note.value = "";
    select(0);
    for (const t of byId("tags").children) t.setAttribute("aria-pressed", "false");
    eligible();
    thanks.focus({ preventScroll: true });
  };
  function sitOut(value) {
    sit.setAttribute("aria-pressed", String(value));
    sit.querySelector("span").textContent = value ? "Deal me in" : "Sit out next hand";
    byId("resultDeal").lastElementChild.textContent = value ? "Watch next hand" : "Deal another";
  }
  sit.onclick = () => sitOut(sit.getAttribute("aria-pressed") !== "true");
  clearReview = () => {
    sitOut(false);
    note.value = "";
    for (const t of byId("tags").children) t.setAttribute("aria-pressed", "false");
    form.hidden = false;
    thanks.hidden = true;
    expand(false);
    select(0);
  };
}

// Replace the green scorecard substrate, retaining the app’s words, avatars,
// scores and typography. The separate comparison capture is never touched.
function tintPlates(img, edge) {
  const field = document.createElement("canvas");
  field.width = img.width;
  field.height = edge * 2;
  const painter = field.getContext("2d");
  painter.drawImage(img, 0, 0);
  const pixels = painter.getImageData(0, 0, field.width, field.height);
  const d = pixels.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    // Includes antialiasing along the rim, but excludes the mint net amount.
    if (g < 104 && g > r + 6 && g > b && b >= r - 2) {
      d[i] = Math.round(g * 0.95);
      d[i + 1] = Math.round(r * 1.28);
      d[i + 2] = Math.round(g * 1.23);
    }
  }
  painter.putImageData(pixels, 0, 0);
  return field;
}

async function decode(src) {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

export function place(button, { x, y, width, height }, w, h) {
  Object.assign(button.style, {
    left: (100 * x) / w + "%",
    top: (100 * y) / h + "%",
    width: (100 * width) / w + "%",
    height: (100 * height) / h + "%",
  });
}

export function showResults(id, meta, repaint) {
  if (key === id) return;
  cancelResize();
  const rotate = key && id && id.split("-")[1] === key.split("-")[1];
  // Touch focus can scroll a textarea into view without reaching the very bottom.
  // Follow an expanded rating across rotation while the player is writing.
  const writing =
    !footer.hidden && footer.classList.contains("expanded") && footer.contains(document.activeElement);
  const keepEnd = openAtEnd || (rotate && (atEnd() || writing));
  if (!rotate) clearReview();
  key = id;
  sheet = undefined;
  byId("score").hidden = !meta;
  delete byId("score").dataset.ready;
  if (!meta) return;
  const { header, scroll: length, back, menu, deal, heading, cards } = meta;
  const wide = id.startsWith("landscape");
  const [width, viewport] = wide ? [844, 390] : [390, 844];
  const height = length + header;
  head.width = strip.width = width * 2;
  head.height = 2 * header;
  strip.height = 2 * height;
  piece.width = 2 * Math.ceil(Math.max(heading.width, ...cards.map((c) => c.width)) + 40);
  piece.height = 2 * Math.ceil(Math.max(heading.height, ...cards.map((c) => c.height)) + 40);
  // The unscrolled 844 × 390 view cuts off the last 8 pt of the player's card.
  // Centre the four seats in the scroll viewport without resizing or moving them.
  const top = Math.min(...cards.map((card) => card.y));
  const bottom = Math.max(...cards.map((card) => card.y + card.height));
  const offset = bottom > viewport ? Math.round((top + bottom - header - viewport) / 2) : 0;
  strip.setAttribute("aria-label", [heading, ...cards].map((row) => row.label).join(". "));
  // Use the real control bounds, with the same extra tap area as the app header.
  place(
    byId("resultBack"),
    { x: back.x - 8, y: back.y - 8, width: back.width + 16, height: back.height + 16 },
    width,
    viewport,
  );
  place(byId("oldMenu"), menu, width, height);
  place(byId("oldDeal"), deal, width, height);
  const edge = Math.round(meta.board.y + meta.board.height);
  content.style.setProperty("--edge", edge + "px");
  Promise.all([decode(meta.foreground), decode(meta.deck), decode(meta.original)])
    .then(([ui, art, current]) => {
      if (key !== id) return;
      const rank = (card) => Number(card.label.match(/(\d+)(?:st|nd|rd|th) place/)?.[1] ?? 99);
      const order = [...cards].sort((a, b) => rank(a) - rank(b));
      sheet = { meta, ui: tintPlates(ui, edge), art, current, width, edge, order };
      scroll.dataset.start = String(offset);
      byId("score").dataset.ready = id;
      repaint();
      scroll.scrollTop = keepEnd ? scroll.scrollHeight : offset;
      updateJump();
      openAtEnd = false;
    })
    .catch((error) => {
      if (key !== id) return;
      byId("message").hidden = false;
      byId("message").textContent = "Unable to open the hand results. " + error.message;
    });
}

// The cards, numbers at rest and tile art always come from the actual screen.
// Entrance timing follows resultsEntrance in apps/mobile/src/constants/theme.ts.
function enter(ms) {
  const {
    ui,
    width,
    order,
    meta: { header, heading, amounts },
  } = sheet;
  const beat = (at, duration = 320) => Math.min(1, Math.max(0, (ms - at) / duration));
  function part({ x, y, width, height }, edge = 0, target = ctx) {
    const left = Math.round(x * 2) - 2 * edge,
      top = Math.round(y * 2) - 2 * edge;
    const w = Math.round(width * 2) + 4 * edge,
      h = Math.round(height * 2) + 4 * edge;
    target.drawImage(ui, left, top, w, h, left / 2, top / 2, w / 2, h / 2);
  }
  function plate(rect, decorate) {
    const { x, y, width: w, height: h } = rect;
    const left = Math.floor(x * 2),
      top = Math.floor(y * 2);
    local.setTransform(1, 0, 0, 1, 0, 0);
    local.clearRect(0, 0, piece.width, piece.height);
    local.setTransform(2, 0, 0, 2, -left, -top);
    part(rect, 0, local);
    decorate(local);
    ctx.drawImage(
      piece,
      0,
      0,
      Math.round(w * 2),
      Math.round(h * 2),
      left / 2,
      top / 2,
      Math.round(w * 2) / 2,
      Math.round(h * 2) / 2,
    );
  }
  ctx.save();
  ctx.scale(2, 2);
  part({ x: 0, y: 0, width, height: header });
  const fade = 1 - (1 - beat(0)) ** 3;
  ctx.globalAlpha = fade;
  const row = Math.round(amounts[0].y - 15);
  const count = beat(180, 700);
  plate({ ...heading, y: row, height: heading.y + heading.height - row + 1 }, (ctx) => {
    if (count < 1)
      for (const amount of amounts) {
        const { x, y, width, height, ink, paper } = amount;
        ctx.save();
        ctx.fillStyle = paper;
        ctx.fillRect(x - 1, y, width + 2, height);
        ctx.translate(x + width / 2, y + height / 2);
        ctx.scale(0.92 + 0.08 * count, 0.92 + 0.08 * count);
        ctx.textAlign = "center";
        ctx.font = "30px Lilita";
        ctx.fillStyle = ink;
        ctx.fillText("$" + Math.round(count * amount.amount), 0, 10.5);
        ctx.restore();
      }
  });
  ctx.save();
  const rise = beat(0);
  ctx.globalAlpha = fade * rise;
  ctx.translate(0, 10 * (1 - rise));
  part({ ...heading, height: row - heading.y });
  ctx.restore();
  for (const [index, card] of order.entries()) {
    const p = beat(index ? 520 + 70 * (index - 1) : 420);
    if (!p) continue;
    ctx.save();
    ctx.globalAlpha = p;
    ctx.translate(0, 14 * (1 - p));
    if (!card.plate) part(card, 4);
    else {
      const pulse = beat(740, 360);
      const { x, y, width, height } = card.plate;
      if (pulse > 0 && pulse < 1) {
        ctx.save();
        ctx.strokeStyle = "#ffd677";
        ctx.globalAlpha = 0.35 * (1 - pulse);
        ctx.beginPath();
        ctx.roundRect(
          x - 0.03 * width * pulse,
          y - 0.03 * height * pulse,
          width * (1 + 0.06 * pulse),
          height * (1 + 0.06 * pulse),
          12,
        );
        ctx.stroke();
        ctx.restore();
      }
      const above = card.y < 100 ? 18 : 6;
      plate(
        { x: card.x - 16, y: card.y - above, width: card.width + 32, height: card.height + above + 4 },
        (ctx) => {
          card.tiles.forEach((tile, i) => {
            const q = beat(640 + i * 40, 300);
            if (q === 1) return;
            const scale = q < 0.7 ? 0.8 + (0.26 * q) / 0.7 : 1 + (0.06 * (1 - q)) / 0.3;
            const { x, y, width, height } = tile;
            ctx.save();
            ctx.fillStyle = "#271433";
            ctx.fillRect(x - 0.5, y - 0.5, width + 1, height + 1);
            const cx = x + width / 2,
              cy = y + height / 2;
            ctx.translate(cx, cy);
            ctx.scale(scale, scale);
            ctx.translate(-cx, -cy);
            part(tile, 0, ctx);
            ctx.restore();
          });
        },
      );
    }
    ctx.restore();
  }
  ctx.restore();
}

export function paintResults(progress, compare, hud) {
  if (!sheet) return;
  if (compare || !hud || document.body.classList.contains("quiet")) cancelResize();
  const { current, art, ui } = sheet;
  ctx.drawImage(compare ? current : art, 0, 0);
  const revised = !compare && hud;
  if (revised) {
    if (progress >= 1) ctx.drawImage(ui, 0, 0);
    else enter(progress * resultsDuration * 1000);
  }
  head.getContext("2d").drawImage(strip, 0, 0, head.width, head.height, 0, 0, head.width, head.height);
  if (footer.hidden === revised) {
    // The original landscape form takes a whole screen. Match the bottom when comparing footers.
    const end = atEnd();
    content.classList.toggle("revised", revised);
    footer.hidden = !revised;
    if (end) scroll.scrollTop = scroll.scrollHeight;
  }
  footer.style.opacity = String(Math.min(1, Math.max(0, (progress * resultsDuration - 0.74) / 0.2)));
  footer.inert = progress * resultsDuration < 0.74;
  jump.hidden = !revised;
  byId("resultBack").hidden = !hud;
  byId("oldMenu").hidden = byId("oldDeal").hidden = !compare;
  byId("resultDeal").disabled = footer.inert;
  strip.setAttribute("aria-hidden", String(!hud));
}
