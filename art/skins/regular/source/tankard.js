// Oak, pewter, honey ale and foam. Grain runs in local stave coordinates.
const {
  ctx,
  canvas,
  area,
  path,
  oval,
  circle,
  rect,
  paint,
  flecks,
  rand,
  between,
  noise,
  smooth,
  bell,
  clamp,
  tau,
} = window.studio;
const { floor, sin, cos, min, hypot, PI, atan2 } = Math;

function wood(x, y) {
  const q = x + 8 * noise(x / 37, y / 133) + 2.7 * noise(x / 28, y / 45) + 1.1 * noise(x / 17, y / 23);
  const dark = noise(q / 3, y / 67) + noise(q / 1.5, y / 33) * 0.37;
  const knot = 0.71 * noise(q / 16, y / 116) + 0.44 * noise(q / 22, y / 216);
  return (
    29 * knot +
    noise(q / 6, y / 112) * 8 +
    noise(q / 9, y / 20) * 6 +
    noise(q / 33, y / 6) * 2.7 +
    smooth(-0.64, -1, dark) * 27 -
    smooth(0.45, 1.32, dark) * 39 +
    sin(q * 0.36) * 6 +
    between(-2.6, 2.6)
  );
}

area(0, 0, 2048, 768, (w, h) => {
  const tint = Array.from({ length: 16 }, () => between(0.85, 1.13));
  paint(w, h, (x, y) => {
    const i = floor(x / 128),
      u = x - i * 128,
      v = y / 768;
    const cut = 0.64 + smooth(0, 7, min(u, 128 - u)) * 0.36;
    const band =
      1 - 0.48 * bell((v - 0.225) * 10) - 0.53 * bell((v - 0.865) * 11) - 0.4 * bell((v - 0.054) * 24);
    const n = wood(x, y) + 7 * noise(x / 20, y / 54);
    const c = tint[i] * cut * band * (1 - 0.29 * v) + 0.17 * bell((v - 0.404) * 4.6);
    return [(188 + n) * c, (84 + n * 0.84) * c, (34 + n * 0.49) * c];
  });
  for (let i = 0; i < 1600; i++) {
    const x = rand() * w,
      y = rand() * h,
      a = between(-0.13, 0.13),
      l = between(17, 111),
      s = between(1.3, 4.1);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    path(
      rand() < 0.53 ? "#ffcb6f46" : "#4d07194c",
      null,
      0,
      "M0 0 Q" + s + " 16 0 " + l + " L-1 " + l * 0.6 + "Z",
    );
    ctx.restore();
  }
  for (let i = 0; i < 480; i++) {
    const x = rand() * w,
      y = rand() * h,
      a = between(-1.1, 1.1),
      l = between(6, 21);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    path("#53211a5a", null, 0, "M0 0Q7 -4 " + l + " 0L6 1Z");
    path("#fdae5880", null, 0, "M1 1Q7 0 " + l + " .8L6 2Z");
    ctx.restore();
  }
  flecks(w, h, 3500, ["#40172924", "#ffca742e", "#6424101d"], 1.2, 2.1);
});

// Cast iron hoops with a few warm reflections from the lamp and brighter worn edges.
area(0, 768, 2048, 256, (w, h) => {
  paint(w, h, (x, y) => {
    const u = x / w,
      v = y / h;
    const hammer =
      8 * noise(x / 22, y / 60) +
      noise(x / 10, y / 17) * 5 +
      noise(x / 62, y / 84) * 9 +
      3 * noise(x / 54, y / 2.5) +
      between(-2.6, 2.6);
    const glint =
      bell((u - 0.329) * 20) * 0.92 +
      bell((u - 0.282) * 59) * 0.4 +
      bell((u - 0.643) * 46) * 0.81 +
      bell((u - 0.601) * 83) * 0.28 +
      0.45 * bell((u - 0.518) * 27) +
      0.42 * bell((u - 0.917) * 12);
    const bounce = bell((v - 0.84) * 7) * 0.18 + bell((v - 0.096) * 36) * 0.44;
    const band = clamp(0.13 + glint + 0.36 * cos(v * PI) * cos(u * 38) + bounce);
    const gold = bell((u - 0.306) * 15) + bell((u - 0.565) * 34) * 0.73;
    return [
      29 + 164 * band + hammer + gold * 54,
      28 + 152 * band + hammer + gold * 24,
      48 + 164 * band + hammer - gold * 17,
    ];
  });
  for (let i = 0; i < 850; i++) {
    const x = rand() * w,
      y = rand() * h,
      a = between(-1.3, 1.3),
      l = between(2, 24);
    oval(x, y, l, 0.86, "#1a111c55", a);
    oval(x, y + 1, l * 0.85, 0.65, "#fff8cf5c", a);
  }
  rect("#ffeac06b", 0, 16, w, 3);
  rect("#22101755", 0, 228, w, 6);
});

// Interior staves get darker toward the foot. Little broken tide marks
// remain on the inside as the liquid moves past them.
area(0, 1024, 1024, 512, (w, h) => {
  paint(w, h, (x, y) => {
    const u = x % 64,
      d = y / h;
    const n = wood(x * 1.6, y * 1.24);
    const t = (0.44 + 0.56 * smooth(0.9, 0, d)) * (0.5 + 0.5 * smooth(1, 5, min(u, 64 - u)));
    return [(145 + n) * t, (66 + n * 0.84) * t, (23 + n * 0.49) * t + 5];
  });
  for (const [level, shift] of [
    [47, 0],
    [172, 136],
    [320, 250],
  ]) {
    for (let i = 0; i < 1450; i++) {
      const x = rand() * w;
      const a = noise((x + shift) / 54, level);
      const b = noise(x / 10, level) * 0.5 + a;
      if (b < -0.125) continue;
      const r = between(0.49, 4.65);
      const y = level + 7 * a + between(-10, 10) * b + between(0, 10);
      oval(x, y, r, r * 0.73, "#ffe7ae" + (b > 0.15 ? "6a" : "58"), between(-0.5, 0.5));
    }
  }
});

area(1024, 1024, 1024, 512, (w, h) => {
  paint(w, h, (x, y) => {
    const n = wood(y * 1.9, x * 0.77);
    const ring = 10 * sin(y * 0.33 + noise(x / 61, y / 18) * 0.9);
    const spec = bell((y - 150) * 0.024) * 24;
    return [
      207 + n + ring + spec,
      114 + n * 0.84 + ring + spec * 1.38,
      47 + n * 0.54 + ring * 0.4 + spec * 0.8,
    ];
  });
  flecks(w, h, 5100, ["#fff1ad38", "#7c36212d", "#f6c47648"], 3.5, 0.59);
});

// Liquid, with refracted light opposite the window.
area(0, 1536, 512, 512, (w, h) => {
  paint(w, h, (x, y) => {
    const X = (x - 256) / 248,
      Y = (y - 256) / 248;
    const d = hypot(X, Y),
      a = atan2(Y, X);
    const n = noise(x / 68, y / 61) * 0.118 + noise(x / 16, y / 15) * 0.052 + between(-0.015, 0.015);
    const r = d + noise(x / 35, y / 38) * 0.036;
    const caustic = bell((r - 0.81) * 14) * (0.22 + 0.28 * cos(2 * a + 1));
    const heat = 0.44 + X * 0.31 + Y * 0.31 + 0.12 * sin(a * 3 + d * 4) * d + caustic + n;
    const c = clamp(heat + 0.13 * bell((X - 0.16) * 4) - 0.44 * bell((r - 0.98) * 19));
    return [133 + 186 * c, 35 + 166 * c * c, 2 + 29 * c * c];
  });
  for (const [rad, a, len, line] of [
    [211, 0.52, 0.81, 5],
    [227, 1.25, 0.31, 3],
    [218, 2.21, 0.52, 4],
    [202, 3.44, 0.46, 6],
    [147, 0.36, 0.39, 3],
  ]) {
    ctx.beginPath();
    ctx.arc(256, 256, rad, a, a + len);
    ctx.strokeStyle = "#fff99aa0";
    ctx.lineWidth = line;
    ctx.stroke();
  }
  for (let i = 0; i < 310; i++) {
    const r = rand() * 245,
      a = rand() * tau;
    const x = 256 + cos(a) * r,
      y = 256 + sin(a) * r,
      d = between(0.77, 3.5);
    circle(x, y, d, "#ffc52f42", "#fff19780", 1.5);
    oval(x - 0.34 * d, y - 0.55 * d, d * 0.63, d * 0.2, "#ffffb7c5", -0.52);
  }
  for (let i = 0; i < 38; i++) {
    const r = between(72, 229),
      a = rand() * tau;
    ctx.save();
    ctx.translate(256 + cos(a) * r, 256 + sin(a) * r);
    ctx.rotate(a + PI / 2);
    oval(0, 0, between(6, 32), between(1, 2.8), "#ffdf5d77");
    ctx.restore();
  }
});

// Bubbles on a velvety head. Large forms and the bright broken edge are geometry.
area(512, 1536, 512, 512, (w, h) => {
  paint(w, h, (x, y) => {
    const n = noise(x / 11, y / 13) * 6 + noise(x / 38, y / 34) * 8 + between(-3, 3);
    return [255 + n, 246 + n, 215 + n];
  });
  for (let i = 0; i < 2760; i++) {
    const x = rand() * w,
      y = rand() * h,
      d = between(0.48, 3.97);
    circle(x, y, d, "#f5c1813d", "#d38a4436", d * 0.36);
    oval(x - 0.34 * d, y - 0.37 * d, d * 0.68, d * 0.42, "#fffcefcb", -0.73);
  }
  flecks(w, h, 2900, ["#ffe79840", "#92320717", "#fffde7b2"], 1.1, 1.3);
});
rect("#ffffff", 1024, 1536, 1024, 512);
window.studio.props = canvas.toDataURL("image/png").split(",")[1];
