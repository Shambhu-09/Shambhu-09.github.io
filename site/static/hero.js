// Home page hero: a live laser scan of a real forest.
// The photograph is Shambhu's own: the spruce forest below Katahdin, Maine. The drone glides just above the
// treetops. Where its laser has passed, the trees turn into a point cloud, coloured by height the way LiDAR
// pictures are, and then they slowly become the photograph again. The survey plane passes high above and
// scans a narrower, fainter strip. Each beam is one smooth fan of light with a bright ray sweeping across it,
// and a fine glowing line where it meets the treetops.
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
  const COL = 4, HALF = 0.32, FLY = 0.16;                    // width of one scanned column; half angle of the drone's scan and of the plane's
  let W = 0, H = 0, dpr = 1, woods = null, points = null, scratch = null, sx = null, mask = null, mx = null, strip = null;
  let canopy = null, seen = null, light = null, lx = null, air = null, spark = null, touch = [null, null], t0 = performance.now(), last = t0, clock = 0;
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
    [scratch, sx] = canvasOf(dpr); [light, lx] = canvasOf(dpr); hang(); touch = [new Float32Array(Math.ceil(W)), new Float32Array(Math.ceil(W))];
    mask = document.createElement("canvas"); mask.width = n; mask.height = 1; mx = mask.getContext("2d"); strip = mx.createImageData(n, 1);
    if (!spark) makeSpark();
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

  // a small soft point of light
  function makeSpark() {
    spark = document.createElement("canvas"); spark.width = spark.height = 64; const g = spark.getContext("2d"), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    for (let k = 0; k <= 10; k++) { const t = k / 10; r.addColorStop(t, `rgba(${Math.round(240 - 100 * t)},255,${Math.round(246 - 30 * t)},${Math.pow(1 - t, 2.6)})`); }
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  }
  // the light lives in the open air and goes out in the first branches
  function hang() {
    let x; [air, x] = canvasOf(1);
    for (let i = 0; i < W; i++) {
      let t = 0, m = 0; for (let k = -4; k <= 4; k += 2) { t += canopy[Math.max(0, Math.min(canopy.length - 1, i + k))]; m++; } t /= m;
      const g = x.createLinearGradient(0, t - 2, 0, t + 78); g.addColorStop(0, "#000"); g.addColorStop(0.28, "rgba(0,0,0,.5)"); g.addColorStop(0.6, "rgba(0,0,0,.14)"); g.addColorStop(1, "rgba(0,0,0,0)");
      x.fillStyle = g; x.fillRect(i, 0, 1.02, t + 78);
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

  // Two scanners: the plane (0) and the drone (1). "at" is where the bright ray points now, "go" how fast it is turning.
  function scanner(n, now) {
    const half = n ? HALF : FLY, t = now / 1000 * (n ? 3.1 : 3.9) + n;
    return { half, tilt: n ? drone.tilt * 0.6 : 0, x: n ? drone.x : plane.x, y: n ? drone.y : plane.y, power: n ? 1 : plane.a * smooth((clear(plane.x) - 0.25) / 0.6) * 0.8, at: Math.sin(t) * half * 0.93, go: Math.cos(t) };
  }
  const reach = (x, y, a) => { const dx = Math.tan(a); for (let gy = y; gy < H; gy += 2) { const i = x + dx * (gy - y) | 0; if (i < 0 || i >= W || gy > canopy[i]) return gy; } return H; };
  function glow(now) {
    for (let n = 0; n < 2; n++) { const q = scanner(n, now); if (q.power > 0.02) { fan(q); contact(n, q); } }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
  }
  // One beam: a smooth fan, a bright ray with a soft wake behind it, and very fine even rays inside.
  function fan(q) {
    const { x, y, half, tilt } = q, dark = isDark(), wide2 = half * 1.12, low = reach(x, y, tilt), far = Math.max(60, low - y);
    const side = Math.tan(wide2 + Math.abs(tilt)) * (far + 170) + 8, x0 = Math.max(0, x - side), x1 = Math.min(W, x + side), y1 = Math.min(H, y + far + 170), dpx = light.width / W;
    if (x1 <= x0) return;
    const turn = Math.PI / 2 - wide2 - tilt, full = Math.PI * 2, tone = (a, c) => `rgba(${c},${a})`, MIST = dark ? "128,246,206" : "206,255,236", CORE = "232,255,247";
    lx.save(); lx.globalCompositeOperation = "source-over"; lx.clearRect(x0, y - 4, x1 - x0, y1 - y + 8);
    lx.beginPath(); lx.rect(x0, y, x1 - x0, y1 - y); lx.clip(); lx.globalCompositeOperation = "lighter";
    const sheet = (stops) => { const g = lx.createConicGradient(turn, x, y); for (const [a, v, c] of stops) g.addColorStop(Math.max(0, Math.min(1, a / full)), tone(v, c)); g.addColorStop(Math.min(1, 2 * wide2 / full + 0.001), tone(0, MIST)); lx.fillStyle = g; lx.fillRect(x0, y, x1 - x0, y1 - y); };
    const body = []; for (let k = 0; k <= 16; k++) { const u = Math.abs(k / 8 - 1); body.push([k / 16 * 2 * wide2, (dark ? 0.2 : 0.26) * Math.pow(1 - smooth(u), 0.8), MIST]); }
    sheet(body);
    // the ray itself (angles run from right to left here, so the wake is mirrored)
    const c = wide2 - q.at, wake = half * (0.1 + 0.85 * Math.abs(q.go)), s2 = q.go > 0 ? 1 : -1, ray = [], fine = 0.006;
    for (let k = 0; k <= 8; k++) ray.push([c + s2 * (fine + wake * k / 8), 0.4 * Math.pow(1 - k / 8, 2.2), MIST]);
    ray.push([c, 0.85, CORE], [c - s2 * fine, 0.3, CORE], [c - s2 * fine * 3, 0, MIST]);
    ray.sort((a, b) => a[0] - b[0]); sheet(ray.filter((r) => r[0] >= 0 && r[0] <= 2 * wide2));
    lx.lineWidth = 0.7;
    for (let k = -9; k <= 9; k++) {
      const a = k / 9 * half * 0.96, near = Math.exp(-Math.pow((a - q.at) / (half * 0.3), 2)); lx.strokeStyle = tone(0.07 + 0.2 * near, CORE);
      lx.beginPath(); lx.moveTo(x, y); lx.lineTo(x + Math.tan(a + tilt) * (far + 170), y + far + 170); lx.stroke();
    }
    lx.globalCompositeOperation = "destination-in";
    const f = lx.createRadialGradient(x, y, 0, x, y, far + 170); f.addColorStop(0, "#000"); f.addColorStop(0.12, "rgba(0,0,0,.86)"); f.addColorStop(0.5, "rgba(0,0,0,.6)"); f.addColorStop(1, "rgba(0,0,0,.42)");
    lx.fillStyle = f; lx.fillRect(x0, y, x1 - x0, y1 - y); lx.drawImage(air, 0, 0, W, H); lx.restore();
    ctx.globalCompositeOperation = dark ? "screen" : "source-over"; ctx.globalAlpha = q.power;
    const sx0 = Math.floor(x0 * dpx), sy0 = Math.floor(y * dpx), sw = Math.ceil((x1 - x0) * dpx), sh = Math.ceil((y1 - y) * dpx);
    ctx.drawImage(light, sx0, sy0, sw, sh, sx0 / dpx, sy0 / dpx, sw / dpx, sh / dpx);
    ctx.globalCompositeOperation = "lighter"; const e = q.half > 0.2 ? 13 : 8; ctx.globalAlpha = 0.85 * q.power; ctx.drawImage(spark, x - e, y - e, e * 2, e * 2);
  }
  // where the ray meets the trees: a fine bright line along the treetops that dies away behind it
  function contact(n, q) {
    const t = touch[n]; ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < t.length; i++) {
      const v = t[i]; if (v < 0.03) continue; const j = (i * 7919) % 17, y = canopy[i] + (j < 9 ? j * 0.35 : (j - 8) * (j - 8) * 0.8);
      ctx.globalAlpha = v * q.power * (0.9 - j * 0.035); const z = (j % 4 === 0 ? 3.4 : 2.1) * (0.7 + 0.5 * v); ctx.drawImage(spark, i - z, y - z, z * 2, z * 2);
    }
    const a = q.at + q.tilt, gy = reach(q.x, q.y, a), gx = q.x + Math.tan(a) * (gy - q.y), z = n ? 26 : 18; ctx.globalAlpha = 0.6 * q.power; ctx.drawImage(spark, gx - z, gy - z * 0.7, z * 2, z * 1.4);
  }
  function shoot(now, dt) {
    for (let n = 0; n < 2; n++) {
      const t = touch[n], fade2 = Math.exp(-dt / 0.42); for (let i = 0; i < t.length; i++) t[i] *= fade2;
      const b = scanner(n, now), a = scanner(n, now - dt * 1000); if (b.power < 0.02) continue;
      const hit = (q) => q.x + Math.tan(q.at + q.tilt) * (reach(q.x, q.y, q.at + q.tilt) - q.y), p = hit(a), r = hit(b);
      for (let i = Math.max(0, Math.floor(Math.min(p, r))); i <= Math.min(t.length - 1, Math.ceil(Math.max(p, r))); i++) t[i] = 1;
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
    if (canopy) { move(now, dt); reveal(dt); shoot(now, dt); hum(); }
    draw(now); go();
  }
  // The plane's sound, only after the visitor asks for it. Quiet, loudest when the plane is in the middle, moving from ear to ear with it.
  const button = document.querySelector(".sound-btn"); let audio = null, motor = null, loud = false;
  function hum(off) {
    if (!motor) return;
    const a = wide() ? edge() : 0, u = (plane.x / W - a) / (1 - a), near = Math.exp(-Math.pow((u - 0.52) / 0.36, 2));
    motor.set(off || !loud || !onScreen ? 0 : plane.a * (0.16 + 0.84 * near), Math.max(-0.75, Math.min(0.75, plane.x / W * 2 - 1)), 1.022 - 0.044 * smooth((u - 0.2) / 0.64));
  }
  if (button && !reduce && window.PlaneSound && (window.AudioContext || window.webkitAudioContext)) {
    button.hidden = false;
    button.addEventListener("click", () => {
      loud = !loud; button.setAttribute("aria-pressed", loud); button.querySelector("span").textContent = loud ? tr("Mute sound") : tr("Play sound");
      if (loud && !audio) { audio = new (window.AudioContext || window.webkitAudioContext)(); motor = window.PlaneSound(audio); motor.out.connect(audio.destination); }
      if (loud) { if (plane.a < 0.1) clock += 34 - (clock + 9) % 34 + 1.5;      // no plane in the sky just now: bring the next one in
        audio.resume(); if (window.Motion && Motion.paused) document.querySelector(".hero .motion-btn").click(); }
      hum();
    });
    addEventListener("motionchange", () => hum(calm()));
    document.addEventListener("visibilitychange", () => { if (audio) document.hidden ? audio.suspend() : loud && audio.resume(); });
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
    for (let k = 0; k < 90; k++) shoot(k * 16 - 240, 0.016);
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
    new IntersectionObserver((s) => { onScreen = s[s.length - 1].isIntersecting; if (onScreen) wake(); else hum(true); }).observe(canvas);
  }
})();
