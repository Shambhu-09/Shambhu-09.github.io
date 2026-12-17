// Home page hero: a live laser scan of a real forest.
// The photograph is Shambhu's own: the spruce forest below Katahdin, Maine. The drone glides just above the
// treetops. Where its laser has passed, the trees turn into a point cloud, coloured by height the way LiDAR
// pictures are, and then they slowly become the photograph again. The survey plane passes high above and
// scans a narrower, fainter strip. Both send out short pulses that fall, touch a branch, glint and go out.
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
  const COL = 4, HALF = 0.25, FLY = 0.15;                    // width of one scanned column; half angle of the drone's scan and of the plane's
  let W = 0, H = 0, dpr = 1, woods = null, points = null, scratch = null, sx = null, mask = null, mx = null, strip = null;
  let canopy = null, seen = null, cone = null, light = null, lx = null, air = null, spark = null, pulses = [], glints = [], owed = [0, 0], t0 = performance.now(), last = t0, clock = 0;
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
    [scratch, sx] = canvasOf(dpr); [light, lx] = canvasOf(0.5); hang(); pulses = []; glints = [];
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

  // The scan light is light in misty air: many faint threads of uneven strength, no hard edge, and it dies out among the branches.
  function makeCone() {
    const n = 360, hgt = 420, c = document.createElement("canvas"); c.width = n; c.height = hgt; const x = c.getContext("2d"), im = x.createImageData(n, hgt);
    seed = 21; const knots = Array.from({ length: 64 }, rand), thread = (a) => { const v = (a + 1) / 2 * 62, i = Math.floor(v), f = smooth(v - i); return knots[i] + (knots[i + 1] - knots[i]) * f; };
    for (let j = 0; j < hgt; j++) for (let i = 0; i < n; i++) {
      const v = (j + 0.5) / hgt, a = ((i + 0.5) / n * 2 - 1) / v, u = Math.abs(a), k = (j * n + i) * 4; if (u >= 1) continue;
      const side = Math.pow(1 - smooth(u), 1.3), far = 0.1 + 0.42 * Math.pow(1 - v, 1.7), fine = thread(a) * 0.6 + thread(Math.max(-1, Math.min(1, a * 0.37 + 0.2))) * 0.4;
      im.data[k] = 206; im.data[k + 1] = 232; im.data[k + 2] = 246; im.data[k + 3] = 255 * side * far * (0.22 + 1.1 * fine * fine) * smooth(j / 16);
    }
    x.putImageData(im, 0, 0); cone = c;
    spark = document.createElement("canvas"); spark.width = spark.height = 32; const g = spark.getContext("2d"), r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    r.addColorStop(0, "rgba(255,252,236,1)"); r.addColorStop(0.16, "rgba(255,246,214,.75)"); r.addColorStop(0.45, "rgba(226,240,236,.16)"); r.addColorStop(1, "rgba(220,240,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 32, 32);
  }
  // where light can hang: the open air, and a little way down between the trees
  function hang() {
    let x; [air, x] = canvasOf(0.5);
    for (let i = 0; i < W; i += 2) {
      let t = 0, m = 0; for (let k = -6; k <= 6; k += 2) { t += canopy[Math.max(0, Math.min(canopy.length - 1, i + k))]; m++; } t /= m;
      const g = x.createLinearGradient(0, t - 6, 0, t + 130); g.addColorStop(0, "#000"); g.addColorStop(0.3, "rgba(0,0,0,.62)"); g.addColorStop(1, "rgba(0,0,0,0)");
      x.fillStyle = g; x.fillRect(i, 0, 2, t + 130);
    }
  }

  const range = () => (wide() ? [edge() + 0.13, W > 1100 ? 0.91 : 0.86] : [0.2, 0.8]);
  const droneW = () => (W > 1100 ? Math.min(176, W * 0.1) : wide() ? 128 : 92), planeW = () => (W > 1100 ? Math.min(128, W * 0.075) : wide() ? 100 : 74);
  // the drone keeps a safe height above the tallest treetop under it
  function flyHeight(x) {
    let top = H; const r = droneW() * 0.75;
    for (let i = Math.max(0, x - r | 0); i < Math.min(W, x + r); i += 3) top = Math.min(top, canopy[i]);
    return Math.max(wide() ? H * 0.2 : 0, top - droneW() * 0.52);
  }

  function reveal(dt) {
    const out = Math.exp(-dt / 7.5); for (let i = 0; i < seen.length; i++) seen[i] *= out;
    open(dt, drone.x, Math.tan(HALF) * (H - drone.y) * 1.05, 1, 1.9);
    if (plane.a > 0.5) open(dt, plane.x, Math.tan(FLY) * (H - plane.y) * 1.1, 0.62, 0.8);      // from higher up: fewer points on each tree
  }
  function open(dt, x, span, full, speed) {
    const a = Math.max(0, Math.ceil((x - span) / COL)), b = Math.min(seen.length - 1, (x + span) / COL);
    for (let i = a; i <= b; i++) { const most = full * smooth((1 - Math.abs(i * COL - x) / span) * 1.35); if (seen[i] < most) seen[i] = Math.min(most, seen[i] + dt * speed); }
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
    glow(now);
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

  // the soft light under each aircraft
  function glow(now) {
    if (cone && light) {
      lx.globalCompositeOperation = "source-over"; lx.clearRect(0, 0, W, H); lx.globalCompositeOperation = "lighter";
      const hazy = (x, y, half, tilt, strength, beat) => {
        const len = H - y, w = Math.tan(half * 1.15) * len, m = 0.5 + 0.5 * Math.sin(now / beat);
        lx.save(); lx.translate(x, y); lx.rotate(tilt); lx.globalAlpha = strength * (0.35 + 0.65 * m); lx.drawImage(cone, -w, 0, w * 2, len);
        lx.scale(-1, 1); lx.globalAlpha = strength * (1 - 0.65 * m); lx.drawImage(cone, -w, 0, w * 2, len); lx.restore();
      };
      if (plane.a > 0) hazy(plane.x, plane.y, FLY, 0, 0.6 * plane.a, 520);
      hazy(drone.x, drone.y, HALF, drone.tilt * 0.6, 1, 430);
      lx.globalAlpha = 1; lx.globalCompositeOperation = "destination-in"; lx.drawImage(air, 0, 0, W, H);
      ctx.globalCompositeOperation = isDark() ? "screen" : "source-over"; ctx.drawImage(light, 0, 0, W, H);
    }
    ctx.globalCompositeOperation = "lighter"; ctx.lineCap = "round";
    for (const p of pulses) {                                  // a pulse on its way: a short streak, brighter at its head
      const tail = Math.min(p.far, p.len), k = p.back ? 0.2 : 0.5 * p.k, hx = p.x + p.dx * p.far, hy = p.y + p.dy * p.far, g = ctx.createLinearGradient(hx - p.dx * tail, hy - p.dy * tail, hx, hy);
      g.addColorStop(p.back ? 1 : 0, "rgba(214,238,250,0)"); g.addColorStop(p.back ? 0 : 1, `rgba(236,248,255,${k})`);
      ctx.strokeStyle = g; ctx.lineWidth = p.w; ctx.beginPath(); ctx.moveTo(hx - p.dx * tail, hy - p.dy * tail); ctx.lineTo(hx, hy); ctx.stroke();
    }
    if (spark) {
      for (const q of glints) { const f = q.age / q.life, z = q.z * (1 + f * 0.5); ctx.globalAlpha = Math.min(1, q.age / 0.04) * (1 - f) * (1 - f) * q.k; ctx.drawImage(spark, q.x - z, q.y - z, z * 2, z * 2); }
      const eye = (x, y, z, a) => { ctx.globalAlpha = a * (0.75 + 0.25 * Math.sin(now / 90)); ctx.drawImage(spark, x - z, y - z, z * 2, z * 2); };
      if (plane.a > 0) eye(plane.x, plane.y, 6, 0.7 * plane.a);
      eye(drone.x, drone.y, 9, 0.8);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
  }

  // Pulses leave the sensor, fall, meet a branch (most near the top of the tree, some further down), and a part of the light goes back up.
  function shoot(now, dt) {
    const from = (n, rate, x, y, half, tilt, sweep, k) => {
      owed[n] += dt * rate;
      for (; owed[n] >= 1; owed[n]--) {
        const a = Math.sin(now / 1000 * sweep + rand() * 1.7) * half * 0.94 + tilt + (rand() - 0.5) * 0.015, dx = Math.sin(a), dy = Math.cos(a), deep = Math.min(170, -Math.log(1 - rand() * 0.98) * 38);
        let far = 0; for (; y + dy * far < H * 0.92; far += 3) { const i = x + dx * far | 0; if (i < 0 || i >= W || y + dy * far > canopy[i] + deep) break; }
        if (clear(x + dx * far) > 0.35) pulses.push({ x, y, dx, dy, far: 0, end: far, len: 16 + rand() * 26, w: 0.7 + rand() * 0.5, k, v: 620 + rand() * 240 });
      }
    };
    if (plane.a > 0.6) from(0, 46, plane.x, plane.y, FLY, 0, 5.3, 0.75);
    from(1, 96, drone.x, drone.y, HALF, drone.tilt * 0.6, 4.1, 1);
    const more = [];
    pulses = pulses.filter((p) => {
      p.far += p.v * dt * (p.back ? -1 : 1);
      if (p.back) return p.far > p.end;
      if (p.far < p.end) return true;
      glints.push({ x: p.x + p.dx * p.end, y: p.y + p.dy * p.end, age: 0, life: 0.45 + rand() * 0.9, z: 3 + rand() * rand() * 7, k: (0.55 + rand() * 0.45) * p.k });
      if (rand() < 0.3) more.push({ ...p, back: true, far: p.end, end: p.end * (0.35 + rand() * 0.3), len: 12 });
      return false;
    });
    pulses.push(...more); glints = glints.filter((q) => (q.age += dt) < q.life);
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
    if (canopy) { move(now, dt); reveal(dt); shoot(now, dt); }
    draw(now); go();
  }
  let raf = 0, onScreen = true;
  function go() { if (!raf && onScreen && !document.hidden && !calm()) raf = requestAnimationFrame((n) => { raf = 0; frame(n); }); }

  // Standing still (reduced motion, or paused before it began): show a finished scan beside the photograph.
  function still() {
    if (!canopy) return;
    const [a, b] = range(); drone.x = W * (a * 0.45 + b * 0.55); drone.y = flyHeight(drone.x); drone.tilt = 0;
    for (let i = 0; i < seen.length; i++) seen[i] = 1 - smooth((i * COL - drone.x) / (W * 0.09));
    plane.x = W * 0.86; plane.y = wide() ? Math.max(40, H * 0.085) : H - 290 - W * 0.2; plane.a = 1;
    open(1, plane.x, Math.tan(FLY) * (H - plane.y) * 1.1, 0.62, 1);
    pulses = []; glints = []; for (let k = 0; k < 90; k++) shoot(k * 16, 0.016);
    draw(1200);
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
