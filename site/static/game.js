// "Can you beat the Random Forest?" — a small biomass-estimation game.
// Each round simulates a 25 m × 25 m forest plot: trees with diameters, heights and crowns,
// their aboveground biomass from Jenkins et al. (2003) national equations, and an airborne
// LiDAR point cloud of the plot. A real (small) Random Forest, trained in the browser on
// 400 other simulated plots, predicts biomass from height metrics of the point cloud,
// just as area-based ALS models do. The visitor guesses from the same side view.
(() => {
  const canvas = document.getElementById("plot-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const board = document.getElementById("board");
  const slider = document.getElementById("guess");
  const out = document.getElementById("guess-out");
  const checkBtn = document.getElementById("check");
  const nextBtn = document.getElementById("next");
  const youEl = document.getElementById("you-score");
  const modelEl = document.getElementById("model-score");
  const verdictEl = document.getElementById("verdict");
  const roundEl = document.getElementById("round-label");

  const SIDE = 25, AREA_HA = (SIDE * SIDE) / 10000, ROUNDS = 5;
  let seed = (Date.now() % 100000) + 1;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const gauss = () => { let u = 0, v = 0; while (!u) u = rand(); while (!v) v = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

  // ---------- a simulated plot ----------
  function makePlot(pulses) {
    const kind = rand();                                        // share of conifers
    const age = rand();                                         // 0 young & dense ... 1 old & open
    const perHa = Math.round(1300 - age * 900 + gauss() * 120);
    const n = Math.max(6, Math.round(perHa * AREA_HA * (0.7 + rand() * 0.6)));
    const meanD = 8 + age * 21;
    const trees = [];
    let kg = 0;
    for (let i = 0; i < n; i++) {
      const conifer = rand() < kind;
      const dbh = Math.max(5, meanD * Math.exp(gauss() * 0.32));
      const h = Math.min(34, (1.3 + 27 * Math.pow(1 - Math.exp(-0.045 * dbh), 1.1)) * (0.9 + rand() * 0.2));
      const r = conifer ? 0.5 + 0.055 * dbh : 0.8 + 0.1 * dbh;
      // Jenkins et al. (2003): spruce group and hard maple/oak/hickory/beech group (kg, dbh in cm)
      kg += conifer ? Math.exp(-2.0773 + 2.3323 * Math.log(dbh)) : Math.exp(-2.0127 + 2.4342 * Math.log(dbh));
      trees.push({ x: rand() * SIDE, y: rand() * SIDE, h, r, conifer, len: conifer ? h * 0.6 : h * 0.42 });
    }
    const agb = kg / 1000 / AREA_HA;                             // Mg per hectare
    const pts = scan(trees, pulses);
    return { trees, agb, pts, feats: metrics(pts) };
  }

  function crownAt(t, d) {
    if (d > t.r) return 0;
    if (t.conifer) return t.h - (d / t.r) * t.len;
    return t.h - t.len / 2 + (t.len / 2) * Math.sqrt(1 - (d / t.r) ** 2);
  }

  function scan(trees, pulses) {
    const pts = [];
    for (let i = 0; i < pulses; i++) {
      const x = rand() * SIDE, y = rand() * SIDE;
      let top = 0;
      for (const t of trees) {
        const c = crownAt(t, Math.hypot(x - t.x, y - t.y));
        if (c > top) top = c;
      }
      if (top > 0.5) {
        pts.push({ x, y, h: top - rand() * 0.5, first: true });
        if (rand() < 0.45) pts.push({ x, y, h: rand() * top * 0.85 });
        if (rand() < 0.3) pts.push({ x, y, h: 0 });
      } else {
        pts.push({ x, y, h: Math.max(0, gauss() * 0.08), first: true });
      }
    }
    return pts;
  }

  // Height metrics used by area-based LiDAR models
  function metrics(pts) {
    const hs = pts.filter((p) => p.h > 2).map((p) => p.h).sort((a, b) => a - b);
    const q = (k) => (hs.length ? hs[Math.min(hs.length - 1, Math.floor(k * hs.length))] : 0);
    const mean = hs.length ? hs.reduce((a, b) => a + b, 0) / hs.length : 0;
    const sd = hs.length ? Math.sqrt(hs.reduce((a, b) => a + (b - mean) ** 2, 0) / hs.length) : 0;
    const firsts = pts.filter((p) => p.first);
    const cover = firsts.filter((p) => p.h > 2).length / Math.max(1, firsts.length);
    return [q(0.95), q(0.75), q(0.5), mean, sd, cover];
  }

  // ---------- a small Random Forest (regression) ----------
  function buildTree(X, y, idx, depth, mtry) {
    const mean = idx.reduce((a, i) => a + y[i], 0) / idx.length;
    if (depth === 0 || idx.length < 6) return { v: mean };
    const nf = X[0].length;
    const feats = [];
    while (feats.length < mtry) { const f = Math.floor(rand() * nf); if (!feats.includes(f)) feats.push(f); }
    let best = null;
    for (const f of feats) {
      const s = idx.slice().sort((a, b) => X[a][f] - X[b][f]);
      let lSum = 0, lSq = 0;
      const tSum = s.reduce((a, i) => a + y[i], 0), tSq = s.reduce((a, i) => a + y[i] * y[i], 0);
      for (let k = 0; k < s.length - 3; k++) {
        lSum += y[s[k]]; lSq += y[s[k]] ** 2;
        if (k < 2 || X[s[k]][f] === X[s[k + 1]][f]) continue;
        const nl = k + 1, nr = s.length - nl;
        const sse = (lSq - lSum * lSum / nl) + ((tSq - lSq) - (tSum - lSum) ** 2 / nr);
        if (!best || sse < best.sse) best = { sse, f, t: (X[s[k]][f] + X[s[k + 1]][f]) / 2 };
      }
    }
    if (!best) return { v: mean };
    const L = idx.filter((i) => X[i][best.f] <= best.t), R = idx.filter((i) => X[i][best.f] > best.t);
    if (!L.length || !R.length) return { v: mean };
    return { f: best.f, t: best.t, l: buildTree(X, y, L, depth - 1, mtry), r: buildTree(X, y, R, depth - 1, mtry) };
  }
  const predictTree = (n, x) => (n.v !== undefined ? n.v : predictTree(x[n.f] <= n.t ? n.l : n.r, x));
  let forest = [];
  function train() {
    const X = [], y = [];
    for (let i = 0; i < 400; i++) { const p = makePlot(700); X.push(p.feats); y.push(p.agb); }
    forest = [];
    for (let t = 0; t < 40; t++) {
      const boot = Array.from({ length: X.length }, () => Math.floor(rand() * X.length));
      forest.push(buildTree(X, y, boot, 7, 3));
    }
  }
  const predict = (x) => forest.reduce((a, t) => a + predictTree(t, x), 0) / forest.length;

  // ---------- drawing ----------
  let W = 0, H = 0, dpr = 1, plot = null, revealed = false, guess = 150, pred = 0;
  function col(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  function layout() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const b = canvas.getBoundingClientRect();
    W = b.width; H = b.height;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }
  function hcolor(h) {
    if (h < 0.5) return "rgba(150,128,92,0.9)";
    const s = Math.min(1, h / 28);
    const a = [47, 125, 91], m = [95, 168, 200], z = [233, 169, 44];
    const lerp = (p, q, k) => p.map((v, i) => Math.round(v + (q[i] - v) * k));
    const c = s < 0.5 ? lerp(a, m, s / 0.5) : lerp(m, z, (s - 0.5) / 0.5);
    return `rgb(${c.join(",")})`;
  }
  function draw() {
    if (!W) return;
    ctx.clearRect(0, 0, W, H);
    const padL = 46, padR = revealed ? Math.min(250, W * 0.36) : 18, padT = 18, padB = 34;
    const pw = W - padL - padR, ph = H - padT - padB;
    const sx = pw / SIDE, sy = ph / 35;
    const ink = col("--ink-soft"), rule = col("--rule");
    ctx.font = "12px " + col("--display");
    ctx.fillStyle = ink; ctx.strokeStyle = rule; ctx.lineWidth = 1;
    for (let m = 0; m <= 30; m += 10) {                           // height axis
      const y = padT + ph - m * sy;
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(padL + pw, y); ctx.stroke();
      ctx.fillText(m + " m", 8, y + 4);
    }
    ctx.fillText("25 m plot, seen from the side", padL, H - 10);
    if (plot) {
      for (const p of plot.pts) {
        ctx.fillStyle = hcolor(p.h);
        const x = padL + p.x * sx, y = padT + ph - p.h * sy;
        ctx.fillRect(x - 1, y - 1, 2.2, 2.2);
      }
    }
    if (revealed && plot) {                                       // comparison bars
      const x0 = W - padR + 18, bw = padR - 34, max = Math.max(500, plot.agb, guess, pred);
      const rows = [["Measured", plot.agb, col("--ink")], ["You", guess, "#e9a92c"], ["Model", pred, "#5fa8c8"]];
      ctx.font = "600 13px " + col("--display");
      rows.forEach(([label, v, c], i) => {
        const y = padT + 14 + i * 58;
        ctx.fillStyle = ink; ctx.fillText(label, x0, y);
        ctx.fillStyle = c; ctx.fillRect(x0, y + 8, Math.max(3, (v / max) * bw), 16);
        ctx.fillStyle = col("--ink"); ctx.fillText(Math.round(v) + " Mg/ha", x0, y + 42);
      });
    }
  }

  // ---------- game flow ----------
  let round = 0, youErr = 0, modelErr = 0;
  function newPlot() {
    plot = makePlot(2200);
    pred = predict(plot.feats);
    revealed = false;
    checkBtn.disabled = false; nextBtn.disabled = true; slider.disabled = false;
    roundEl.textContent = `Plot ${round + 1} of ${ROUNDS}: make your guess`;
    board.classList.remove("played");
    draw();
  }
  function startRound() {
    round = 0; youErr = 0; modelErr = 0;
    youEl.textContent = "0"; modelEl.textContent = "0";
    verdictEl.textContent = "Biomass is in megagrams (tonnes) per hectare.";
    nextBtn.textContent = "Next plot";
    newPlot();
  }
  slider.addEventListener("input", () => { guess = Number(slider.value); out.textContent = guess + " Mg/ha"; });
  checkBtn.addEventListener("click", () => {
    if (!plot || revealed) return;
    revealed = true;
    board.classList.add("played");
    const e1 = Math.abs(guess - plot.agb), e2 = Math.abs(pred - plot.agb);
    youErr += e1; modelErr += e2;
    youEl.textContent = Math.round(youErr); modelEl.textContent = Math.round(modelErr);
    round++;
    const who = e1 < e2 ? "You were closer this time!" : "The model was closer this time.";
    verdictEl.textContent = `${who} Off by ${Math.round(e1)} vs ${Math.round(e2)} Mg/ha.`;
    if (round >= ROUNDS) {
      verdictEl.textContent += youErr < modelErr ? " Final: you beat the Random Forest!" : " Final: the Random Forest wins this round.";
      nextBtn.textContent = "Play again";
    }
    checkBtn.disabled = true; nextBtn.disabled = false; slider.disabled = true;
    draw();
  });
  nextBtn.addEventListener("click", () => { if (round >= ROUNDS) startRound(); else newPlot(); });

  addEventListener("resize", layout);
  addEventListener("themechange", draw);

  // Train only when the game scrolls near the screen, so the page loads fast.
  let started = false;
  const go = () => { if (started) return; started = true; train(); layout(); startRound(); };
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); go(); } }, { rootMargin: "300px" });
    io.observe(board);
  } else go();
})();
