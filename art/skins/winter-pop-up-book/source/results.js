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
const paper = byId("paper");
const footer = byId("afterHand");
let openAtEnd = new URLSearchParams(location.search).has("review");
const atEnd = () => scroll.scrollTop >= scroll.scrollHeight - scroll.clientHeight - 2;
let clearReview;

function cancelFold() {
  for (const a of paper.getAnimations({ subtree: true })) if (a.id === "letter-fold") a.cancel();
}

// Measure before and after folding the letter. Keep its right edge under the player's thumb.
// Only the paper changes size. The book, type, buttons and ornaments travel at their original scale.
function foldLetter(change) {
  const stock = byId("stock");
  const still = document.body.classList.contains("quiet") || document.querySelector("main.proof");
  const ids = [
    "resultSheet",
    "snowlight",
    "dealOptions",
    "ratePrompt",
    "ornaments",
    "ratingCaption",
    "more",
    "sendRating",
  ];
  const bounds = () => [stock, ...ids.map(byId)].map((el) => el.getBoundingClientRect());
  const before = still ? null : bounds();
  cancelFold();
  change();
  scroll.scrollTop = scroll.scrollHeight;
  if (!before) return;
  const after = bounds();
  const scale = scroll.getBoundingClientRect().width / scroll.clientWidth;
  const opening = footer.classList.contains("expanded");
  const wide = scroll.clientWidth > scroll.clientHeight;
  const duration = opening ? 250 : 200;
  const timing = { duration, easing: "cubic-bezier(.23,1,.32,1)", id: "letter-fold" };
  const px = (delta) => delta / scale + "px";
  const old = before[0],
    now = after[0];
  // Animate the edges of the nine-slice border so the spruce and stamp don't stretch.
  stock.animate(
    [
      {
        left: px(old.left - now.left),
        top: px(old.top - now.top),
        right: px(now.right - old.right),
        bottom: px(now.bottom - old.bottom),
      },
      { left: "0px", top: "0px", right: "0px", bottom: "0px" },
    ],
    timing,
  );
  for (const [i, id] of ids.entries()) {
    const a = before[i + 1],
      b = after[i + 1];
    if (!a.width || !b.width) continue;
    const x = px((a.left + a.right - b.left - b.right) / 2);
    const y = px((a.top + a.bottom - b.top - b.bottom) / 2);
    if (id === "dealOptions" && wide) {
      // The stack becomes a single row at the book edge. Keep it clear while the paper opens.
      byId(id).animate(
        [
          { opacity: 0, visibility: "hidden" },
          { opacity: 0, visibility: "hidden", offset: opening ? 0.24 : 0.34 },
          { opacity: 1, visibility: "visible", offset: 0.85 },
        ],
        { duration, id: "letter-fold" },
      );
    } else {
      const shift = id === "snowlight" ? px(a.top - b.top) : y;
      byId(id).animate(
        [{ transform: "translate(" + x + ", " + shift + ")" }, { transform: "none" }],
        timing,
      );
    }
  }
  if (opening)
    byId("details").animate(
      [
        { opacity: 0, visibility: "hidden" },
        { opacity: 1, visibility: "visible" },
      ],
      {
        ...timing,
        // In portrait the control moves up 267 pt. Keep the tags hidden until
        // its lower edge is clear, then finish with the paper.
        delay: wide ? 90 : 145,
        duration: wide ? 160 : 105,
        fill: "backwards",
      },
    );
}

// The mockup never submits a form or stores the note. Use the captured game's own scale and tags.
export function setupReview({ summary, captions, tags, limit }) {
  const sit = byId("sitOut");
  const more = byId("more");
  const details = byId("details");
  const ornaments = byId("ornaments");
  const note = byId("note");
  const send = byId("sendRating");
  const thanks = byId("thanks");
  const form = byId("rateForm");
  const caption = (level) => {
    byId("ratingCaption").textContent = captions[level - 1] ?? "Tap an ornament to rate";
  };
  for (const [i, text] of summary.split(" · ").entries()) {
    if (i) byId("handSummary").append(document.createElement("i"));
    byId("handSummary").append(" " + text.toLowerCase() + " ");
  }
  // Taps within the letter should not dismiss full view.
  footer.onclick = (e) => e.stopPropagation();
  let rating = 0;
  function eligible() {
    byId("count").textContent = note.value.length + " / " + limit;
    send.disabled = !rating && !byId("tags").querySelector('[aria-pressed="true"]') && !note.value.trim();
  }
  function select(level) {
    rating = level;
    for (const [i, item] of [...ornaments.children].entries()) {
      item.classList.toggle("lit", i < rating);
      item.firstChild.checked = i + 1 === level;
    }
    caption(level);
    eligible();
  }
  for (const [index, title] of captions.entries()) {
    const label = document.createElement("label");
    const level = index + 1;
    label.className = "ornament";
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
    ornaments.append(label);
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
  more.onclick = () => foldLetter(() => expand(details.hidden));
  send.onclick = () => {
    if (send.disabled) return;
    const complete = () => {
      form.hidden = true;
      thanks.hidden = false;
      expand(false);
    };
    if (details.hidden) complete();
    else foldLetter(complete);
    note.value = "";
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
  cancelFold();
  const rotate = key && id && id.split("-")[1] === key.split("-")[1];
  // Touch focus can scroll a textarea into view without reaching the very bottom.
  // Follow the open postcard across rotation while the player is writing.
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
  paper.style.setProperty("--edge", edge + "px");
  Promise.all([decode(meta.foreground), decode(meta.deck), decode(meta.original)])
    .then(([ui, art, current]) => {
      if (key !== id) return;
      const rank = (card) => Number(card.label.match(/(\d+)(?:st|nd|rd|th) place/)?.[1] ?? 99);
      const order = [...cards].sort((a, b) => rank(a) - rank(b));
      sheet = { meta, ui, art, current, width, edge, order };
      scroll.dataset.start = String(offset);
      byId("score").dataset.ready = id;
      repaint();
      scroll.scrollTop = keepEnd ? scroll.scrollHeight : offset;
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
            ctx.fillStyle = "#0e231a";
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
  if (compare || !hud || document.body.classList.contains("quiet")) cancelFold();
  const { current, art, ui, edge } = sheet;
  ctx.drawImage(compare ? current : art, 0, 0);
  const revised = !compare && hud;
  if (revised) {
    if (progress >= 1) ctx.drawImage(ui, 0, 0, strip.width, 2 * edge, 0, 0, strip.width, 2 * edge);
    else enter(progress * resultsDuration * 1000);
  }
  head.getContext("2d").drawImage(strip, 0, 0, head.width, head.height, 0, 0, head.width, head.height);
  if (footer.hidden === revised) {
    // The original landscape form takes a whole screen. Match the bottom when comparing footers.
    const end = atEnd();
    paper.classList.toggle("revised", revised);
    footer.hidden = !revised;
    if (end) scroll.scrollTop = scroll.scrollHeight;
  }
  footer.style.opacity = String(Math.min(1, Math.max(0, (progress * resultsDuration - 0.74) / 0.2)));
  footer.inert = progress * resultsDuration < 0.74;
  byId("resultBack").hidden = !hud;
  byId("oldMenu").hidden = byId("oldDeal").hidden = !compare;
  byId("resultDeal").disabled = footer.inert;
  strip.setAttribute("aria-hidden", String(!hud));
}
