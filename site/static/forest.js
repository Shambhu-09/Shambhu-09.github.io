// "Plant a tree": a little forest above the footer that grows where visitors click.
// It follows the real season in Maine (set in <html data-season>): falling leaves in autumn,
// snow in winter, blossoms in spring, full green in summer.
// The scene is made from real photographs, cut out and combined: Mount Everest and Pashupatinath
// (Nepal), moose and spruce trees (Maine), a steamboat and an alligator (Mississippi River). Who took them is listed in the footer (base.html).
// Planted trees last until the page is reloaded (they are not saved), and "Clear" removes them.
(() => {
  const grove = document.getElementById("grove");
  const canvas = document.getElementById("grove-canvas");
  if (!grove || !canvas) return;
  const ctx = canvas.getContext("2d");
  const countEl = document.getElementById("grove-count");
  const clearBtn = document.getElementById("grove-clear");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const season = document.documentElement.dataset.season || "summer";
  try { localStorage.removeItem("planted-trees"); } catch (e) { /* trees used to be saved; clear what older visits left */ }

  let trees = [], W = 0, H = 0, dpr = 1, flakes = [], visible = false, raf = 0, last = 0, near = false;
  const GROUND = 13;                                 // height of the snow bank (or grass) at the bottom
  const AUTUMN = ["#d9822b", "#c4532d", "#e3b23c", "#b8452f", "#e09a3a"];
  const SPRING_BLOSSOM = ["#f4b6c8", "#f7d2dc", "#ffffff"];

  function col(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  function size() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    const r = canvas.getBoundingClientRect(); W = r.width; H = r.height;
    canvas.width = W * dpr; canvas.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    makeFlakes();
    if (near) makeScene();
    draw();
  }

  // ---- the photographs ----
  const winter = season === "winter";
  const NAMES = { everest: "everest", gold: "everest-gold", temple: "pashupatinath", bull: "moose-bull", cow: "moose-cow", calf: "moose-calf", river: "mississippi", gator: "alligator", ground: winter ? "ground-snow" : "ground-grass" };
  const TREES = winter ? ["spruce-snow-1", "spruce-snow-2", "spruce-snow-3"] : ["fir-1", "fir-2", "fir-1"];
  const pics = {};
  const load = (n) => new Promise((ok) => { const i = new Image(); i.onload = () => { pics[n] = i; ok(); redraw(); }; i.onerror = ok; i.src = (window.SITE_BASE || "") + "/images/scene/" + n + ".webp"; });
  let waiting = 0;                                   // draw what has arrived, so one slow photo never holds up the rest
  const redraw = () => { clearTimeout(waiting); waiting = setTimeout(() => { makeScene(); draw(); run(); }, 120); };
  const loadAll = () => Promise.all([...new Set([...Object.values(NAMES), ...TREES])].map(load));
  const isDark = () => document.documentElement.dataset.theme === "dark";
  const random = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  let scene = null, peak = null, golden = null, summit = null, muzzles = [], dawn = 0, south = null;

  // stands a photo on the ground: x is its middle, h its height; returns its width
  function stand(c, name, x, ground, h, flip) {
    const i = pics[name]; if (!i) return 0;
    const w = h * i.naturalWidth / i.naturalHeight;
    c.save(); c.translate(x, ground - h); if (flip) c.scale(-1, 1); c.drawImage(i, -w / 2, 0, w, h); c.restore();
    return w;
  }
  const tree = (c, x, ground, h, v, flip) => stand(c, TREES[v % 3], x, ground, h, flip);
  const layer = () => { const c = document.createElement("canvas"); c.width = canvas.width; c.height = canvas.height; const x = c.getContext("2d"); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.imageSmoothingQuality = "high"; return [c, x]; };
  function shadow(c, x, y, w) { const g = c.createRadialGradient(0, 0, 0, 0, 0, w / 2); g.addColorStop(0, "rgba(16,30,56,.5)"); g.addColorStop(1, "rgba(16,30,56,0)"); c.save(); c.translate(x, y); c.scale(1, 0.09); c.fillStyle = g; c.beginPath(); c.arc(0, 0, w / 2, 0, 7); c.fill(); c.restore(); }

  function ground(c) {                               // snow in winter; grass otherwise, dry and golden in autumn
    const i = pics[NAMES.ground]; if (!i) return;
    const gh = winter ? 26 : 40, gw = gh * i.naturalWidth / i.naturalHeight, y = H - (winter ? 20 : 25);
    const [pic, l] = layer();
    for (let k = 0, x = 0; x < W; k++, x += gw - 1) { l.save(); l.translate(x + (k % 2 ? gw : 0), y); if (k % 2) l.scale(-1, 1); l.drawImage(i, 0, 0, gw, gh); l.restore(); }
    if (season === "autumn" || season === "spring") { l.globalCompositeOperation = "source-atop"; l.fillStyle = season === "autumn" ? "rgba(176,120,40,.42)" : "rgba(140,190,90,.18)"; l.fillRect(0, 0, W, H); }
    c.drawImage(pic, 0, 0, W, H);
  }
  // one soft, uneven puff of vapour, drawn once in a few shapes; smoke and breath are made of many of these
  let puffs = null;
  function vapour() {
    if (puffs) return puffs;
    const R = random(17);
    return (puffs = Array.from({ length: 5 }, () => {
      const c = document.createElement("canvas"); c.width = c.height = 128; const x = c.getContext("2d");
      for (let i = 0; i < 70; i++) {
        const a = R() * 6.28, d = Math.pow(R(), 0.8) * 36, r = 10 + R() * 18, px = 64 + Math.cos(a) * d, py = 64 + Math.sin(a) * d * 0.85;
        const t = 214 + Math.round(R() * 36) - Math.round((py - 40) * 0.45), g = x.createRadialGradient(px, py, 0, px, py, r);
        g.addColorStop(0, `rgba(${t},${t + 3},${t + 8},.13)`); g.addColorStop(1, `rgba(${t},${t + 3},${t + 8},0)`); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
      }
      return c;
    }));
  }
  function puff(i, x, y, size, alpha, turn) { const v = vapour(); ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x, y); ctx.rotate(turn); ctx.drawImage(v[i % v.length], -size, -size, size * 2, size * 2); ctx.restore(); }

  // the land rises gently to the top of the riverbank, so the rocks and gravel belong to it
  function bank(c, rx, rw, rh) {
    const i = pics[NAMES.ground]; if (!i) return;
    const [pic, l] = layer(), a = rx - rw * 0.8, b = rx + rw * 0.06, e = rx + rw * 0.105, base = winter ? 14 : 18;
    const hill = (x) => { if (x > b) return rh * (0.53 - 0.12 * (x - b) / (e - b)); const t = Math.max(0, (x - a) / (b - a)); return base + (rh * 0.53 - base) * t * t * (3 - 2 * t) + Math.sin(x / 31) * 1.6 * t; };
    const k = i.naturalHeight, iw = i.naturalWidth - 4;
    for (let x = Math.floor(a); x < e; x += 2) {
      const h = hill(x);
      if (winter) l.drawImage(i, ((x - a) * 2.2) % iw, 0, 3, k, x, H - h - 5, 2.6, h + 8);
      else for (let d = h, n = 0; d > 0; n++) { const z = 15 + n * 5; l.drawImage(i, ((x - a) * k / z * 0.8 + n * 377) % iw, 0, 4, k, x, H - d - z * 0.45, 2.6, z * 1.3); d -= z * 0.5; }
    }
    l.globalCompositeOperation = "source-atop";
    const g = l.createLinearGradient(0, H - rh * 0.55, 0, H); g.addColorStop(0, winter ? "rgba(150,178,212,.30)" : "rgba(120,150,150,.34)"); g.addColorStop(1, "rgba(120,150,150,0)"); l.fillStyle = g; l.fillRect(0, 0, W, H);
    if (season === "autumn") { l.fillStyle = "rgba(176,120,40,.42)"; l.fillRect(0, 0, W, H); }
    l.globalCompositeOperation = "destination-in"; const f = l.createLinearGradient(a, 0, a + rw * 0.3, 0); f.addColorStop(0, "rgba(0,0,0,0)"); f.addColorStop(1, "#000"); l.fillStyle = f; l.fillRect(0, 0, W, H);
    c.drawImage(pic, 0, 0, W, H);
  }
  let stacks = [], shore = 0;
  function label(c, text, sub, x, y, align) {
    c.save(); c.textAlign = align; c.fillStyle = "#eef5ff"; c.shadowColor = "rgba(4,18,40,.85)"; c.shadowBlur = 6;
    c.font = '600 13px "Bricolage Grotesque", "Segoe UI", sans-serif'; c.fillText(text, x, y);
    if (sub) { c.font = '500 12px "Bricolage Grotesque", "Segoe UI", sans-serif'; c.fillText(sub, x, y + 16); }
    c.restore();
  }
  function makeScene() {
    let c, e; [scene, c] = layer(); [peak, e] = layer(); golden = null; muzzles = []; summit = null;
    const small = W < 700, mid = !small && W < 1000, base = H - GROUND + 3, R = random(21);
    // Mount Everest, with a piece of its own sky
    const eh = small ? H * 0.7 : H * 0.98, ex = W * (small ? 0.41 : 0.315), ew = stand(e, NAMES.everest, ex, base + 8, eh);
    if (ew && pics[NAMES.gold]) { let g; [golden, g] = layer(); stand(g, NAMES.gold, ex, base + 8, eh); }
    summit = ew && { top: base + 8 - eh * 0.82, foot: base + 8, sun: ex + ew * (small ? 0.36 : 0.375), x: ex - ew / 2 + ew * 0.485, y: base + 8 - eh + eh * 0.2, w: ew };
    // the woods behind, fading into cold air: rows of the same trees, nearest last
    const from = small ? 0.5 : 0.5, to = small ? 0.6 : 0.68;
    [[0.3, 0.74, 20], [0.42, 0.5, 34], [0.56, 0.24, 58]].forEach(([size, haze, gap], row) => {
      const [pic, l] = layer();
      for (let x = W * from + row * 22; x < W * to; x += gap * (0.6 + R() * 0.8) * (small ? 0.6 : 1)) {
        const edge = Math.min(1, (x - W * from) / (W * 0.12), (W * (to + 0.04) - x) / (W * 0.1));
        tree(l, x, base + 2, H * size * (0.75 + R() * 0.45) * (0.4 + 0.6 * edge) * (small ? 0.8 : 1), Math.floor(R() * 2), R() < 0.5);
      }
      if (!small) for (let x = -10 + row * 14; x < W * 0.07; x += gap) tree(l, x, base + 2, H * size * (0.8 + R() * 0.4), Math.floor(R() * 2), R() < 0.5);
      l.globalCompositeOperation = "source-atop"; l.fillStyle = `rgba(112,150,190,${haze})`; l.fillRect(0, 0, W, H);
      c.drawImage(pic, 0, 0, W, H);
    });
    const mist = c.createLinearGradient(0, H * 0.55, 0, base); mist.addColorStop(0, "rgba(190,212,236,0)"); mist.addColorStop(1, "rgba(206,222,241,.5)"); c.fillStyle = mist; c.fillRect(0, H * 0.55, W, base - H * 0.55);
    const put = (x, h, v, flip) => tree(c, W * x, base + 4, H * h, v, flip);
    // left to right it is a journey: Kathmandu, Everest, the Maine woods, the Mississippi River
    const th = H * (small ? 0.36 : 0.63), tx = W * (small ? 0.175 : 0.128);
    if (!small) { put(0.012, 0.8, 1); put(0.048, 0.6, 0, true); }
    shadow(c, tx, base, th * 1.2); stand(c, NAMES.temple, tx, base + 5, th);
    if (!small) put(0.212, 0.4, 0, true);
    ground(c);
    // Mississippi: the river itself, with the steamboat under way, meets the land on the right
    const rw = small ? W * 0.52 : mid ? W * 0.46 : Math.min(H * 1.6, W * 0.31), rx = W - rw; let rh = 0;
    if (pics[NAMES.river]) {
      rh = rw * pics[NAMES.river].naturalHeight / pics[NAMES.river].naturalWidth;
      bank(c, rx, rw, rh); c.drawImage(pics[NAMES.river], rx, H - rh, rw, rh);
      stacks = [[1190, 10], [1283, 6]].map(([u, v]) => ({ x: rx + rw * u / 1540, y: H - rh + rh * v / 628, s: rw / 440 }));
      shore = rx + rw * 0.1; south = [rx - 20, rx + 60];
      const gw = rw * 0.31, gi = pics[NAMES.gator]; if (gi && !small) { const gh = gw * gi.naturalHeight / gi.naturalWidth; stand(c, NAMES.gator, rx + rw * (mid ? 0.24 : 0.19), H - 3, gh, true); }
    }
    const big = H * (small ? 0.23 : mid ? 0.34 : 0.42), mx = W * (small ? 0.5 : mid ? 0.47 : W >= 1300 ? 0.518 : 0.53), foot = H - GROUND * 0.45;
    const animal = (n, x, h, f) => { shadow(c, x, f - 1, h * 1.25); const w = stand(c, n, x, f, h); return w; };
    const bw = animal(NAMES.bull, mx, big, foot);
    if (bw && winter) muzzles.push({ x: mx - bw / 2 + bw * 0.045, y: foot - big + big * 0.4, dir: -1, s: big / 178 });
    if (W >= 1300) { animal(NAMES.cow, mx + big * 1.2, big * 0.84, foot - 3); animal(NAMES.calf, mx + big * 1.66, big * 0.47, foot); }
    else if (W >= 1000) animal(NAMES.calf, mx + big * 0.86, big * 0.45, foot);
    if (isDark()) for (const k of [c, e]) { k.globalCompositeOperation = "source-atop"; k.fillStyle = "rgba(6,16,38,.26)"; k.fillRect(0, 0, W, H); k.globalCompositeOperation = "source-over"; }
    if (W >= 1000) {
      if (summit) label(c, tr("Mount Everest, Nepal"), "8,849 m", summit.x + summit.w * 0.12, summit.y + 4, "left");
      label(c, tr("Pashupatinath Temple, Kathmandu"), "", tx + th * 0.16, base - th - 8, "center");
      label(c, tr("Moose, Maine"), "", mx + big * 0.42, foot - big - 6, "center");
      label(c, tr("Mississippi River"), tr("Steamboat Natchez"), W - 22, Math.max(58, H - rh - 78), "right");
    }
  }
  // Sunrise on Everest: the sun comes up beside the mountain, the summit turns gold first,
  // and the light moves down the slopes. Then it fades to day and, after a while, dawns again.
  const CYCLE = 36000, ease = (v, a, b) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  let veil = null, light = null;
  function warm() {                                  // a little of the morning sun on the woods, the temple and the snow
    if (!light || light.glow <= 0) return;
    const g = ctx.createRadialGradient(light.x, light.y, 0, light.x, light.y, W * 0.5);
    g.addColorStop(0, `rgba(255,176,84,${0.34 * light.glow})`); g.addColorStop(0.4, `rgba(255,150,70,${0.12 * light.glow})`); g.addColorStop(1, "rgba(255,140,60,0)");
    ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.restore();
  }
  function mountain(now) {
    if (!summit) return;
    if (!dawn) dawn = now;
    const t = reduce ? 18 : ((now - dawn) % CYCLE) / 1000;
    const fade = 1 - ease(t, 28, 35), up = ease(t, 0.5, 13), glow = ease(t, 0, 7) * fade;
    // dawn colours low in the sky
    let g = ctx.createLinearGradient(0, H * 0.15, 0, H);
    g.addColorStop(0, "rgba(255,150,110,0)"); g.addColorStop(0.55, `rgba(255,150,96,${0.3 * glow})`); g.addColorStop(1, `rgba(255,206,120,${0.62 * glow})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // the sun
    const sx = summit.sun, sy = summit.foot - (summit.foot - summit.top) * (0.1 + 0.36 * up), R = Math.max(150, summit.w * 0.42), sr = Math.max(10, summit.w * 0.024);
    light = { x: sx, y: sy, glow };
    g = ctx.createRadialGradient(sx, sy, 0, sx, sy, R);
    g.addColorStop(0, `rgba(255,240,190,${0.95 * glow})`); g.addColorStop(0.12, `rgba(255,208,110,${0.6 * glow})`); g.addColorStop(0.45, `rgba(255,150,70,${0.24 * glow})`); g.addColorStop(1, "rgba(255,130,60,0)");
    ctx.fillStyle = g; ctx.fillRect(sx - R, sy - R, R * 2, R * 2);
    ctx.drawImage(peak, 0, 0, W, H);
    if (!golden) return;
    if (!veil || veil.width !== canvas.width || veil.height !== canvas.height) { veil = document.createElement("canvas"); veil.width = canvas.width; veil.height = canvas.height; }
    const v = veil.getContext("2d"); v.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (glow > 0) {                                  // the sun itself, hidden by rock and snow until it clears the ridge
      v.globalCompositeOperation = "source-over"; v.clearRect(0, 0, W, H);
      const b = v.createRadialGradient(sx, sy, 0, sx, sy, sr * 6);
      b.addColorStop(0, "rgba(255,255,240,1)"); b.addColorStop(0.15, "rgba(255,250,214,1)"); b.addColorStop(0.2, "rgba(255,226,130,.75)"); b.addColorStop(0.45, "rgba(255,184,80,.28)"); b.addColorStop(1, "rgba(255,150,60,0)");
      v.fillStyle = b; v.fillRect(sx - sr * 6, sy - sr * 6, sr * 12, sr * 12);
      v.globalCompositeOperation = "destination-out"; v.drawImage(golden, 0, 0, W, H);
      ctx.globalAlpha = glow; ctx.drawImage(veil, 0, 0, W, H); ctx.globalAlpha = 1;
    }
    const reach = ease(t, 2, 14), soft = (summit.foot - summit.top) * 0.4, line = summit.top - soft * 0.2 + (summit.foot - summit.top + soft) * reach;
    if (reach <= 0 || fade <= 0) return;
    v.globalCompositeOperation = "source-over"; v.clearRect(0, 0, W, H); v.drawImage(golden, 0, 0, W, H);
    const m = v.createLinearGradient(0, line - soft, 0, line); m.addColorStop(0, "rgba(0,0,0,1)"); m.addColorStop(1, "rgba(0,0,0,0)");
    v.globalCompositeOperation = "destination-in"; v.fillStyle = m; v.fillRect(0, 0, W, H);
    ctx.globalAlpha = 0.94 * fade; ctx.drawImage(veil, 0, 0, W, H); ctx.globalAlpha = 1;
  }
  // the moose's breath on cold days
  function alive(now) {
    if (reduce) return;
    // smoke trails back from the two chimneys as the boat steams ahead
    stacks.forEach((m, i) => {
      for (let j = 0; j < 16; j++) {
        const u = (now / 11000 + j / 16 + i * 0.37) % 1, k = Math.pow(u, 0.75), drift = Math.sin(now / 2600 + j * 1.7 + i) * 4 * u;
        puff(j + i * 3, m.x - (Math.pow(u, 1.25) * 118 + drift) * m.s, m.y - (k * 34 + Math.sin(j * 2.4) * 5 * u) * m.s, (3 + k * 24) * m.s, 0.62 * Math.min(1, u * 14) * Math.pow(1 - u, 1.3), j + now / 9000 * (j % 2 ? 1 : -1));
      }
    });
    if (season !== "winter") return;
    muzzles.forEach((m, i) => {
      const u = (now / 3600 + i * 0.45) % 1; if (u > 0.62) return;
      const q = u / 0.62; for (let j = 0; j < 4; j++) puff(j, m.x + m.dir * m.s * (5 + q * (22 + j * 7)), m.y + m.s * (4 - q * 9 + j * 2), m.s * (4 + q * 13) * (1 - j * 0.12), 0.5 * Math.min(1, q * 5) * (1 - q), j + q);
    });
  }

  // falling leaves, snow or petals
  function makeFlakes() {
    const n = reduce ? 0 : { autumn: Math.round(W / 70), winter: Math.round(W / 22), spring: Math.round(W / 110), summer: 0 }[season] || 0;
    flakes = Array.from({ length: n }, () => newFlake(true));
  }
  function newFlake(anywhere) {
    return { x: Math.random() * W, y: anywhere ? Math.random() * H : -10, v: 8 + Math.random() * 16, sway: Math.random() * 6.28,
             r: season === "winter" ? 1 + Math.random() * 2.2 : 3 + Math.random() * 2.5, rot: Math.random() * 6.28,
             c: season === "autumn" ? AUTUMN[Math.floor(Math.random() * AUTUMN.length)] : season === "spring" ? SPRING_BLOSSOM[Math.floor(Math.random() * 2)] : "#ffffff" };
  }
  let dot = null;                                    // a soft flake; the nearest ones are a little out of focus
  function flakeDot() {
    if (dot) return dot;
    dot = document.createElement("canvas"); dot.width = dot.height = 32; const x = dot.getContext("2d"), g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.35, "rgba(250,253,255,.85)"); g.addColorStop(1, "rgba(240,247,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 32, 32);
    return dot;
  }
  function drawFlakes(t) {
    for (const f of flakes) {
      const x = f.x + Math.sin(t / 1000 + f.sway) * 12;
      const south0 = south ? south[0] - 30 : 0, air = south && season === "winter" ? Math.max(0, Math.min(1, 1 - (x - south0) / 130)) : 1;
      if (air <= 0) continue;
      ctx.save(); ctx.globalAlpha = air; ctx.translate(x, f.y);
      if (season === "winter") {
        ctx.globalAlpha = air * (f.r > 2.2 ? 0.62 : 0.86); const z = f.r * (f.r > 2.2 ? 2.1 : 1.5); ctx.drawImage(flakeDot(), -z, -z, z * 2, z * 2);
      } else {
        ctx.rotate(f.rot + t / 900); ctx.fillStyle = f.c;
        ctx.beginPath(); ctx.ellipse(0, 0, f.r, f.r * 0.5, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
  }

  function draw(now = performance.now()) {
    ctx.clearRect(0, 0, W, H);
    if (scene) { mountain(now); ctx.drawImage(scene, 0, 0, W, H); warm(); alive(now); }
    let growing = false;
    for (const t of trees) {
      const g = reduce ? 1 : Math.min(1, (now - t.born) / 1100);
      if (g < 1) growing = true;
      tree(ctx, t.x * W, H - 4, Math.max(2, t.h * H * (1 - Math.pow(1 - g, 3))), t.k ? 0 : 1, t.v % 2);
    }
    drawFlakes(now);
    countEl.textContent = trees.length ? (trees.length === 1 ? tr("You've planted 1 tree.") : tr("You've planted {n} trees.").replace("{n}", trees.length)) : "";
    clearBtn.hidden = !trees.length;
    return growing;
  }

  function tick(now) {
    raf = 0;
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      f.y += f.v * dt;
      if (f.y > H - 8) flakes[i] = newFlake(false);
    }
    const growing = draw(now);
    if ((visible && !(window.Motion && Motion.paused) && (flakes.length || (summit && !reduce))) || growing) raf = requestAnimationFrame(tick);
  }
  function run() { if (!raf && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(tick); } }

  grove.addEventListener("click", (e) => {
    const r = canvas.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width, land = shore ? (shore - 14) / W : 1;
    trees.push({ x: px < land ? px : land - Math.random() * 0.1, h: 0.35 + Math.random() * 0.35, k: Math.random() < 0.68 ? 1 : 0, v: Math.floor(Math.random() * 3), born: performance.now() });
    if (trees.length > 120) trees.shift();
    run();
  });
  clearBtn.addEventListener("click", (e) => { e.stopPropagation(); trees = []; draw(); });
  new IntersectionObserver((seen) => { const e = seen[seen.length - 1]; visible = e.isIntersecting; if (visible) run(); }).observe(grove);
  // the photos are only fetched when the reader gets close to the bottom of the page
  const soon = new IntersectionObserver((seen) => { const e = seen[seen.length - 1]; if (!e.isIntersecting) return; soon.disconnect(); near = true; loadAll(); }, { rootMargin: "900px" });
  soon.observe(grove);
  document.addEventListener("visibilitychange", run);
  addEventListener("motionchange", run);
  addEventListener("themechange", () => { if (near) makeScene(); draw(); });
  if (document.fonts) document.fonts.ready.then(() => { if (near) { makeScene(); draw(); } });
  addEventListener("resize", size);
  size();
})();
