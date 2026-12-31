// A single illuminated, enamel score plate. Lettering, tiles and amounts are live.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, root } from "./studio.mjs";

function paint() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1024;
  const g = canvas.getContext("2d");
  g.scale(2.56, 2.56);
  g.lineJoin = "round";
  g.lineCap = "round";
  function metal(y, h, ...colors) {
    const grad = g.createLinearGradient(0, y, 0, y + h);
    colors.forEach((c, i) => grad.addColorStop(i / (colors.length - 1), "#" + c));
    return grad;
  }
  function trace(d, color, width = 0, glow = null, radius = 0) {
    g.save();
    if (glow) {
      g.shadowColor = glow;
      g.shadowBlur = radius * 2.56;
    }
    const p = typeof d === "string" ? new Path2D(d) : d;
    g.lineWidth = width;
    g.fillStyle = g.strokeStyle = color;
    if (width) g.stroke(p);
    else g.fill(p);
    g.restore();
  }
  function jewel(x, y, r, ink, glow = null) {
    const path = new Path2D();
    path.arc(x, y, r, 0, Math.PI * 2);
    trace(path, ink, 0, glow, 8);
  }
  function spark(x, y, r) {
    const p = new Path2D();
    for (let i = 0; i < 10; i++) {
      const t = (i / 5 - 0.5) * Math.PI,
        k = (i % 2 ? 0.48 : 1) * r;
      p.lineTo(x + Math.cos(t) * k, y + Math.sin(t) * k);
    }
    p.closePath();
    trace(p, "#9b342c", 5, "#ff6217", 12);
    trace(p, "#fff1a8", 3);
    trace(p, metal(y - r, r * 2, "fffcbb", "ffc64b", "fc6f1d"));
  }
  const trim = metal(
    20,
    360,
    "fffcc4",
    "ffa456",
    "d7511a",
    "ffe280",
    "fffbec",
    "f5a345",
    "ffb44d",
    "912832",
    "ffd484",
  );
  const arch =
    "M33 74 Q200 7 367 74 Q379 79 379 95 L379 248 Q379 265 366 274 L342 291 L335 348 Q333 367 315 369 Q200 382 85 369 Q67 367 65 348 L58 291 L34 274 Q21 265 21 248 L21 95 Q21 79 33 74Z";
  const line =
    "M44 89 Q200 29 356 89 Q362 91 362 99 L362 247 Q362 254 356 258 L326 280 L319 342 Q318 351 311 352 Q200 365 89 352 Q82 351 81 342 L74 280 L44 258 Q38 254 38 247 L38 99 Q38 91 44 89Z";
  g.save();
  g.translate(0, 9);
  trace(arch, "#0a0520", 17, "#120427", 10);
  trace(arch, "#812335", 11);
  trace(arch, "#410e37");
  g.restore();
  trace(arch, "#38102d", 17);
  trace(arch, trim, 12);
  trace(arch, "#ffedbc", 3);
  trace(arch, metal(28, 312, "b0204b", "732047", "47124a", "642160", "7b1b43"));
  trace(line, "#2f082b", 10);
  trace(line, metal(40, 310, "4e1360", "302060", "200e4a", "200d36", "101542"));
  trace(line, "#ff366f", 5, "#ff2141", 8);
  trace(line, "#ffdfa4", 1.8);
  for (let i = 0; i < 17; i++) {
    if (Math.abs(i - 8) < 2) continue;
    const x = 31 + (338 * i) / 16,
      y = 51 + 0.00118 * (x - 200) ** 2;
    jewel(x, y, 5, "#611431");
    jewel(x, y, 3.5, "#ffe155", "#ff9308");
    jewel(x, y - 0.9, 2, "#fffbc8");
  }
  for (const side of [1, -1]) {
    g.save();
    g.translate(200, 0);
    g.scale(side, 1);
    for (let j = 0; j < 7; j++) {
      const h = 107 + j * 23;
      jewel(170, h, 4.8, "#290d2d");
      jewel(170, h, 3.3, "#ffbe3b", "#ff6427");
      jewel(170, h - 0.7, 1.9, "#fff9c9");
    }
    for (let i = 0; i < 3; i++) {
      const y = 45 + i * 7;
      trace(
        "M12 " +
          y +
          " L" +
          (75 - i * 13) +
          " " +
          (y - 8 + i * 2) +
          " L" +
          (54 - i * 10) +
          " " +
          (y + 0.5) +
          " L14 " +
          (y + 7) +
          "Z",
        trim,
      );
    }
    trace("M78 276 L126 276 L145 260", "#de2b68", 5, "#ff3560", 8);
    trace("M78 276 L126 276 L145 260", "#ffed97", 1.5);
    g.restore();
  }
  jewel(200, 45, 33, "#621330", "#ff742d");
  jewel(200, 45, 30, trim);
  jewel(200, 45, 27, metal(17, 56, "ff5563", "c41b4a", "730e48"));
  spark(200, 44, 21);
  const counter = new Path2D();
  counter.roundRect(88, 289, 224, 66, 15);
  trace(counter, "#390d39", 10);
  trace(counter, trim, 5);
  trace(counter, metal(289, 62, "0c091e", "301121", "1b0b1b"));
  for (let y = 298; y < 351; y += 5)
    for (let x = 100; x <= 300; x += 5) jewel(x, y, 1.2, "#f25a202d");
  trace("M62 131 Q200 111 338 131 Q350 133 352 159 Q200 135 48 159 Q50 133 62 131Z", "#ff9beb0b");
  return canvas.toDataURL("image/webp", 0.96).split(",")[1];
}

const browser = await launch();
try {
  const page = await browser.newPage();
  const bytes = await page.evaluate(paint);
  writeFileSync(
    join(root, "apps/mobile/assets/images/ui/pinball-score.webp"),
    Buffer.from(bytes, "base64"),
  );
} finally {
  await browser.close();
}
