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
  const plane = { x: 0, tx: 0, y: 0, dir: 1 };
  const drone = { x: 0, y: 0, tilt: 0 };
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
    plane.y = Math.max(54, H * 0.09);
    drone.y = Math.max(96, H * (W > 760 ? 0.27 : 0.155));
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

  function drawPlane(now) {
    const x = plane.x, y = plane.y, d = plane.dir;
    const ink = `rgb(${C.ink.join(",")})`;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(d, 1);
    ctx.fillStyle = ink;
    ctx.beginPath();                                    // fuselage
    ctx.ellipse(0, 0, 26, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();                                    // wing
    ctx.moveTo(-4, -1); ctx.lineTo(-14, -15); ctx.lineTo(-8, -15); ctx.lineTo(8, -1); ctx.closePath(); ctx.fill();
    ctx.beginPath();                                    // tail
    ctx.moveTo(-20, -2); ctx.lineTo(-27, -13); ctx.lineTo(-23, -13); ctx.lineTo(-15, -2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = `rgb(${C.beam.join(",")})`;         // sensor pod
    ctx.beginPath(); ctx.arc(2, 5.5, 3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawDrone(now) {
    const ink = `rgb(${C.ink.join(",")})`, s = W > 760 ? 1 : 0.72;
    ctx.save();
    ctx.translate(drone.x, drone.y + (reduce ? 0 : Math.sin(now / 420) * 2.5));
    ctx.rotate(drone.tilt);
    ctx.scale(s, s);
    ctx.strokeStyle = ink; ctx.fillStyle = ink; ctx.lineCap = "round";
    ctx.lineWidth = 3.4;                                // arms
    ctx.beginPath(); ctx.moveTo(-36, -5); ctx.lineTo(-10, 0); ctx.lineTo(10, 0); ctx.lineTo(36, -5); ctx.stroke();
    ctx.lineWidth = 2;                                  // landing legs
    ctx.beginPath(); ctx.moveTo(-9, 5); ctx.lineTo(-15, 17); ctx.moveTo(-20, 17); ctx.lineTo(-9, 17);
    ctx.moveTo(9, 5); ctx.lineTo(15, 17); ctx.moveTo(9, 17); ctx.lineTo(20, 17); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, 0, 15, 8, 0, 0, Math.PI * 2); ctx.fill();   // body
    for (const mx of [-36, 36]) {                       // motors and spinning rotors
      ctx.fillRect(mx - 2.5, -13, 5, 9);
      ctx.globalAlpha = 0.22; ctx.beginPath(); ctx.ellipse(mx, -14, 23, 3.6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
      const w = reduce ? 20 : 22 * Math.abs(Math.cos(now / 38 + mx));
      ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(mx - w, -14); ctx.lineTo(mx + w, -14); ctx.stroke();
    }
    ctx.fillStyle = `rgb(${C.beam.join(",")})`;         // LiDAR sensor
    ctx.beginPath(); ctx.arc(0, 10, 4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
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
    const dk = (now - t0) / 1000 * 0.16, lo = W > 760 ? 0.6 : 0.78, hi = W > 760 ? 0.95 : 0.88;   // the drone's own survey lines
    drone.x = W * ((lo + hi) / 2 + (hi - lo) / 2 * Math.cos(dk));
    drone.tilt = -Math.sin(dk) * 0.1;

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
    // laser beams for this frame
    ctx.lineWidth = 1;
    for (const r of fan || []) {
      const y = groundY(r.gx) - r.top * mPx;
      ctx.strokeStyle = `rgba(${C.beam.join(",")},0.28)`;
      ctx.beginPath(); ctx.moveTo(r.from.x, r.from.y + (r.from === drone ? 10 : 6)); ctx.lineTo(r.gx, y); ctx.stroke();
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
    drawPlane(now);
    drawDrone(now);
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
  if (reduce) still();
  else requestAnimationFrame((n) => { last = n; frame(n); });
})();
