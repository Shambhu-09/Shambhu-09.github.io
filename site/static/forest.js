// "Plant a tree": a little forest above the footer that grows where visitors click.
// It follows the real season in Maine (set in <html data-season>): falling leaves in autumn,
// snow in winter, blossoms in spring, full green in summer.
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

  let trees = [], W = 0, H = 0, dpr = 1, flakes = [], visible = false, raf = 0, last = 0;
  // a few trees that were always here
  const native = [0.04, 0.11, 0.19, 0.83, 0.9, 0.96].map((x, i) => ({ x, h: 0.45 + (i % 3) * 0.12, k: i % 2, born: 0 }));
  const AUTUMN = ["#d9822b", "#c4532d", "#e3b23c", "#b8452f", "#e09a3a"];
  const SPRING_BLOSSOM = ["#f4b6c8", "#f7d2dc", "#ffffff"];

  function col(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  const pick = (arr, x) => arr[Math.floor(Math.abs(Math.sin(x * 99.7)) * arr.length) % arr.length];   // same colour for the same tree

  function size() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    const r = canvas.getBoundingClientRect(); W = r.width; H = r.height;
    canvas.width = W * dpr; canvas.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    makeFlakes();
    makeScene();
    draw();
  }

  function tree(t, g) {
    const x = t.x * W, ground = H - 2, h = t.h * Math.min(H, 165) * g;
    if (h < 2) return;
    ctx.fillStyle = col("--ink-soft");
    ctx.fillRect(x - 1.5, ground - h * 0.25, 3, h * 0.25);
    if (t.k) { // conifer: three stacked triangles (green all year; snow on top in winter)
      ctx.fillStyle = season === "spring" ? col("--forest") : t.x * 7 % 2 > 1 ? col("--forest") : col("--forest-deep");
      for (let i = 0; i < 3; i++) {
        const w = h * (0.42 - i * 0.09), y = ground - h * 0.18 - i * h * 0.24, top = y - h * 0.42;
        ctx.beginPath(); ctx.moveTo(x - w, y); ctx.lineTo(x, top); ctx.lineTo(x + w, y); ctx.closePath(); ctx.fill();
        if (season === "winter") {
          ctx.fillStyle = "#ffffff";
          ctx.beginPath(); ctx.moveTo(x - w * 0.45, top + h * 0.42 * 0.45); ctx.lineTo(x, top); ctx.lineTo(x + w * 0.45, top + h * 0.42 * 0.45);
          ctx.quadraticCurveTo(x, top + h * 0.42 * 0.62, x - w * 0.45, top + h * 0.42 * 0.45); ctx.fill();
          ctx.fillStyle = t.x * 7 % 2 > 1 ? col("--forest") : col("--forest-deep");
        }
      }
    } else { // broadleaf
      const cy = ground - h * 0.62, r = h * 0.36;
      if (season === "winter") { // bare branches with a little snow
        ctx.strokeStyle = col("--ink-soft"); ctx.lineWidth = 2; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(x, ground - h * 0.25); ctx.lineTo(x, cy - r * 0.6);
        for (const [dx, dy, l] of [[-1, -0.2, 0.7], [1, -0.4, 0.65], [-0.8, -0.7, 0.5], [0.7, -0.9, 0.45]]) {
          ctx.moveTo(x, cy + r * dy * 0.6 + r * 0.3); ctx.lineTo(x + dx * r * l, cy + r * dy - r * 0.2);
        }
        ctx.stroke();
        ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.ellipse(x, cy - r * 0.62, r * 0.18, r * 0.07, 0, 0, Math.PI * 2); ctx.fill();
        return;
      }
      ctx.fillStyle = season === "autumn" ? pick(AUTUMN, t.x + t.h) : season === "spring" ? "#7cc16a" : col("--forest-deep");
      ctx.beginPath(); ctx.arc(x, cy, r, 0, Math.PI * 2); ctx.fill();
      if (season === "spring") { // blossoms
        for (let i = 0; i < 9; i++) {
          const a = i * 2.4 + t.x * 10, d = r * (0.25 + (i % 3) * 0.25);
          ctx.fillStyle = SPRING_BLOSSOM[i % 3];
          ctx.beginPath(); ctx.arc(x + Math.cos(a) * d, cy + Math.sin(a) * d, Math.max(1.6, r * 0.09), 0, Math.PI * 2); ctx.fill();
        }
      }
    }
  }

  // ---- the two homes behind the trees: Mount Everest (Nepal) and moose (Maine) ----
  // Drawn once on their own canvas for each size and theme, so the snow stays smooth.
  const isDark = () => document.documentElement.dataset.theme === "dark";
  let scene = null, summit = null, muzzles = [];

  const BULL = {
    far: new Path2D("M80 98L92 98C93 114 90 124 90 134L89 168L93 178L81 178L83 168L82 136C81 124 77 112 77 100ZM132 98L156 94C158 108 151 118 147 128L151 140L147 168L151 178L139 178L141 168L142 142L137 128C133 118 130 108 130 100Z"),
    near: new Path2D("M90 98L108 98C107 114 103 124 103 134L102 168L106 178L93 178L95 168L94 136C93 124 88 112 88 100ZM144 94L173 84C175 104 166 117 161 128L166 140L162 168L166 178L153 178L155 168L156 142L150 128C146 118 141 108 141 98Z"),
    body: new Path2D("M66 57C74 48 86 41 99 41C117 42 130 55 148 56C163 57 173 64 175 79C176 92 170 99 165 105C158 111 147 108 137 109C121 114 104 115 92 109C82 104 76 96 70 88C66 82 62 77 57 75Z"),
    head: new Path2D("M76 55C66 48 56 49 49 56C43 64 35 72 27 78C17 83 12 91 16 98C20 105 31 104 37 98C43 92 51 88 58 85C67 85 75 81 79 74Z"),
    bell: new Path2D("M53 83C53 93 58 101 57 109C63 102 66 93 66 82Z"),
    ear: new Path2D("M67 54C73 45 82 42 87 43C84 52 77 58 69 60Z"),
    antler: new Path2D("M59 52L63 41C57 39 49 37 43 29L39 18L47 26L48 12L55 27C58 30 62 31 66 30L65 11L71 26L76 4L80 23L90 2L91 21L104 5L102 23L116 13L109 30C101 41 85 45 70 45L65 54Z"),
    tail: new Path2D("M172 68C178 72 180 80 177 87C173 84 171 78 170 72Z"),
  };
  function moose(c, x, ground, h, flip, antlers) {
    const s = h / 178, d = isDark();
    const coat = antlers ? (d ? "#8f664a" : "#5b3d2a") : (d ? "#a87b59" : "#7a5338");
    const shade = antlers ? (d ? "#5f4331" : "#3c281b") : (d ? "#7a583f" : "#583b28");
    const sock = d ? "#c9b7a3" : "#a3907c", horn = d ? "#ecd6ac" : "#c9a973";
    c.save(); c.translate(x, ground - h); c.scale(flip ? -s : s, s); c.translate(-95, 0);
    const legs = (top) => { const g = c.createLinearGradient(0, 100, 0, 178); g.addColorStop(0, top); g.addColorStop(.42, top); g.addColorStop(.62, sock); g.addColorStop(.92, sock); g.addColorStop(.93, "#2a1d15"); return g; };
    if (antlers) { c.save(); c.translate(-9, 5); c.scale(0.95, 0.92); c.globalAlpha = 0.75; c.fillStyle = horn; c.fill(BULL.antler); c.restore(); }
    c.fillStyle = legs(shade); c.fill(BULL.far);
    c.fillStyle = legs(coat); c.fill(BULL.near);
    c.fillStyle = shade; c.fill(BULL.tail); c.fill(BULL.bell);
    const g = c.createLinearGradient(0, 41, 0, 114); g.addColorStop(0, coat); g.addColorStop(.6, coat); g.addColorStop(1, shade);
    c.fillStyle = g; c.fill(BULL.body);
    const hg = c.createLinearGradient(75, 55, 16, 98); hg.addColorStop(0, coat); hg.addColorStop(.55, coat); hg.addColorStop(1, d ? "#b59a82" : "#8f735c");
    c.fillStyle = hg; c.fill(BULL.head);
    if (antlers) { c.fillStyle = horn; c.fill(BULL.antler); }
    c.fillStyle = shade; c.fill(BULL.ear);
    c.fillStyle = "#17100b"; c.beginPath(); c.arc(50, 66, 2.1, 0, 7); c.ellipse(21, 90, 2.4, 1.5, -0.6, 0, 7); c.fill();
    c.restore();
    muzzles.push({ x: x + (flip ? 1 : -1) * 80 * s, y: ground - h + 92 * s, dir: flip ? 1 : -1, s });
  }

  // Everest from the south-west: Nuptse in front, the summit pyramid behind, Lhotse on the right
  function everest(c, cx, ground, w, h) {
    const d = isDark(), X = (u) => cx + (u - 50) / 100 * w, Y = (v) => ground - v / 100 * h;
    const shape = (pts, fill) => { c.fillStyle = fill; c.beginPath(); pts.forEach(([u, v], i) => i ? c.lineTo(X(u), Y(v)) : c.moveTo(X(u), Y(v))); c.closePath(); c.fill(); };
    const sun = d ? "#dbe8fb" : "#ffffff", mid = d ? "#8fabd3" : "#c3d5ee", rock = d ? "#4a6690" : "#8ba5c9", deep = d ? "#2f4668" : "#6a86ae", far = d ? "#24364f" : "#d3e0f2";
    shape([[-12, 0], [0, 22], [8, 16], [17, 36], [24, 28], [33, 46], [60, 40], [84, 44], [92, 30], [101, 37], [112, 14], [120, 0]], far);                     // distant range
    shape([[14, 0], [26, 40], [32, 52], [36, 60], [41, 78], [44, 84], [48, 100], [52, 91], [55, 88], [60, 70], [64, 66], [70, 78], [73, 84], [77, 74], [84, 52], [92, 34], [104, 0]], rock);   // Everest + Lhotse
    shape([[48, 100], [52, 91], [55, 88], [60, 70], [64, 66], [58, 50], [52, 58], [50, 72], [47, 82]], mid);                                                // lit south-east side
    shape([[48, 100], [44, 84], [41, 78], [36, 60], [40, 62], [43, 70], [45, 68], [47, 82]], sun);                                                          // west ridge snow
    shape([[48, 100], [52, 91], [55, 88], [53, 82], [50.5, 86], [49, 80], [47, 84]], sun);                                                                  // summit snow
    shape([[42.2, 80], [47, 82.5], [50, 81], [55.5, 85], [56.4, 82], [50, 78], [47, 79.4], [41.2, 77]], d ? "#c6ad84" : "#d9bd8c");                         // the Yellow Band
    shape([[73, 84], [77, 74], [84, 52], [78, 58], [75, 66], [72, 60], [69, 68], [70, 78]], sun);                                                           // Lhotse snow
    shape([[0, 0], [12, 26], [18, 38], [23, 45], [29, 58], [34, 53], [40, 60], [46, 52], [53, 55], [60, 44], [70, 40], [82, 22], [94, 0]], deep);            // Nuptse wall
    shape([[29, 58], [23, 45], [18, 38], [21, 34], [25, 42], [28, 38], [30, 47], [33, 42], [34, 53]], sun);
    shape([[40, 60], [34, 53], [37, 44], [39, 51], [42, 42], [44, 49], [46, 52]], sun);
    shape([[53, 55], [46, 52], [49, 42], [52, 48], [55, 38], [58, 43], [60, 44]], mid);
    shape([[70, 40], [60, 44], [64, 33], [67, 37], [71, 28], [74, 33]], mid);
    const fade = c.createLinearGradient(0, Y(34), 0, ground); fade.addColorStop(0, d ? "rgba(21,33,50,0)" : "rgba(234,242,252,0)"); fade.addColorStop(1, d ? "rgba(21,33,50,.9)" : "rgba(234,242,252,.92)");
    c.save(); c.globalCompositeOperation = "source-atop"; c.fillStyle = fade; c.fillRect(X(-14), Y(34), w * 1.4, ground - Y(34)); c.restore();                 // mist in the valley
    summit = { x: X(48), y: Y(100), w };
    if (W > 560) {
      c.font = '600 13px "Bricolage Grotesque", "Segoe UI", sans-serif'; c.textAlign = "right"; c.fillStyle = col("--ink-soft");
      c.fillText("Mount Everest, Nepal", X(42), Y(93)); c.font = '500 12px "Bricolage Grotesque", "Segoe UI", sans-serif'; c.fillText("8,849 m", X(41), Y(93) + 16);
    }
  }
  function makeScene() {
    scene = document.createElement("canvas"); scene.width = canvas.width; scene.height = canvas.height;
    const c = scene.getContext("2d"); c.setTransform(dpr, 0, 0, dpr, 0, 0); muzzles = [];
    const small = W < 700, ground = H - 2;
    everest(c, W * (small ? 0.36 : 0.33), ground, small ? W * 0.62 : Math.min(560, W * 0.38), small ? H * 0.5 : H * 0.7);
    const big = small ? H * 0.33 : H * 0.48;
    moose(c, W * (small ? 0.76 : 0.68), ground - 1, big, false, true);
    if (W > 520) moose(c, W * (small ? 0.6 : 0.68) + (small ? 0 : big * 1.12), ground - 1, big * 0.66, false, false);
    if (W >= 1000) {
      c.font = '600 13px "Bricolage Grotesque", "Segoe UI", sans-serif'; c.textAlign = "left"; c.fillStyle = col("--ink-soft");
      c.fillText("Moose, Maine", W * 0.68 + big * 0.48, ground - big * 0.86);
    }
  }
  // snow blowing off the summit, and the moose's breath on cold days
  function alive(now) {
    if (summit) {
      const g = ctx.createLinearGradient(summit.x, 0, summit.x + summit.w * 0.22, 0);
      g.addColorStop(0, isDark() ? "rgba(226,238,255,.6)" : "rgba(160,186,222,.6)"); g.addColorStop(1, "rgba(200,220,250,0)");
      const k = reduce ? 0 : Math.sin(now / 900) * 2.5, L = summit.w * 0.22;
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(summit.x, summit.y);
      ctx.bezierCurveTo(summit.x + L * .3, summit.y - 7 + k, summit.x + L * .6, summit.y - 5 - k, summit.x + L, summit.y - 11 + k);
      ctx.bezierCurveTo(summit.x + L * .8, summit.y + 4 - k, summit.x + L * .4, summit.y + 5 + k, summit.x + 2, summit.y + 4); ctx.fill();
    }
    if (reduce || season !== "winter") return;
    muzzles.forEach((m, i) => {
      const u = (now / 3200 + i * 0.45) % 1; if (u > 0.6) return;
      const q = u / 0.6; ctx.fillStyle = isDark() ? `rgba(225,236,252,${0.4 * (1 - q)})` : `rgba(140,165,198,${0.4 * (1 - q)})`;
      for (let j = 0; j < 3; j++) { ctx.beginPath(); ctx.arc(m.x + m.dir * m.s * (4 + q * 26 + j * 7), m.y - m.s * (q * 10 + j * 3), m.s * (4 + q * 10) * (1 - j * 0.2), 0, 7); ctx.fill(); }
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
  function drawFlakes(t) {
    for (const f of flakes) {
      const x = f.x + Math.sin(t / 1000 + f.sway) * 12;
      ctx.save(); ctx.translate(x, f.y);
      if (season === "winter") {
        ctx.fillStyle = "rgba(255,255,255,0.95)"; ctx.strokeStyle = "rgba(120,150,170,0.35)"; ctx.lineWidth = 0.6;
        ctx.beginPath(); ctx.arc(0, 0, f.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      } else {
        ctx.rotate(f.rot + t / 900); ctx.fillStyle = f.c;
        ctx.beginPath(); ctx.ellipse(0, 0, f.r, f.r * 0.5, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
  }

  function draw(now = performance.now()) {
    ctx.clearRect(0, 0, W, H);
    // ground (with snow in winter)
    ctx.fillStyle = col("--rule"); ctx.fillRect(0, H - 2, W, 2);
    if (scene) ctx.drawImage(scene, 0, 0, W, H);
    alive(now);
    let growing = false;
    for (const t of native.filter((n, i) => W >= 700 || i === 0 || i === 5).concat(trees)) {
      const g = !t.born || reduce ? 1 : Math.min(1, (now - t.born) / 900);
      if (g < 1) growing = true;
      tree(t, 1 - Math.pow(1 - g, 3));
    }
    if (season === "winter") { ctx.fillStyle = "#ffffff"; ctx.globalAlpha = 0.9; ctx.fillRect(0, H - 5, W, 4); ctx.globalAlpha = 1; }
    drawFlakes(now);
    countEl.textContent = trees.length ? `You've planted ${trees.length} tree${trees.length === 1 ? "" : "s"}.` : "";
    clearBtn.hidden = !trees.length;
    return growing;
  }

  function tick(now) {
    raf = 0;
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      f.y += f.v * dt;
      if (f.y > H - 4) flakes[i] = newFlake(false);
    }
    const growing = draw(now);
    if ((visible && flakes.length) || growing) raf = requestAnimationFrame(tick);
  }
  function run() { if (!raf && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(tick); } }

  grove.addEventListener("click", (e) => {
    const r = canvas.getBoundingClientRect();
    trees.push({ x: (e.clientX - r.left) / r.width, h: 0.35 + Math.random() * 0.45, k: Math.random() < 0.6 ? 1 : 0, born: performance.now() });
    if (trees.length > 120) trees.shift();
    run();
  });
  clearBtn.addEventListener("click", (e) => { e.stopPropagation(); trees = []; draw(); });
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) run(); }).observe(grove);
  document.addEventListener("visibilitychange", run);
  addEventListener("themechange", () => { makeScene(); draw(); });
  if (document.fonts) document.fonts.ready.then(() => { makeScene(); draw(); });
  addEventListener("resize", size);
  size();
})();
