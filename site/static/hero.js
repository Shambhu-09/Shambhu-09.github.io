// Home page hero: a live laser scan of a real forest.
// The photograph is Shambhu's own: the spruce forest below Katahdin, Maine. The drone glides just above the
// treetops. Where its laser has passed, the trees turn into a point cloud, coloured by height the way LiDAR
// pictures are, and then they slowly become the photograph again. The survey plane passes high above.
// Left alone, the drone flies its own lines; on a computer it follows the visitor's pointer.
(() => {
  const canvas = document.getElementById("scan");
  if (!canvas) return;
  const ctx = canvas.getContext("2d"), Craft = window.Craft;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const calm = () => reduce || (window.Motion && Motion.paused);
  const isDark = () => document.documentElement.dataset.theme !== "light";
  const base = (window.SITE_BASE || "") + "/images/scene/";
  const photo = new Image(); photo.decoding = "async"; photo.src = base + "forest.webp";     // the same trees cut out: tells the laser where each tree is
  const view = new Image(); view.decoding = "async";                                         // the photograph itself
  const pickView = () => { const u = base + (isDark() ? "hero-scene.webp" : "hero-scene-day.webp"); if (view.getAttribute("src") !== u) view.src = u; };
  pickView();

  const PV = { w: 2576, h: 970, cut: 270, cutH: 860 };       // the photograph in its own pixels, and where the cut-out trees sit in it
  const COL = 4, HALF = 0.25;                                // width of one scanned column; half angle of the drone's scan
  let W = 0, H = 0, dpr = 1, woods = null, points = null, scratch = null, sx = null, mask = null, mx = null, strip = null;
  let canopy = null, seen = null, cone = null, t0 = performance.now(), last = t0, clock = 0;
  const drone = { x: 0, y: 0, tilt: 0, vx: 0 }, plane = { x: 0, y: 0, a: 0 };
  let pointerX = null;

  let seed = 7;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  const wide = () => W > 760;
  // where the introduction ends, as a share of the width; the photograph is clear to the right of it
  const edge = () => Math.min(0.62, ((W - Math.min(W, 1840)) / 2 + Math.min(48, W * 0.04) + 560) / W);
  const clear = (x) => (wide() ? smooth((x / W - edge() + 0.01) / 0.16) : 1);
  const canvasOf = (k, read) => { const c = document.createElement("canvas"); c.width = Math.ceil(W * k); c.height = Math.ceil(H * k); const x = c.getContext("2d", { willReadFrequently: !!read }); x.setTransform(k, 0, 0, k, 0, 0); return [c, x]; };

  function layout() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const box = canvas.getBoundingClientRect();
    W = Math.max(320, box.width); H = Math.max(320, box.height);
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    plant();
  }

  // Draw the photograph once, find the treetops in it, and measure every tree: that is the point cloud.
  function plant() {
    canopy = null;
    if (!photo.complete || !photo.naturalWidth || !view.complete || !view.naturalWidth) return;
    const low = 330 + W * 0.2, s = wide() ? Math.max(W / PV.w, H / PV.h) : Math.max(W / PV.w, low / PV.h), w = PV.w * s, h = PV.h * s;
    const left = W - w, top = wide() ? Math.min(0, (H - h) * 0.6) : H - h;
    let p, q, m;
    [woods, p] = canvasOf(dpr); p.imageSmoothingQuality = "high"; p.drawImage(view, left, top, w, h);
    p.globalCompositeOperation = "destination-out"; fade(p, top);
    const [, r] = canvasOf(1, true); r.drawImage(photo, left, top + PV.cut * s, w, PV.cutH * s);
    const cw = Math.ceil(W), ch = Math.ceil(H), d = r.getImageData(0, 0, cw, ch).data;
    canopy = new Float32Array(cw + 1).fill(ch);
    [points, q] = canvasOf(dpr); seed = 7;
    const tall = 560 * s, from = Math.max(0, Math.floor(wide() ? W * (edge() - 0.02) : 0));
    for (let x = 0; x < cw; x++) for (let y = 0; y < ch; y++) if (d[(y * cw + x) * 4 + 3] > 120) { canopy[x] = y; break; }
    const size = W > 1100 ? 1.25 : 1.1;
    for (let x = from; x < cw; x++) {
      const tip = canopy[x], vis = clear(x);
      for (let y = tip; y < ch; y++) {
        const k = (y * cw + x) * 4; if (d[k + 3] < 120) continue;
        const l = (d[k] * 0.3 + d[k + 1] * 0.59 + d[k + 2] * 0.11) / 255, up = y > 0 ? (d[k - cw * 4] * 0.3 + d[k - cw * 4 + 1] * 0.59 + d[k - cw * 4 + 2] * 0.11) / 255 : l;
        const lit = Math.min(1, l * 1.5 + Math.max(0, l - up) * 2.4), first = y - tip < 3;     // branches facing the sky send more light back
        if (rand() > (first ? 0.75 : 0.02 + 0.5 * lit * lit) * vis) continue;
        const tone = colour(0.55 * Math.min(1, (ch - y) / tall) + 0.45 * (1 - (y - tip) / Math.max(40, ch - tip))), b = 0.55 + 0.6 * lit;
        q.fillStyle = `rgba(${Math.min(255, tone[0] * b) | 0},${Math.min(255, tone[1] * b) | 0},${Math.min(255, tone[2] * b) | 0},${0.62 + 0.38 * lit})`;
        const z = size * (0.75 + rand() * 0.55); q.fillRect(x + rand() - z / 2, y + rand() - z / 2, z, z);
      }
    }
    q.globalCompositeOperation = "destination-out"; foot(q);
    const n = Math.ceil(W / COL) + 1; if (!seen || seen.length !== n) seen = new Float32Array(n);
    [scratch, sx] = canvasOf(dpr);
    mask = document.createElement("canvas"); mask.width = n; mask.height = 1; mx = mask.getContext("2d"); strip = mx.createImageData(n, 1);
    makeCone();
    const [a, b] = range(); if (!drone.x || drone.x > W) { drone.x = W * (a + b) / 2; } drone.y = flyHeight(drone.x);
  }

  // height colours: deep blue near the ground, then aqua and green, and evening gold at the treetops
  const RAMP = [[44, 92, 235], [38, 164, 246], [76, 220, 196], [182, 236, 128], [255, 220, 104], [255, 178, 74]];
  function colour(u) { const v = Math.max(0, Math.min(0.999, u)) * (RAMP.length - 1), i = Math.floor(v), f = v - i; return RAMP[i].map((c, k) => c + (RAMP[i + 1][k] - c) * f); }

  // the photograph melts into the page at its lower edge
  function foot(x) {
    const deep = wide() ? H * 0.26 : 90, g = x.createLinearGradient(0, H - deep, 0, H);
    for (let k = 0; k <= 12; k++) g.addColorStop(k / 12, `rgba(0,0,0,${smooth(k / 12)})`);
    x.fillStyle = g; x.fillRect(0, H - deep, W, deep + 1);
  }
  // a quiet background behind the words: left on a computer, above on a phone
  function fade(x, top) {
    foot(x);
    if (wide()) {
      const a = edge() - 0.12, b = a + 0.34, g = x.createLinearGradient(0, 0, W * b, 0); g.addColorStop(0, "rgba(0,0,0,.94)");
      for (let k = 0; k <= 16; k++) { const t = k / 16, e = t * t * t * (t * (t * 6 - 15) + 10); g.addColorStop(Math.min(1, (a + (b - a) * t) / b), `rgba(0,0,0,${(1 - e) * 0.94})`); }
      x.fillStyle = g; x.fillRect(0, 0, W * b, H);
    } else { const g = x.createLinearGradient(0, top, 0, top + 80); g.addColorStop(0, "rgba(0,0,0,1)"); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(0, 0, W, top + 80); }
  }

  // The scan light: a soft cone without hard edges, brightest at the sensor
  function makeCone() {
    const n = 300, hgt = 420, c = document.createElement("canvas"); c.width = n; c.height = hgt; const x = c.getContext("2d"), im = x.createImageData(n, hgt);
    for (let j = 0; j < hgt; j++) for (let i = 0; i < n; i++) {
      const v = (j + 0.5) / hgt, u = Math.abs((i + 0.5) / n * 2 - 1) / v, k = (j * n + i) * 4;
      const side = 1 - smooth((u - 0.35) / 0.65), far = Math.pow(1 - v, 1.25) * 0.5 + 0.06 * (1 - smooth((v - 0.6) / 0.4));
      im.data[k] = 170; im.data[k + 1] = 226; im.data[k + 2] = 255; im.data[k + 3] = 255 * side * far * smooth(j / 10);
    }
    x.putImageData(im, 0, 0); cone = c;
  }

  const range = () => (wide() ? [edge() + 0.13, W > 1100 ? 0.91 : 0.86] : [0.2, 0.8]);
  const droneW = () => (W > 1100 ? Math.min(176, W * 0.1) : wide() ? 128 : 92), planeW = () => (W > 1100 ? Math.min(128, W * 0.075) : wide() ? 100 : 74);
  // the drone keeps a safe height above the tallest treetop under it
  function flyHeight(x) {
    let top = H; const r = droneW() * 0.75;
    for (let i = Math.max(0, x - r | 0); i < Math.min(W, x + r); i += 3) top = Math.min(top, canopy[i]);
    return Math.max(wide() ? H * 0.2 : 0, top - droneW() * 0.3);
  }

  function reveal(dt) {
    const span = Math.tan(HALF) * (H - drone.y) * 1.05, a = (drone.x - span) / COL, b = (drone.x + span) / COL, out = Math.exp(-dt / 7.5);
    for (let i = 0; i < seen.length; i++) {
      seen[i] *= out;
      if (i > a && i < b) { const most = smooth((1 - Math.abs(i * COL - drone.x) / span) * 1.35); if (seen[i] < most) seen[i] = Math.min(most, seen[i] + dt * 1.9); }
    }
  }

  function draw(now) {
    ctx.clearRect(0, 0, W, H);
    if (woods) ctx.drawImage(woods, 0, 0, W, H);
    if (!canopy) return;
    const n = seen.length, dark = isDark();
    const lay = (level) => { for (let i = 0; i < n; i++) strip.data[i * 4 + 3] = 255 * level(seen[i]); mx.putImageData(strip, 0, 0); };
    // the photograph steps back a little where the laser has measured it ...
    lay((v) => smooth(v) * (dark ? 0.6 : 0.5));
    sx.globalCompositeOperation = "source-over"; sx.clearRect(0, 0, W, H); sx.drawImage(mask, 0, 0, n * COL, H);
    sx.globalCompositeOperation = "source-in"; sx.fillStyle = dark ? "#07142b" : "#0f2748"; sx.fillRect(0, 0, W, H);
    sx.globalCompositeOperation = "destination-in"; sx.drawImage(shape(), 0, 0, W, H);
    ctx.drawImage(scratch, 0, 0, W, H);
    // ... and its points light up
    lay((v) => smooth(v * 1.15));
    sx.globalCompositeOperation = "source-over"; sx.clearRect(0, 0, W, H); sx.drawImage(mask, 0, 0, n * COL, H);
    sx.globalCompositeOperation = "source-in"; sx.drawImage(points, 0, 0, W, H);
    ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = 0.95; ctx.drawImage(scratch, 0, 0, W, H); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
    beam(now);
    if (Craft) {
      if (plane.a > 0) { ctx.globalAlpha = plane.a; Craft.plane(ctx, plane.x, plane.y, planeW(), 1, Math.sin(now / 2100) * 0.014 - 0.02); ctx.globalAlpha = 1; }
      Craft.drone(ctx, drone.x, drone.y, droneW(), drone.tilt, now);
    }
  }
  // the area of the trees only, so the sky never darkens
  let trees = null, treesOf = null;
  function shape() {
    if (treesOf === points) return trees;
    let x; [trees, x] = canvasOf(1); treesOf = points; x.fillStyle = "#000";
    x.beginPath(); x.moveTo(0, H); for (let i = 0; i < W; i++) x.lineTo(i, canopy[i] + 1); x.lineTo(W, H); x.fill();
    x.globalCompositeOperation = "destination-out"; foot(x);
    if (wide()) { const a = edge() - 0.01, g = x.createLinearGradient(W * a, 0, W * (a + 0.17), 0); g.addColorStop(0, "#000"); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(0, 0, W * (a + 0.17), H); }
    return trees;
  }

  function beam(now) {
    const x = drone.x, y = drone.y, len = (H - y) * 0.94, half = Math.tan(HALF) * len;
    ctx.save(); ctx.translate(x, y); ctx.rotate(drone.tilt * 0.6); ctx.globalCompositeOperation = isDark() ? "screen" : "source-over";
    if (cone) ctx.drawImage(cone, -half, 0, half * 2, len);
    ctx.restore();
    // the laser itself: one fine ray sweeping from side to side, with a short trail, ending in a spark on the tree it touches
    for (let i = 13; i >= 0; i--) {
      const a = Math.sin((now - i * 15) / 1000 * 4.6) * HALF * 0.86 + drone.tilt * 0.6, dirx = Math.tan(a); let gy = y + 4, gx = x;
      const depth = 10 + 90 * Math.abs(Math.sin(i * 7.3 + Math.floor(now / 70)));
      for (; gy < H * 0.93; gy += 3) { gx = x - 0 + dirx * (gy - y); const c = canopy[Math.max(0, Math.min(canopy.length - 1, gx | 0))]; if (gy > c + depth) break; }
      const k = 1 - i / 14, g = ctx.createLinearGradient(x, y, gx, gy);
      g.addColorStop(0, `rgba(214,242,255,${0.5 * k * k})`); g.addColorStop(1, `rgba(214,242,255,${0.1 * k * k})`);
      ctx.strokeStyle = g; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(gx, gy); ctx.stroke();
      ctx.fillStyle = `rgba(255,250,228,${0.9 * k})`; ctx.beginPath(); ctx.arc(gx, gy, 0.9 + 0.8 * k, 0, 7); ctx.fill();
    }
  }

  function move(now, dt) {
    clock += dt;
    const [a, b] = range(); let goal = W * ((a + b) / 2 - (b - a) / 2 * Math.cos(clock * 0.2));
    if (pointerX !== null) goal = Math.max(W * a, Math.min(W * b, pointerX));
    const top = W * 0.11, want = Math.max(-top, Math.min(top, (goal - drone.x) * 0.9));
    drone.vx += (want - drone.vx) * Math.min(1, dt * 1.6); drone.x += drone.vx * dt;
    drone.y += (flyHeight(drone.x) + Math.sin(now / 900) * 2.4 + Math.sin(now / 1430) * 1.6 - drone.y) * Math.min(1, dt * 1.5);
    drone.tilt = drone.vx / W * 0.75 + Math.sin(now / 1100) * 0.006;
    // the plane crosses high above, always the same way, then comes round again
    const run = 34, u = ((clock + 9) % run) / 26, from = wide() ? W * (edge() - 0.02) : -60, to = W + planeW();
    plane.x = from + (to - from) * u; plane.y = (wide() ? Math.max(40, H * 0.085) : H - Math.max(W / PV.w * PV.h, 330 + W * 0.2) + 40) - u * 10 + Math.sin(now / 1700) * 1.5;
    plane.a = u > 1 ? 0 : Math.min(1, u * 5);
  }
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (canopy) { move(now, dt); reveal(dt); }
    draw(now); go();
  }
  let raf = 0, onScreen = true;
  function go() { if (!raf && onScreen && !document.hidden && !calm()) raf = requestAnimationFrame((n) => { raf = 0; frame(n); }); }

  // Standing still (reduced motion, or paused before it began): show a finished scan beside the photograph.
  function still() {
    if (!canopy) return;
    const [a, b] = range(); drone.x = W * (a * 0.45 + b * 0.55); drone.y = flyHeight(drone.x); drone.tilt = 0;
    for (let i = 0; i < seen.length; i++) seen[i] = 1 - smooth((i * COL - drone.x) / (W * 0.09));
    plane.x = W * 0.86; plane.y = wide() ? Math.max(40, H * 0.085) : H - 290 - W * 0.2; plane.a = 1; draw(1200);
  }

  const hero = canvas.closest(".hero") || canvas;
  hero.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    const x = e.clientX - canvas.getBoundingClientRect().left; pointerX = x > W * (edge() + 0.04) ? x : null;
  });
  hero.addEventListener("pointerleave", () => { pointerX = null; });
  let timer = 0;
  addEventListener("resize", () => { clearTimeout(timer); timer = setTimeout(() => { const k = drone.x / (W || 1); layout(); drone.x = k * W; if (canopy) drone.y = flyHeight(drone.x); if (calm()) still(); }, 150); });
  addEventListener("themechange", () => { pickView(); plant(); if (calm()) (reduce ? still() : draw(performance.now())); });
  let begun = false;
  photo.onload = view.onload = () => { plant(); if (!canopy) return; if (calm() && (reduce || !begun)) still(); else if (calm()) draw(performance.now()); begun = true; };
  layout();
  if (Craft) Craft.onload(() => { if (calm()) draw(1200); });
  if (!reduce) {
    const wake = () => { last = performance.now(); go(); };
    wake(); addEventListener("motionchange", wake); document.addEventListener("visibilitychange", wake);
    new IntersectionObserver((s) => { onScreen = s[s.length - 1].isIntersecting; if (onScreen) wake(); }).observe(canvas);
  }
})();
