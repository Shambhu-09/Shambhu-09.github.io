/* A simulated forest plot as a 3-D point cloud: drag to turn it, colour it, slice it, scan it again.
   Plain WebGL, no library. Everything is generated in the visitor's browser. */
(function () {
  var box = document.getElementById("cloud"); if (!box) return;
  var cv = box.querySelector("canvas.cloud-gl"), ov = box.querySelector("canvas.cloud-top");
  var gl = cv.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
  if (!gl) { document.getElementById("cloud-wrap").classList.add("no-gl"); return; }
  var calm = matchMedia("(prefers-reduced-motion: reduce)").matches, small = innerWidth < 720;
  var R = small ? 18 : 28, RY = small ? 16 : 15, WIDE = small ? 1.2 : 1.95, NEAR = small ? 44 : 37, TOP = 24, seed = 11;   /* plot half-length and half-width in metres */
  function rnd() { seed = (seed + 0x6D2B79F5) | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
  function gau() { return (rnd() + rnd() + rnd() + rnd() - 2) * 1.0; }
  function land(x, y) { return .55 * Math.sin(x * .16) + .45 * Math.cos(y * .19 + 1); }
  function hsv(h, s, v) { function f(n) { var k = (n + h * 6) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); } return [f(5), f(3), f(1)]; }

  var trees = [], P = [], T = [], N = [];
  function put(x, y, z, t, c) {
    var q = .75 + rnd() * .4; P.push(x, y, z);
    T.push(Math.min(255, t.c[0] * 255 * q), Math.min(255, t.c[1] * 255 * q), Math.min(255, t.c[2] * 255 * q), t.id);
    N.push(Math.min(255, c[0] * q), Math.min(255, c[1] * q), Math.min(255, c[2] * q), 255);
  }
  function build() {
    var want = small ? 38 : 66, per = small ? 2300 : 3400, guard = 0;
    while (trees.length < want && guard++ < 6000) {
      var a = rnd() * 6.283, r = Math.sqrt(rnd()), x = (R - 2) * r * Math.cos(a), y = (RY - 1.5) * r * Math.sin(a);
      if (trees.every(function (o) { return (o.x - x) * (o.x - x) + (o.y - y) * (o.y - y) > 8.2; })) trees.push({ x: x, y: y });
    }
    trees.forEach(function (t, i) {
      t.id = i + 1; t.con = rnd() < .62; t.h = t.con ? 11 + rnd() * 11 : 11 + rnd() * 7.5;
      t.c = hsv((i * .381966) % 1, .86, 1); t.g = land(t.x, t.y);
      var k, n, m, a, u, z, L, s, x, y, big = per * (.5 + t.h / 26), green = t.con ? [52 + rnd() * 26, 118 + rnd() * 34, 84 + rnd() * 16] : [128 + rnd() * 60, 166 + rnd() * 30, 62 + rnd() * 20], bark = [150, 116, 84];
      for (k = 0; k < big * .045; k++) { a = rnd() * 6.283; z = rnd() * t.h * .8; s = .16 * (1 - z / t.h); put(t.x + s * Math.cos(a), t.y + s * Math.sin(a), t.g + z, t, bark); }
      if (t.con) {                                             // whorls of drooping branches
        var base = t.h * (.14 + rnd() * .16), RR = t.h * (.13 + rnd() * .045), wh = Math.round((t.h - base) / .55);
        for (k = 0; k < wh; k++) {
          u = k / wh; var z0 = base + (t.h - base) * u, full = RR * Math.pow(1 - u, .82) + .1, br = 5 + (rnd() * 3 | 0), off = rnd() * 6.283;
          for (n = 0; n < br; n++) {
            a = off + n * 6.283 / br + gau() * .25; L = full * (.62 + rnd() * .55); m = big / (wh * br) * (.35 + 1.5 * (1 - u));
            for (var q = 0; q < m; q++) { s = Math.pow(rnd(), .6) * L; var w = .10 + .16 * s; x = s * Math.cos(a) + gau() * w; y = s * Math.sin(a) + gau() * w; z = z0 - s * .30 + s * s * .035 + gau() * .13; put(t.x + x, t.y + y, t.g + Math.min(z, t.h), t, green); }
          }
        }
      } else {                                                 // rounded crown made of leaf clumps
        var bz = t.h * (.34 + rnd() * .12), cz = (bz + t.h) / 2, hz = (t.h - bz) / 2, cr = t.h * (.15 + rnd() * .06), cl = 34;
        for (k = 0; k < cl; k++) {
          a = rnd() * 6.283; var v = rnd() * 2 - .9; v = Math.min(1, v); var e = Math.sqrt(1 - v * v) * (.55 + rnd() * .45), kx = cr * e * Math.cos(a), ky = cr * e * Math.sin(a), kz = cz + hz * v * .86, rr = .55 + rnd() * .6;
          for (n = 0; n < big / cl * .9; n++) { var g1 = gau(), g2 = gau(), g3 = gau(), d = Math.hypot(g1, g2, g3) + .01, f = rr * (.6 + .5 * rnd()) / d; put(t.x + kx + g1 * f, t.y + ky + g2 * f, t.g + Math.min(t.h, kz + g3 * f * .72), t, green); }
          for (n = 0; n < big / cl * .1; n++) { s = rnd(); put(t.x + kx * s + gau() * .05, t.y + ky * s + gau() * .05, t.g + bz * .9 + (kz - bz * .9) * s, t, bark); }
        }
      }
    });
    var gr = { id: 0, c: [.36, .42, .40] }, ng = small ? 14000 : 40000;
    for (var i = 0; i < ng; i++) { var A = rnd() * 6.283, Q = Math.sqrt(rnd()), X = R * Q * Math.cos(A), Y = RY * Q * Math.sin(A); put(X, Y, land(X, Y) + gau() * .07, gr, rnd() < .3 ? [112, 128, 70] : [146, 118, 86]); }
  }

  /* the panel beside the forest: echoes by height, and tree sizes, for the part that is scanned and inside the slice */
  var NX = 2 * R, NZ = 46, bins = null, full = 1, pane = document.getElementById("cs-profile"), shown = "";
  function $(i) { return document.getElementById(i); }
  function tally() {
    bins = new Uint32Array(NX * (RY + 3) * NZ); var sum = new Float64Array(NZ);
    for (var i = 0; i < P.length / 3; i++) { var id = T[i * 4 + 3]; if (!id) continue; var z = Math.floor((P[i * 3 + 2] - trees[id - 1].g) * 2); if (z < 0 || z >= NZ) continue; var x = Math.max(0, Math.min(NX - 1, Math.floor(P[i * 3] + R))), y = Math.min(RY + 2, Math.floor(Math.abs(P[i * 3 + 1]))); bins[(x * (RY + 3) + y) * NZ + z]++; sum[z]++; }
    full = Math.max.apply(null, sum);
  }
  var ramp = [[13, 26, 158], [0, 115, 255], [0, 224, 219], [133, 250, 87], [255, 230, 13], [255, 92, 0], [209, 8, 8]];
  function tint(h) { h = Math.max(0, Math.min(5.999, h * 6)); var a = ramp[h | 0], b = ramp[(h | 0) + 1], f = h % 1; return "rgb(" + a.map(function (v, i) { return Math.round(v + (b[i] - v) * f); }).join() + ")"; }
  function side() {
    if (!pane || !pane.clientWidth) return;
    var key = [Math.round(sweep * 2), Math.round(sl * 2), pick, pane.clientWidth, pane.clientHeight].join(); if (key === shown) return; shown = key;
    var t = trees.filter(function (o) { return o.x <= sweep && Math.abs(o.y) <= sl; }), hs = t.map(function (o) { return o.h; }), p = trees[pick - 1];
    $("cs-n").textContent = t.length; $("cs-max").textContent = hs.length ? Math.max.apply(null, hs).toFixed(1) + " m" : "–"; $("cs-mean").textContent = hs.length ? (hs.reduce(function (a, b) { return a + b; }, 0) / hs.length).toFixed(1) + " m" : "–";
    $("cs-pick").textContent = p ? tr("Tree") + " " + p.id + ": " + (p.con ? tr("conifer") : tr("broadleaf")) + ", " + p.h.toFixed(1) + " " + tr("m tall") : tr("Tap any tree to see its height.");
    var d = Math.min(2, devicePixelRatio || 1), w0 = pane.clientWidth, h0 = pane.clientHeight, c = pane.getContext("2d"), i, x, y, z; pane.width = w0 * d; pane.height = h0 * d; c.setTransform(d, 0, 0, d, 0, 0);
    var sum = new Float64Array(NZ), mx = Math.min(NX, Math.ceil(sweep + R)), my = Math.min(RY + 3, Math.ceil(sl)); for (x = 0; x < mx; x++) for (y = 0; y < my; y++) for (z = 0; z < NZ; z++) sum[z] += bins[(x * (RY + 3) + y) * NZ + z];
    var peak = sl < RY ? Math.max.apply(null, sum) || 1 : full, left = 44, foot = 8, top = 8, ph = h0 - foot - top, bh = ph / NZ;
    c.font = '500 13px "Bricolage Grotesque",sans-serif'; c.textBaseline = "middle"; c.textAlign = "right";
    for (i = 0; i <= 20; i += 5) { y = h0 - foot - i * 2 * bh; c.fillStyle = "rgba(235,243,253,.14)"; c.fillRect(left, y, w0 - left, 1); c.fillStyle = "rgba(235,243,253,.82)"; c.fillText(i + " m", left - 8, y); }
    for (z = 0; z < NZ; z++) { var L = sum[z] / peak * (w0 - left - 4); if (L < .5) continue; y = h0 - foot - (z + 1) * bh; c.fillStyle = tint((z / 2 + .85) / 20); c.fillRect(left, y + .5, L, Math.max(1, bh - 1)); }
    if (p) { y = h0 - foot - p.h * 2 * bh; c.strokeStyle = "#f2be55"; c.lineWidth = 2; c.beginPath(); c.moveTo(left, y); c.lineTo(w0, y); c.stroke(); }
  }

  var prog, loc = {}, count = 0;
  function sh(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; }
  function setup() {
    build(); count = P.length / 3; tally();
    prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, "attribute vec3 p;attribute vec4 t;attribute vec4 n;uniform mat4 m;uniform vec3 w;uniform float ps,sw,sl,pick;varying vec3 c;" +
      "vec3 jet(float h){vec3 a=vec3(.05,.10,.62),b=vec3(0.,.45,1.),d=vec3(0.,.88,.86),e=vec3(.52,.98,.34),f=vec3(1.,.90,.05),g=vec3(1.,.36,0.),k=vec3(.82,.03,.03);" +
      "h*=6.;if(h<1.)return mix(a,b,h);if(h<2.)return mix(b,d,h-1.);if(h<3.)return mix(d,e,h-2.);if(h<4.)return mix(e,f,h-3.);if(h<5.)return mix(f,g,h-4.);return mix(g,k,min(h-5.,1.));}" +
      "void main(){gl_Position=m*vec4(p,1.);float d=gl_Position.w;gl_PointSize=clamp(ps/d,1.,7.);" +
      "c=jet(clamp((p.z+.6)/20.,0.,1.))*w.x+t.rgb*w.y+min(n.rgb*1.35+.03,1.)*w.z;c*=clamp(1.5-d/74.,.45,1.12);" +
      "float id=floor(t.a*255.+.5);if(pick>.5){if(abs(id-pick)>.5)c*=.26;else{c=min(c*1.2+.06,1.);gl_Position.z=-gl_Position.w*.98;}}" +
      "float s=sw-p.x;if(s<0.){c=vec3(.10,.17,.28)*clamp(1.7-d/60.,.5,1.2)*(.55+p.z*.035);gl_PointSize*=.8;}else c=mix(vec3(1.,.96,.78),c,clamp(s/1.6,0.,1.));" +
      "if(abs(p.y)>sl)gl_Position=vec4(9.,9.,9.,1.);}"));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, "precision mediump float;varying vec3 c;void main(){vec2 q=gl_PointCoord-.5;if(dot(q,q)>.25)discard;gl_FragColor=vec4(c,1.);}"));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { document.getElementById("cloud-wrap").classList.add("no-gl"); return false; }
    gl.useProgram(prog);
    [["p", new Float32Array(P), 3, gl.FLOAT, false], ["t", new Uint8Array(T), 4, gl.UNSIGNED_BYTE, true], ["n", new Uint8Array(N), 4, gl.UNSIGNED_BYTE, true]].forEach(function (b) {
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, b[1], gl.STATIC_DRAW);
      var l = gl.getAttribLocation(prog, b[0]); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, b[2], b[3], b[4], 0, 0);
    });
    ["m", "w", "ps", "sw", "sl", "pick"].forEach(function (u) { loc[u] = gl.getUniformLocation(prog, u); });
    gl.enable(gl.DEPTH_TEST); gl.clearColor(.035, .062, .105, 1); P = T = N = null;
    document.getElementById("cloud-count").textContent = (Math.round(count / 1000) * 1000).toLocaleString("en-US") + " " + tr("points") + ", " + trees.length + " " + tr("trees");
    return true;
  }

  var az = small ? .6 : 1.25, turn = 1, el = .27, dist = NEAR, goal = NEAR, w = [1, 0, 0], wg = [1, 0, 0], sl = RY + 2, slg = RY + 2, sweep = R + 3, scanning = false, pick = 0, M = null, W = 0, H = 0, dpr = 1;
  var on = false, ready = false, raf = 0, last = 0, touched = 0, seen = false, frames = 0, spent = 0, cap = 2, lazy = false, ctx = ov.getContext("2d");
  function size() {
    dpr = Math.min(cap, devicePixelRatio || 1); W = box.clientWidth; H = box.clientHeight;
    [cv, ov].forEach(function (c) { c.width = W * dpr; c.height = H * dpr; }); if (ready) gl.viewport(0, 0, cv.width, cv.height);
  }
  function matrix() {
    var asp = W / H, f = 1 / Math.tan(.42), D = dist * Math.max(1, WIDE / asp), ca = Math.cos(az), sa = Math.sin(az), ce = Math.cos(el), se = Math.sin(el);
    var rx = [-sa, ca, 0], ux = [-se * ca, -se * sa, ce], bx = [ce * ca, ce * sa, se], tz = 9, n = 1, fr = 220, A = (fr + n) / (n - fr), B = 2 * fr * n / (n - fr);
    function row(v, k) { return [v[0] * k, v[1] * k, v[2] * k, -v[2] * tz * k]; }
    var r = row(rx, f / asp), u = row(ux, f), b = row(bx, 1); b[3] -= D;
    M = [r[0], u[0], b[0] * A, -b[0], r[1], u[1], b[1] * A, -b[1], r[2], u[2], b[2] * A, -b[2], r[3], u[3], b[3] * A + B, -b[3]];
  }
  function proj(x, y, z) { var q = M[3] * x + M[7] * y + M[11] * z + M[15]; return [(M[0] * x + M[4] * y + M[8] * z + M[12]) / q * W / 2 + W / 2, H / 2 - (M[1] * x + M[5] * y + M[9] * z + M[13]) / q * H / 2, q]; }
  function draw() {
    matrix(); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(loc.m, false, new Float32Array(M)); gl.uniform3fv(loc.w, w); gl.uniform1f(loc.ps, H * dpr * (small ? .155 : .125)); gl.uniform1f(loc.sw, sweep); gl.uniform1f(loc.sl, sl); gl.uniform1f(loc.pick, pick);
    gl.drawArrays(gl.POINTS, 0, count); overlay();
  }
  function overlay() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    if (scanning) {
      var c = proj(sweep, 0, TOP + 5.5), k; c[1] = Math.max(52, c[1]); ctx.lineWidth = 1;
      for (k = -10; k <= 10; k++) { var y = k * 1.7; if (sweep * sweep / R / R + y * y / RY / RY > 1) continue; var g = proj(sweep, y, land(sweep, y)); ctx.strokeStyle = "rgba(255,120,80,.34)"; ctx.beginPath(); ctx.moveTo(c[0], c[1]); ctx.lineTo(g[0], g[1]); ctx.stroke(); }
      drone(c[0], c[1], Math.max(.75, Math.min(1.25, W / 900)));
    }
    if (w[1] > .55 && !scanning) {
      ctx.font = "700 " + (small ? 10 : 12.5) + 'px "Bricolage Grotesque",sans-serif'; ctx.textAlign = "center"; ctx.lineWidth = 3; ctx.lineJoin = "round"; ctx.globalAlpha = (w[1] - .55) / .45;
      var put2 = []; trees.map(function (t) { return [t, proj(t.x, t.y, t.g + t.h + .7)]; }).sort(function (a, b) { return a[1][2] - b[1][2]; }).forEach(function (o) { var t = o[0], q = o[1]; if (Math.abs(t.y) > sl || (pick && pick !== t.id) || put2.some(function (u) { return Math.abs(u[0] - q[0]) < (small ? 17 : 22) && Math.abs(u[1] - q[1]) < (small ? 13 : 16); })) return; put2.push(q); ctx.strokeStyle = "rgba(6,12,24,.85)"; ctx.strokeText(t.id, q[0], q[1]); ctx.fillStyle = "#fff"; ctx.fillText(t.id, q[0], q[1]); });
      ctx.globalAlpha = 1;
    }
    if (pick) {
      var t = trees[pick - 1], q = proj(t.x, t.y, t.g + t.h + 1.6), s = tr("Tree") + " " + t.id + "  ·  " + t.h.toFixed(1) + " " + tr("m tall"); ctx.font = '600 14px "Bricolage Grotesque",sans-serif'; ctx.textAlign = "center";
      var l = ctx.measureText(s).width / 2 + 12, X = Math.max(l + 6, Math.min(W - l - 6, q[0])), Y = Math.max(28, q[1] - 12); ctx.fillStyle = "#f2be55"; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(X - l, Y - 19, l * 2, 27, 14); else ctx.rect(X - l, Y - 19, l * 2, 27); ctx.fill(); ctx.fillStyle = "#10203a"; ctx.fillText(s, X, Y);
    }
  }
  function drone(x, y, k) { if (window.Craft) window.Craft.drone(ctx, x, y, 150 * k, 0, performance.now()); }
  function ease(a, b, k) { return Math.abs(b - a) < .0008 ? b : a + (b - a) * k; }
  function tick(now) {
    raf = 0; if (!on || document.hidden) return;
    var gap = (now - last) / 1000 || .016, dt = Math.min(.05, gap); last = now;
    if (gap < 1.5 && ++frames > 4) { spent += gap; if (frames === 24) { if (spent / 20 > .045) { if (cap > 1) { cap = 1; size(); } else lazy = true; } if (!lazy) { frames = 4; spent = 0; } } }  /* slow device: fewer pixels, then no idle turning */
    var k = calm ? 1 : 1 - Math.exp(-dt * 6);
    if (!calm && !lazy && !(window.Motion && Motion.paused) && now - touched > 2500 && !pick) { if (small) az += dt * .09; else { if (az > 1.95) turn = -1; else if (az < 1.2) turn = 1; az += turn * dt * .05; } }   /* a slow sway keeps the long side in view */
    for (var i = 0; i < 3; i++) w[i] = ease(w[i], wg[i], k);
    sl = ease(sl, slg, k); dist = ease(dist, goal, k);
    if (scanning) { sweep += Math.min(.25, gap) * 10.5; if (sweep > R + 3) { sweep = R + 3; scanning = false; } }
    draw(); side(); if (!calm) go();
  }
  function go() { if (!raf && on && ready) raf = requestAnimationFrame(tick); }
  function scan() { if (calm) return; sweep = -R - .5; scanning = true; pick = 0; go(); }

  var drag = null, moved = 0;
  box.addEventListener("pointerdown", function (e) { drag = [e.clientX, e.clientY]; moved = 0; });
  addEventListener("pointermove", function (e) { if (!drag) return; var dx = e.clientX - drag[0], dy = e.clientY - drag[1]; moved += Math.abs(dx) + Math.abs(dy); if (moved < 4) return; az -= dx * .0065; el = Math.max(.04, Math.min(1.45, el + dy * .005)); drag = [e.clientX, e.clientY]; touched = performance.now(); box.classList.add("is-drag"); go(); });
  function up(e) { if (drag && moved < 5 && e.type === "pointerup" && M) tap(e); drag = null; box.classList.remove("is-drag"); }
  addEventListener("pointerup", up); addEventListener("pointercancel", up);
  function tap(e) {
    var r = box.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, best = 0, bd = 1e9;
    trees.forEach(function (t) { if (Math.abs(t.y) > sl) return; [.95, .75, .55].forEach(function (f) { var q = proj(t.x, t.y, t.g + t.h * f), d = Math.hypot(q[0] - x, q[1] - y) + q[2] * 1.3; if (Math.hypot(q[0] - x, q[1] - y) < 42 && d < bd) { bd = d; best = t.id; } }); });
    pick = best === pick ? 0 : best; touched = performance.now(); go();
  }
  box.addEventListener("keydown", function (e) {
    var k = e.key; if (k === "ArrowLeft") az += .12; else if (k === "ArrowRight") az -= .12; else if (k === "ArrowUp") el = Math.min(1.45, el + .08); else if (k === "ArrowDown") el = Math.max(.04, el - .08); else if (k === "Escape") pick = 0; else return;
    e.preventDefault(); touched = performance.now(); go();
  });
  var modes = document.querySelectorAll("[data-cloud]");
  modes.forEach(function (b) { b.addEventListener("click", function () { wg = { height: [1, 0, 0], trees: [0, 1, 0], natural: [0, 0, 1] }[b.dataset.cloud]; modes.forEach(function (o) { o.setAttribute("aria-pressed", o === b); }); go(); }); });
  var slice = document.getElementById("cloud-slice"); slice.max = RY; slice.value = RY; var out = document.getElementById("cloud-slice-out");
  slice.addEventListener("input", function () { var v = +slice.value; slg = v >= RY ? RY + 2 : v; goal = v >= RY ? NEAR : NEAR * .84; out.textContent = v >= RY ? tr("Whole plot") : v * 2 + " " + tr("m thick"); pick = 0; if (v < RY && !drag) { var t = Math.round((az - 1.5708) / Math.PI) * Math.PI + 1.5708; az = t; el = Math.min(el, .14); touched = performance.now() + 6000; } go(); });
  document.querySelectorAll("[data-zoom3d]").forEach(function (b) { b.addEventListener("click", function () { goal = Math.max(18, Math.min(60, goal * (b.dataset.zoom3d === "in" ? .82 : 1.2))); go(); }); });
  var again = document.getElementById("cloud-scan"); again.addEventListener("click", scan); if (calm) again.hidden = true;

  cv.addEventListener("webglcontextlost", function (e) { e.preventDefault(); on = false; document.getElementById("cloud-wrap").classList.add("no-gl"); });
  addEventListener("resize", function () { if (box.clientWidth !== W || box.clientHeight !== H) { size(); go(); } });
  document.addEventListener("visibilitychange", go);
  new IntersectionObserver(function (es) {
    on = es[0].isIntersecting; if (!on) return;
    if (!ready) { size(); if (!setup()) return; ready = true; gl.viewport(0, 0, cv.width, cv.height); if (!calm) sweep = -R - .5; if (seen) scan(); }
    go();
  }, { rootMargin: "300px" }).observe(box);
  var first = new IntersectionObserver(function (es) { if (es[0].isIntersecting) { first.disconnect(); seen = true; if (ready) scan(); } }, { threshold: .45 }); first.observe(box);
})();
