// Home page hero: a live airborne laser scan of a real forest.
// The trees are cut out of Shambhu's own photograph of the spruce forest below Katahdin, Maine.
// A survey plane and a drone fly over them and fire laser pulses. Every pulse that comes back
// becomes a point on the tree it hit, coloured by its height above the ground, so the forest
// slowly turns into a point cloud, the way an airborne LiDAR sensor "sees" it. The points fade
// after a while and the next pass measures the trees again.
// The plane follows the visitor's pointer; left alone, it flies survey lines on its own.
(() => {
  const canvas = document.getElementById("scan");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ptsEl = document.getElementById("pts");
  const tallEl = document.getElementById("tall");

  // Colours come from the page's CSS variables, so the scan follows light/dark mode.
  const C = {};
  function hex(name) {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim().replace("#", "");
    const n = parseInt(v.length === 3 ? v.split("").map((c) => c + c).join("") : v, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function readColors() {
    const dark = document.documentElement.dataset.theme === "dark";
    C.ground = dark ? [150, 135, 105] : [150, 128, 92];
    C.low = hex("--forest"); C.mid = hex("--sky"); C.top = hex("--sap"); C.ink = hex("--ink");
    C.beam = hex("--sap");
  }
  readColors();

  let W = 0, H = 0, dpr = 1, surface = null, shade = null, fresh = [];
  let woods = null, cloud = null, cc = null;             // the forest picture, and the points measured so far
  let total = 0, tallest = 0, mPx = 10;
  const plane = { x: 0, tx: 0, y: 0, dir: 1, face: 1, pitch: 0 };
  const drone = { x: 0, y: 0, home: 0, tilt: 0 };
  const Craft = window.Craft;
  let pointerActive = false, lastMove = 0, faded = 0, t0 = performance.now(), last = t0;
  const photo = new Image(); photo.decoding = "async"; photo.src = (window.SITE_BASE || "") + "/images/scene/forest.webp";
  const PH = { w: 1900, h: 634, shore: 583, tallest: 595 };   // in the photo's own pixels: the waterline, and the tallest tree above it

  // Small deterministic random generator so the forest is the same on every visit.
  let seed = 7;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

  const groundY = () => H * 0.955;

  function layout() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const box = canvas.getBoundingClientRect();
    W = Math.max(320, box.width); H = Math.max(320, box.height);
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    plane.y = Math.max(62, H * 0.105);
    drone.y = drone.home = Math.max(W > 760 ? 180 : 128, H * (W > 760 ? 0.29 : 0.19));
    drone.x = W * 0.84;
    if (!plane.x) { plane.x = plane.tx = W * 0.62; }
    plant();
  }

  // Draw the forest once, standing on the ground line, and read from it where every tree is.
  function plant() {
    surface = null; fresh = [];
    if (!photo.complete || !photo.naturalWidth) return;
    const dark = document.documentElement.dataset.theme === "dark";
    const s = H * (W > 760 ? 0.56 : 0.4) / PH.tallest, w = PH.w * s, h = PH.h * s, top = groundY() - PH.shore * s;
    const make = (k) => { const c = document.createElement("canvas"); c.width = Math.ceil(W * k); c.height = Math.ceil(H * k); const x = c.getContext("2d", { willReadFrequently: k === 1 }); x.setTransform(k, 0, 0, k, 0, 0); return [c, x]; };
    const trees = (x) => { for (let i = 0, right = W; right > 0; i++, right -= w - 1) { x.save(); x.translate(i % 2 ? right : right - w, top); if (i % 2) x.scale(-1, 1); x.drawImage(photo, 0, 0, w, h); x.restore(); } };
    const [pic, p] = make(dpr); trees(p);
    p.globalCompositeOperation = "source-atop";                     // evening light in dark mode, morning haze in light mode
    const g = p.createLinearGradient(0, H * 0.35, 0, H);
    if (dark) { g.addColorStop(0, "rgba(16,34,58,.34)"); g.addColorStop(1, "rgba(8,18,32,.66)"); } else { g.addColorStop(0, "rgba(226,238,250,.30)"); g.addColorStop(1, "rgba(226,238,250,.12)"); }
    p.fillStyle = g; p.fillRect(0, 0, W, H);
    p.globalCompositeOperation = "destination-out"; fade(p); woods = pic;
    const [, m] = make(1); trees(m);
    const cw = Math.ceil(W), ch = Math.ceil(H), d = m.getImageData(0, 0, cw, ch).data, gy = groundY();
    surface = new Float32Array(cw + 1); shade = new Uint8ClampedArray(cw * ch); mPx = PH.tallest * s / 27;
    for (let x = 0; x < cw; x++) {
      let found = 0;
      for (let y = 0; y < ch; y++) { const k = (y * cw + x) * 4; if (d[k + 3] > 120) { shade[y * cw + x] = 1 + Math.min(254, (d[k] * 0.3 + d[k + 1] * 0.59 + d[k + 2] * 0.11) * 1.5); if (!found) { found = 1; surface[x] = Math.max(0, gy - y); } } }
    }
    [cloud, cc] = make(dpr);
  }

  const edge = () => Math.max(0.4, Math.min(0.58, 790 / W));
  const clear = (x) => (W > 760 ? Math.max(0.015, Math.min(1, (x / W - edge()) / 0.2)) : 0.6);

  // Clear the space behind the introduction (bottom left) so the words stay easy to read.
  function fade(x) {
    let g;
    if (W > 760) {
      const a = edge(); g = x.createLinearGradient(0, 0, W * (a + 0.24), 0);
      g.addColorStop(0, "rgba(0,0,0,.94)"); g.addColorStop(a / (a + 0.24), "rgba(0,0,0,.84)"); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(0, 0, W * (a + 0.24), H);
    } else { x.fillStyle = "rgba(0,0,0,.45)"; x.fillRect(0, 0, W, H); }
  }

  // Fire one laser pulse at scan angle `ang` (radians from straight down) and record its returns.
  function pulse(ang, from = plane) {
    const gx = from.x + Math.tan(ang) * (groundY(from.x) - from.y);
    const px = Math.round(gx);
    if (px < 0 || px > W) return null;
    if (!surface) return null;
    const gy = groundY(), top = surface[px], cw = Math.ceil(W), out = [];
    const hit = (y) => { const l = shade[Math.round(y) * cw + px]; if (l) out.push({ x: gx + (rand() - 0.5) * 1.4, y, h: (gy - y) / mPx, l }); };
    if (top > 6) {
      hit(gy - top + rand() * 5);                                        // first return: the top of the canopy
      hit(gy - top * (1 - 0.55 * rand()));                               // branches inside the crowns
      if (rand() < 0.3) hit(gy - top * rand());
      if (rand() < 0.22) out.push({ x: gx, y: gy + (rand() - 0.5) * 4, h: 0, l: 170 });   // last return: the ground, through a gap
      if (top / mPx > tallest) tallest = top / mPx;
    }
    return { gx, top: top / mPx, out, from };
  }

  // height colours as in a real LiDAR picture: blue near the ground, then green and yellow, orange at the treetops
  const RAMP = [[40, 96, 235], [30, 170, 235], [60, 215, 150], [205, 225, 70], [255, 180, 50], [255, 112, 48]];
  function colorFor(h) {
    if (h < 0.4) return C.ground;
    const s = Math.min(1, h / 24);
    const lerp = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k)), q = s * (RAMP.length - 1), n = Math.min(RAMP.length - 2, Math.floor(q));
    return lerp(RAMP[n], RAMP[n + 1], q - n);
  }

  function addReturns(r, now) {
    for (const p of r.out) {
      total++;
      if (rand() > clear(p.x) * 0.62) continue;                                 // fewer points behind the words
      const c = colorFor(p.h), k = 0.5 + p.l / 255 * 0.8;                // bright needles give bright points, so the trees keep their shape
      cc.fillStyle = `rgb(${Math.min(255, c[0] * k) | 0},${Math.min(255, c[1] * k) | 0},${Math.min(255, c[2] * k) | 0})`;
      cc.fillRect(p.x - 0.85, p.y - 0.85, 1.7, 1.7);
      if (rand() < 0.3) fresh.push({ x: p.x, y: p.y, born: now });
    }
  }

  const droneW = () => (W > 1100 ? 196 : W > 760 ? 150 : 98), planeW = () => (W > 760 ? 158 : 92);

  // The drone's scan: a see-through fan of light with a bright line sweeping across the ground
  function drawBeam(now) {
    const x = drone.x, y = drone.y, half = 0.3, gl = x + Math.tan(-half + drone.tilt) * (groundY(x) - y), gr = x + Math.tan(half + drone.tilt) * (groundY(x) - y);
    const yl = groundY(gl), yr = groundY(gr), dark = document.documentElement.dataset.theme === "dark", m = W > 760 ? 1 : 0.5, c = dark ? "120,220,245" : "28,140,190";
    const g = ctx.createLinearGradient(0, y, 0, Math.max(yl, yr));
    g.addColorStop(0, `rgba(${c},${(dark ? 0.42 : 0.36) * m})`); g.addColorStop(0.35, `rgba(${c},${0.16 * m})`); g.addColorStop(1, `rgba(${c},.07)`);
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(gl, yl); ctx.lineTo(gr, yr); ctx.closePath(); ctx.fill();
    ctx.lineWidth = 1; ctx.strokeStyle = `rgba(${c},${0.34 * m})`; ctx.beginPath(); ctx.moveTo(gl, yl); ctx.lineTo(x, y); ctx.lineTo(gr, yr); ctx.stroke();
    const u = reduce ? 0.8 : (now / 2600) % 1, a = Math.sin(u * Math.PI), at = (p, q) => p + (q - p) * u;   // the scan line travels down the fan
    ctx.strokeStyle = `rgba(${dark ? "225,248,255" : "16,110,160"},${0.6 * a})`; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(at(x, gl), at(y, yl)); ctx.lineTo(at(x, gr), at(y, yr)); ctx.stroke();
  }

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    // Idle: fly back and forth on survey lines. Pointer: follow it.
    if (!pointerActive || now - lastMove > 5000) {
      const k = ((now - t0) / 1000) * 0.045;
      plane.tx = W * (0.5 + 0.46 * Math.sin(k * Math.PI));
    }
    const vx = (plane.tx - plane.x) * Math.min(1, dt * 1.6);
    if (Math.abs(vx) > 0.05) plane.dir = vx > 0 ? 1 : -1;
    plane.x += vx;
    plane.face += (plane.dir - plane.face) * Math.min(1, dt * 2.6);
    plane.pitch = Math.sin(now / 1900) * 0.018;
    const dk = (now - t0) / 1000 * 0.16, lo = W > 760 ? 0.68 : 0.76, hi = W > 1100 ? 0.92 : 0.85;   // the drone's own survey lines
    drone.x = W * ((lo + hi) / 2 + (hi - lo) / 2 * Math.cos(dk));
    drone.tilt = -Math.sin(dk) * 0.07 + Math.sin(now / 900) * 0.008;
    drone.y = drone.home + Math.sin(now / 760) * 3 + Math.sin(now / 1310 + 1) * 2;

    // scanning mirror: the beam sweeps side to side many times a second
    const fan = [];
    const shots = 26;
    for (let i = 0; i < shots; i++) {
      const ang = Math.sin((now / 1000) * 9 + i * 0.24) * 0.36;
      const r = pulse(ang);
      if (r) { addReturns(r, now); if (i % 6 === 0) fan.push(r); }
    }
    for (let i = 0; i < 12; i++) {
      const r = pulse(Math.sin((now / 1000) * 11 + i * 0.5) * 0.3, drone);
      if (r) { addReturns(r, now); if (i % 3 === 0) fan.push(r); }
    }
    while (fresh.length && now - fresh[0].born > 420) fresh.shift();
    if (cc && now - faded > 500) { faded = now; cc.globalCompositeOperation = "destination-out"; cc.fillStyle = "rgba(0,0,0,.06)"; cc.fillRect(0, 0, W, H); cc.globalCompositeOperation = "source-over"; }
    draw(now, fan);
    if (ptsEl) ptsEl.textContent = total.toLocaleString();
    if (tallEl) tallEl.textContent = tallest.toFixed(1);
    requestAnimationFrame(frame);
  }

  function draw(now, fan) {
    ctx.clearRect(0, 0, W, H);
    if (woods) ctx.drawImage(woods, 0, 0, W, H);
    if (cloud) { ctx.globalAlpha = 0.92; ctx.drawImage(cloud, 0, 0, W, H); ctx.globalAlpha = 1; }
    drawBeam(now);
    // laser beams for this frame
    ctx.lineWidth = 1;
    for (const r of fan || []) {
      const y = groundY(r.gx) - r.top * mPx;
      ctx.strokeStyle = r.from === drone ? "rgba(150,225,245,.22)" : `rgba(${C.beam.join(",")},0.28)`;
      ctx.beginPath(); ctx.moveTo(r.from.x, r.from.y); ctx.lineTo(r.gx, y); ctx.stroke();
    }
    ctx.fillStyle = document.documentElement.dataset.theme === "dark" ? "#fff6d8" : "#fffdf2";   // the spots the laser is touching right now
    for (const p of fresh) { ctx.globalAlpha = Math.max(0, 1 - (now - p.born) / 420) * 0.9; ctx.fillRect(p.x - 1.2, p.y - 1.2, 2.4, 2.4); }
    ctx.globalAlpha = 1;
    if (Craft) { Craft.plane(ctx, plane.x, plane.y, planeW(), plane.face, plane.pitch); Craft.drone(ctx, drone.x, drone.y, droneW(), drone.tilt, now); }
  }

  // Reduced motion: scan part of the forest once and show the finished point cloud.
  function still() {
    const now = performance.now();
    for (let n = 0; n < 9; n++) for (let x = W * 0.45; x <= W; x += 1.3) { plane.x = x; const r = pulse(0); if (r) addReturns(r, now - 1000); }
    fresh = [];
    plane.x = W * 0.66;
    const fan = [];
    for (let a = -0.3; a <= 0.3; a += 0.06) { const r = pulse(a, drone); if (r) fan.push(r); }
    draw(now, fan);
    if (ptsEl) ptsEl.textContent = total.toLocaleString();
    if (tallEl) tallEl.textContent = tallest.toFixed(1);
  }

  const hero = canvas.closest(".hero") || canvas;
  hero.addEventListener("pointermove", (e) => {
    const b = canvas.getBoundingClientRect();
    plane.tx = Math.max(0, Math.min(W, e.clientX - b.left));
    pointerActive = true; lastMove = performance.now();
  });
  hero.addEventListener("pointerleave", () => { pointerActive = false; });

  let resizeTimer = 0;
  addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { const keepX = plane.x / (W || 1); layout(); plane.x = plane.tx = keepX * W; if (reduce) still(); }, 150);
  });
  addEventListener("themechange", () => {
    readColors(); plant(); if (reduce && surface) still();
    if (reduce) draw(performance.now(), []);
  });

  photo.onload = () => { plant(); if (reduce) still(); };
  layout();
  if (reduce && Craft) Craft.onload(() => draw(performance.now(), []));
  if (reduce) still();
  else requestAnimationFrame((n) => { last = n; frame(n); });
})();
