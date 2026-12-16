// Home page hero: a live airborne laser scan.
// A small plane flies over a forest and fires laser pulses in a sweeping fan.
// Every pulse that comes back becomes a point, coloured by its height above the ground,
// so the forest appears as a point cloud, the way an airborne LiDAR sensor "sees" it.
// The plane follows the visitor's pointer; left alone, it flies survey lines on its own.
// A drone flies lower and slower beside it, with its own narrow laser fan.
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

  let W = 0, H = 0, dpr = 1, trees = [], surface = null, under = null, points = [];
  let total = 0, tallest = 0, mPx = 10;
  const plane = { x: 0, tx: 0, y: 0, dir: 1, face: 1, pitch: 0 };
  const drone = { x: 0, y: 0, home: 0, tilt: 0 };
  const Craft = window.Craft;
  let pointerActive = false, lastMove = 0, t0 = performance.now(), last = t0;
  const MAX_POINTS = 11000;

  // Small deterministic random generator so the forest is the same on every visit.
  let seed = 7;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

  const groundY = (x) => H * 0.94 + Math.sin(x / W * 3.1 + 0.6) * H * 0.018 + Math.sin(x / W * 9 + 2) * H * 0.006;

  // Crown height (m) of one tree at horizontal offset dx (px). 0 = no crown there.
  function crownAt(t, dx) {
    const a = Math.abs(dx);
    if (a > t.r) return 0;
    if (t.conifer) return t.h - (a / t.r) * t.len;           // cone
    const k = 1 - (a / t.r) ** 2;                            // ellipse (broadleaf)
    return t.h - t.len / 2 + (t.len / 2) * Math.sqrt(k);
  }

  function layout() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const box = canvas.getBoundingClientRect();
    W = Math.max(320, box.width); H = Math.max(320, box.height);
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    mPx = Math.min(H * 0.6 / 32, 18);                         // pixels per metre: tallest trees reach ~60% of the hero
    seed = 7;
    trees = [];
    // A mixed Acadian forest: spruce-fir cones and broadleaf crowns, with a few gaps.
    let x = -20;
    while (x < W + 30) {
      const gap = rand() < 0.08;
      if (gap) { x += 30 + rand() * 50; continue; }
      const conifer = rand() < 0.58;
      const h = 9 + rand() * 19 + (rand() < 0.1 ? 4 : 0);    // 9 to 32 m
      const r = (conifer ? 0.16 + rand() * 0.08 : 0.26 + rand() * 0.14) * h * mPx;
      trees.push({ x, h, r, conifer, len: conifer ? h * (0.55 + rand() * 0.2) : h * (0.35 + rand() * 0.15) });
      x += r * (0.75 + rand() * 0.6);
    }
    // understory: small trees and shrubs below the main canopy
    const lower = [];
    for (let i = 0; i < W / 14; i++) {
      const h = 1.5 + rand() * 6;
      lower.push({ x: rand() * W, h, r: (0.3 + rand() * 0.3) * h * mPx, conifer: rand() < 0.5, len: h * 0.7 });
    }
    surface = new Float32Array(Math.ceil(W) + 1);
    under = new Float32Array(Math.ceil(W) + 1);
    for (let px = 0; px <= W; px++) {
      let top = 0, low = 0;
      for (const t of trees) { const c = crownAt(t, px - t.x); if (c > top) top = c; }
      for (const t of lower) { const c = crownAt(t, px - t.x); if (c > low) low = c; }
      surface[px] = top; under[px] = low;
    }
    plane.y = Math.max(62, H * 0.105);
    drone.y = drone.home = Math.max(W > 760 ? 180 : 128, H * (W > 760 ? 0.3 : 0.19));
    drone.x = W * 0.84;
    if (!plane.x) { plane.x = plane.tx = W * 0.62; }
    points = [];
  }

  // Fire one laser pulse at scan angle `ang` (radians from straight down) and record its returns.
  function pulse(ang, from = plane) {
    const gx = from.x + Math.tan(ang) * (groundY(from.x) - from.y);
    const px = Math.round(gx);
    if (px < 0 || px > W) return null;
    const top = surface[px];
    const jitter = () => (rand() - 0.5) * 1.6;
    const out = [];
    if (top > 0.5) {
      out.push({ x: gx + jitter(), h: top - rand() * 0.6 });             // first return: the canopy surface
      if (rand() < 0.45) out.push({ x: gx + jitter(), h: rand() * top * 0.85 });   // branches inside the crown
      if (under[px] > 0.3 && rand() < 0.25) out.push({ x: gx + jitter(), h: under[px] * rand() });
      if (rand() < 0.28) out.push({ x: gx + jitter(), h: 0 });          // last return: the ground, through a gap
      if (top > tallest) tallest = top;
    } else {
      if (under[px] > 0.3 && rand() < 0.5) out.push({ x: gx + jitter(), h: under[px] });
      out.push({ x: gx + jitter(), h: 0 });
    }
    return { gx, top, out, from };
  }

  function colorFor(h) {
    if (h < 0.4) return C.ground;
    const s = Math.min(1, h / 30);
    const lerp = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
    return s < 0.5 ? lerp(C.low, C.mid, s / 0.5) : lerp(C.mid, C.top, (s - 0.5) / 0.5);
  }

  function addReturns(r, now) {
    for (const p of r.out) {
      const c = colorFor(p.h);
      points.push({ x: p.x, y: groundY(p.x) - p.h * mPx, c: `rgb(${c[0]},${c[1]},${c[2]})`, born: now });
      total++;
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
    if (points.length > MAX_POINTS) points.splice(0, points.length - MAX_POINTS);
    draw(now, fan);
    if (ptsEl) ptsEl.textContent = total.toLocaleString();
    if (tallEl) tallEl.textContent = tallest.toFixed(1);
    requestAnimationFrame(frame);
  }

  function draw(now, fan) {
    ctx.clearRect(0, 0, W, H);
    drawBeam(now);
    // laser beams for this frame
    ctx.lineWidth = 1;
    for (const r of fan || []) {
      const y = groundY(r.gx) - r.top * mPx;
      ctx.strokeStyle = r.from === drone ? "rgba(150,225,245,.22)" : `rgba(${C.beam.join(",")},0.28)`;
      ctx.beginPath(); ctx.moveTo(r.from.x, r.from.y); ctx.lineTo(r.gx, y); ctx.stroke();
    }
    // the point cloud; the newest points glow a little
    for (const p of points) {
      const age = now - p.born;
      ctx.fillStyle = p.c;
      ctx.globalAlpha = age < 400 ? 1 : 0.82;
      const s = age < 400 ? 2.6 : 1.9;
      ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
    // fade the cloud behind the introduction text (bottom left) so the words stay easy to read
    if (W > 760) {
      const g = ctx.createLinearGradient(0, 0, W * 0.7, 0);
      g.addColorStop(0, "rgba(0,0,0,0.9)");
      g.addColorStop(0.78, "rgba(0,0,0,0.78)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = g;
      ctx.fillRect(0, H * 0.28, W * 0.7, H);
      ctx.globalCompositeOperation = "source-over";
    }
    if (Craft) { Craft.plane(ctx, plane.x, plane.y, planeW(), plane.face, plane.pitch); Craft.drone(ctx, drone.x, drone.y, droneW(), drone.tilt, now); }
  }

  // Reduced motion: scan the whole forest once and show the finished point cloud.
  function still() {
    const now = performance.now();
    for (let x = 0; x <= W; x += 1.3) {
      plane.x = x;
      const r = pulse(0);
      if (r) addReturns(r, now - 1000);
    }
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
    readColors();
    for (const p of points) { const h = (groundY(p.x) - p.y) / mPx; const c = colorFor(h); p.c = `rgb(${c[0]},${c[1]},${c[2]})`; }
    if (reduce) draw(performance.now(), []);
  });

  layout();
  if (reduce && Craft) Craft.onload(() => draw(performance.now(), []));
  if (reduce) still();
  else requestAnimationFrame((n) => { last = n; frame(n); });
})();
