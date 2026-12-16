// Visitor globe (home page) and the full visitors page.
// Data comes from the visitor counter (see visitors-counter/worker.js);
// the map itself uses d3-geo + the world outline stored on this site.
(() => {
  const API = (window.VISITORS_API || "").replace(/\/$/, "");
  const base = window.SITE_BASE || "";
  const homeBox = document.getElementById("visitors-home");
  const page = document.getElementById("visitors-page");
  if (!API || (!homeBox && !page) || !window.d3 || !window.topojson) return;

  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fmt = new Intl.NumberFormat("en-US");
  let names;
  try { names = new Intl.DisplayNames(["en"], { type: "region" }); } catch (e) { names = null; }
  const country = (cc) => { try { return (names && names.of(cc)) || cc; } catch (e) { return cc; } };
  const niceDay = (d) => d ? new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "";
  const world = fetch(base + "/assets/geo/countries-110m.json").then((r) => r.json());
  const getJSON = (path) => fetch(API + path).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });

  // ------------------------------------------------------------------ globe
  // The land is drawn as a point cloud, the way a laser scanner would see it, and a
  // scan line sweeps across it. Every gold light is a place with visitors; lines of
  // light travel from there to the home beacon (Orono, Maine).
  const RAD = Math.PI / 180, TAU = 2 * Math.PI;
  const HOME = { lat: 44.88, lon: -68.67, label: "Orono, Maine" };
  const dots = fetch(base + "/assets/geo/land-dots.json").then((r) => r.json());
  const vec = (lon, lat) => [Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD) * Math.cos(lon * RAD)];
  const homeV = vec(HOME.lon, HOME.lat);

  function glowSprite(rgb) {
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, `rgba(${rgb},.95)`); g.addColorStop(.25, `rgba(${rgb},.45)`); g.addColorStop(1, `rgba(${rgb},0)`);
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    return c;
  }
  // a raised curve between two places, as points in space
  function arcBetween(a, b) {
    const dot = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])), d = Math.acos(dot);
    if (d < 0.05 || d > 3.1) return null;
    const n = Math.max(10, Math.round(d * 26)), lift = 0.04 + 0.19 * d / Math.PI, s = Math.sin(d), pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, p = Math.sin((1 - t) * d) / s, q = Math.sin(t * d) / s, h = 1 + lift * Math.sin(Math.PI * t);
      pts.push([(a[0] * p + b[0] * q) * h, (a[1] * p + b[1] * q) * h, (a[2] * p + b[2] * q) * h]);
    }
    return { pts, d };
  }

  class Globe {
    constructor(canvas, opts = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.opts = opts;
      this.points = [];
      this.arcs = [];
      this.rot = [opts.lon != null ? -opts.lon : 62, -24];
      this.spin = reduce ? 0 : (opts.speed || 4);   // degrees per second
      this.visible = true;
      this.dragging = false;
      this.resumeAt = 0;
      this.gold = glowSprite("255,196,84");
      this.cyan = glowSprite("126,232,255");
      this.proj = d3.geoOrthographic().clipAngle(90).precision(0.4);
      this.path = d3.geoPath(this.proj, this.ctx);
      this.resize();
      new ResizeObserver(() => { this.resize(); this.draw(); }).observe(canvas);
      new IntersectionObserver((seen) => { const e = seen[seen.length - 1]; this.visible = e.isIntersecting; this.kick(); }).observe(canvas);
      document.addEventListener("visibilitychange", () => this.kick());
      this.bindPointer();
      Promise.all([world, dots]).then(([w, d]) => {
        this.borders = topojson.mesh(w, w.objects.countries, (a, b) => a !== b);
        const n = d.length / 2, v = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) v.set(vec(d[2 * i] / 10, d[2 * i + 1] / 10), i * 3);
        this.land = v;
        this.draw();
        this.kick();
      });
    }
    resize() {
      const r = this.canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.w = r.width; this.h = r.height;
      this.canvas.width = Math.round(r.width * dpr);
      this.canvas.height = Math.round(r.height * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.radius = (Math.min(r.width, r.height) / 2) * 0.83;   // leaves room for the glow and the arcs
      this.proj.translate([r.width / 2, r.height / 2]).scale(this.radius);
    }
    setPoints(points) {
      this.points = (points || []).map((p) => Object.assign({}, p, { v: vec(p.lon, p.lat) }));
      this.max = Math.max(1, ...this.points.map((p) => p.n));
      this.arcs = [];
      for (const p of this.points.slice().sort((a, b) => b.n - a.n)) {
        if (this.arcs.length >= 46) break;
        const a = arcBetween(p.v, homeV);
        if (a) { a.phase = (this.arcs.length * 0.618) % 1; this.arcs.push(a); }
      }
      if (!this.turned && this.points.length) {        // start facing where most visitors are
        let x = 0, y = 0;
        for (const p of this.points) { const k = Math.sqrt(p.n); x += k * Math.cos(p.lon * RAD); y += k * Math.sin(p.lon * RAD); }
        this.rot[0] = -Math.atan2(y, x) / RAD;
        this.turned = true;
      }
      this.draw();
    }
    radiusOf(p) { return (1.9 + 5.2 * Math.sqrt(p.n / this.max)) * Math.max(0.65, Math.min(1.15, this.radius / 260)); }
    kick() {
      if (!this.heard) { this.heard = true; addEventListener("motionchange", () => this.kick()); }
      if (this.raf || !this.visible || document.hidden) return;
      let last = performance.now();
      const step = (t) => {
        this.raf = 0;
        const dt = Math.min(0.1, (t - last) / 1000); last = t;
        const moving = this.spin && !(window.Motion && Motion.paused) && !this.dragging && t > this.resumeAt;
        if (moving) this.rot[0] = (this.rot[0] + this.spin * dt) % 360;
        this.t = t / 1000;
        this.draw();
        if (this.visible && !document.hidden && (moving || this.dragging || t <= this.resumeAt || !(reduce || (window.Motion && Motion.paused)))) this.raf = requestAnimationFrame(step);
      };
      this.raf = requestAnimationFrame(step);
    }
    // turn a place (unit vector) into view space: x right, y up, z toward the viewer
    view(v) {
      const x = v[0] * this.cl + v[2] * this.sl, z = v[2] * this.cl - v[0] * this.sl;
      return [x, v[1] * this.cp - z * this.sp, v[1] * this.sp + z * this.cp];
    }
    draw() {
      const { ctx, w, h, radius: R } = this;
      if (!w || !h) return;
      const cx = w / 2, cy = h / 2, t = this.t || 0;
      this.proj.rotate(this.rot);
      this.cl = Math.cos(this.rot[0] * RAD); this.sl = Math.sin(this.rot[0] * RAD);
      this.cp = Math.cos(-this.rot[1] * RAD); this.sp = Math.sin(-this.rot[1] * RAD);
      ctx.clearRect(0, 0, w, h);

      // atmosphere and ocean
      let g = ctx.createRadialGradient(cx, cy, R * 0.94, cx, cy, R * 1.16);
      g.addColorStop(0, "rgba(139, 212, 171,.55)"); g.addColorStop(.35, "rgba(120, 205, 157,.2)"); g.addColorStop(1, "rgba(113, 202, 152,0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R * 1.16, 0, TAU); ctx.fill();
      g = ctx.createRadialGradient(cx - R * 0.4, cy - R * 0.45, R * 0.05, cx, cy, R);
      g.addColorStop(0, "#386a4e"); g.addColorStop(.55, "#203f2d"); g.addColorStop(1, "#12251a");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fill();
      if (this.borders) {
        ctx.strokeStyle = "rgba(178, 227, 199,.2)"; ctx.lineWidth = 0.7; ctx.beginPath(); this.path(this.borders); ctx.stroke();
      }

      // land as laser returns, brightest just behind the sweeping scan line
      const scan = reduce ? 9 : ((t * 0.3) % 2.9) - 1.2;
      if (this.land) {
        const L = this.land, s = Math.max(1.1, R / 165), shade = [[], [], [], []], lit = [[], [], []];
        const { cl, sl, cp, sp } = this;
        for (let i = 0; i < L.length; i += 3) {
          const a = L[i], b = L[i + 1], c = L[i + 2];
          const z0 = c * cl - a * sl, z = b * sp + z0 * cp;
          if (z < 0.04) continue;
          const x = a * cl + c * sl, y = b * cp - z0 * sp;
          const back = scan - x;
          const list = back > 0 && back < 0.3 ? lit[back < 0.035 ? 0 : back < 0.13 ? 1 : 2] : shade[z > 0.72 ? 3 : z > 0.45 ? 2 : z > 0.2 ? 1 : 0];
          list.push(cx + x * R, cy - y * R);
        }
        const put = (list, color, size) => { ctx.fillStyle = color; for (let i = 0; i < list.length; i += 2) ctx.fillRect(list[i] - size / 2, list[i + 1] - size / 2, size, size); };
        put(shade[0], "#589472", s * 0.9); put(shade[1], "#73b890", s * 1.1); put(shade[2], "#8dcea9", s * 1.25); put(shade[3], "#aadfc1", s * 1.4);
        put(lit[2], "#d9e0c5", s * 1.4); put(lit[1], "#c9f8f8", s * 1.5); put(lit[0], "#ffffff", s * 1.7);
      }

      // lines of light to the home beacon
      ctx.lineCap = "round";
      for (const a of this.arcs) {
        const P = a.pts.map((v) => { const q = this.view(v); return [cx + q[0] * R, cy - q[1] * R, q[2] > 0 || q[0] * q[0] + q[1] * q[1] > 1]; });
        ctx.strokeStyle = "rgba(255,205,110,.2)"; ctx.lineWidth = 1; ctx.beginPath();
        for (let i = 1; i < P.length; i++) if (P[i][2] && P[i - 1][2]) { ctx.moveTo(P[i - 1][0], P[i - 1][1]); ctx.lineTo(P[i][0], P[i][1]); }
        ctx.stroke();
        if (reduce) continue;
        const n = P.length - 1, head = ((t / (2.6 + a.d * 1.6) + a.phase) % 1.35) * n, tail = Math.max(4, n * 0.28);
        for (let i = Math.max(1, Math.ceil(head - tail)); i <= Math.min(n, head); i++) {
          if (!P[i][2] || !P[i - 1][2]) continue;
          ctx.strokeStyle = `rgba(255,226,160,${(0.9 * (1 - (head - i) / tail)).toFixed(3)})`; ctx.lineWidth = 1.8;
          ctx.beginPath(); ctx.moveTo(P[i - 1][0], P[i - 1][1]); ctx.lineTo(P[i][0], P[i][1]); ctx.stroke();
        }
      }

      // visitors
      this.onscreen = [];
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < this.points.length; i++) {
        const p = this.points[i], q = this.view(p.v);
        if (q[2] < 0.1) continue;                       // hide lights right at the edge
        const x = cx + q[0] * R, y = cy - q[1] * R, r = this.radiusOf(p);
        const halo = r * 3.4 * (reduce ? 1 : 1 + 0.18 * Math.sin(t * 2 + i * 1.7));
        const atHome = p.v[0] * homeV[0] + p.v[1] * homeV[1] + p.v[2] * homeV[2] > 0.9995;
        ctx.globalAlpha = atHome ? 0.25 : 0.75; ctx.drawImage(this.gold, x - halo, y - halo, halo * 2, halo * 2);
        this.onscreen.push({ p, x, y, r });
      }
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
      for (const o of this.onscreen) {
        ctx.fillStyle = o.p === this.hover ? "#ffffff" : "#ffc04d"; ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, TAU); ctx.fill();
        ctx.fillStyle = "rgba(255,250,230,.95)"; ctx.beginPath(); ctx.arc(o.x, o.y, o.r * 0.42, 0, TAU); ctx.fill();
      }

      // light from the top left, then the edge of the atmosphere
      g = ctx.createRadialGradient(cx - R * 0.45, cy - R * 0.5, 0, cx, cy, R * 1.02);
      g.addColorStop(0, "rgba(227, 232, 213,.12)"); g.addColorStop(.5, "rgba(44, 86, 62,0)"); g.addColorStop(1, "rgba(12, 27, 18,.45)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fill();
      ctx.strokeStyle = "rgba(171, 224, 194,.5)"; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.stroke();

      // home beacon
      const q = this.view(homeV);
      if (q[2] > 0.12) {
        const x = cx + q[0] * R, y = cy - q[1] * R, f = Math.max(0.7, Math.min(1.1, R / 250));
        ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = 0.7; ctx.drawImage(this.cyan, x - 18 * f, y - 18 * f, 36 * f, 36 * f); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
        for (let k = 0; k < (reduce ? 1 : 2); k++) {
          const u = reduce ? 0.5 : (t * 0.45 + k * 0.5) % 1;
          ctx.strokeStyle = `rgba(150,240,255,${(0.9 * (1 - u)).toFixed(3)})`; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(x, y, (5 + 20 * u) * f, 0, TAU); ctx.stroke();
        }
        ctx.fillStyle = "#e9fdff"; ctx.beginPath(); ctx.arc(x, y, 3.6 * f, 0, TAU); ctx.fill();
        const size = Math.round(12 + 2 * f);
        ctx.font = `600 ${size}px "Bricolage Grotesque", "Segoe UI", sans-serif`;
        const tw = ctx.measureText(HOME.label).width, bx = x + 16 * f, by = y - 30 * f;
        ctx.globalAlpha = Math.min(1, (q[2] - 0.12) * 4);
        ctx.fillStyle = "rgba(16, 32, 23,.82)"; ctx.strokeStyle = "rgba(178, 227, 199,.45)"; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.roundRect(bx, by - size * 0.5, tw + 18, size + 11, 9); ctx.fill(); ctx.stroke();
        ctx.fillStyle = "#f4f6ef"; ctx.textBaseline = "middle"; ctx.fillText(HOME.label, bx + 9, by + 6);
        ctx.globalAlpha = 1;
      }
    }
    bindPointer() {
      const c = this.canvas;
      let sx = 0, sy = 0, start = null;
      c.addEventListener("pointerdown", (e) => {
        this.dragging = true; sx = e.clientX; sy = e.clientY; start = this.rot.slice();
        c.setPointerCapture(e.pointerId); c.classList.add("grabbing"); this.kick();
      });
      c.addEventListener("pointermove", (e) => {
        if (this.dragging) {
          const k = 90 / this.radius;
          this.rot = [start[0] + (e.clientX - sx) * k, Math.max(-70, Math.min(70, start[1] - (e.clientY - sy) * k))];
          this.draw();
        } else if (this.opts.onHover) {
          const b = c.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
          let best = null, bd = 1e9;
          for (const o of this.onscreen || []) { const d = Math.hypot(o.x - x, o.y - y); if (d < o.r + 6 && d < bd) { best = o; bd = d; } }
          if ((best && best.p) !== this.hover) { this.hover = best && best.p; this.draw(); }
          this.opts.onHover(best, x, y);
        }
      });
      const end = () => { if (!this.dragging) return; this.dragging = false; this.resumeAt = performance.now() + 2500; c.classList.remove("grabbing"); this.kick(); };
      c.addEventListener("pointerup", end);
      c.addEventListener("pointercancel", end);
      c.addEventListener("pointerleave", () => { if (this.opts.onHover && this.hover) { this.hover = null; this.draw(); this.opts.onHover(null); } });
    }
  }

  // ------------------------------------------------------------- home page
  if (homeBox) {
    const globe = new Globe(document.getElementById("visit-globe"), { speed: 4 });
    getJSON("/summary").then((s) => {
      document.getElementById("v-total").textContent = fmt.format(s.total);
      document.getElementById("v-today").textContent = fmt.format(s.today);
      const extra = document.getElementById("v-extra");
      extra.textContent = s.total
        ? `from ${fmt.format(s.countries)} ${s.countries === 1 ? "country" : "countries"} since ${niceDay(s.since)}`
        : "Counting has just started.";
      document.getElementById("v-word").textContent = s.total === 1 ? "visit" : "visits";
      const top = document.getElementById("v-top"), list = (s.top || []).slice(0, 5);
      if (list.length) {
        const max = Math.max(...list.map((c) => c.n));
        top.replaceChildren(...list.map((c) => {
          const li = document.createElement("li"), name = document.createElement("span"), bar = document.createElement("i"), n = document.createElement("b");
          name.textContent = country(c.cc); n.textContent = fmt.format(c.n);
          bar.style.setProperty("--p", Math.max(4, Math.round(100 * c.n / max)) + "%");
          li.append(name, bar, n);
          return li;
        }));
        top.hidden = false;
      }
      globe.setPoints(s.points);
      homeBox.classList.add("ready");
      dispatchEvent(new CustomEvent("visitors:summary", { detail: s }));
    }).catch(() => { homeBox.hidden = true; });
  }

  // --------------------------------------------------------- visitors page
  if (page) {
    const $ = (id) => document.getElementById(id);
    const tip = $("vglobe-tip");
    const globe = new Globe($("visit-globe"), {
      speed: 3,
      onHover(o, x, y) {
        if (!o) { tip.hidden = true; return; }
        const p = o.p;
        tip.textContent = `${[p.city, p.region, country(p.cc)].filter(Boolean).join(", ")} · ${fmt.format(p.n)} ${p.n === 1 ? "visit" : "visits"}`;
        const c = $("visit-globe");
        tip.style.left = x + c.offsetLeft + "px"; tip.style.top = y + c.offsetTop + "px"; tip.hidden = false;
      },
    });
    const startIn = $("v-start"), endIn = $("v-end");
    const todayUTC = () => new Date().toISOString().slice(0, 10);

    const cell = (tr, text, cls) => { const td = document.createElement("td"); td.textContent = text; if (cls) td.className = cls; tr.append(td); return td; };
    function fillTable(tbody, rows, make, limit, moreBtn) {
      let shown = 0;
      tbody.replaceChildren();
      const more = () => {
        const next = rows.slice(shown, shown + limit);
        for (const r of next) tbody.append(make(r));
        shown += next.length;
        moreBtn.hidden = shown >= rows.length;
        moreBtn.textContent = `Show more (${fmt.format(rows.length - shown)} left)`;
      };
      moreBtn.onclick = more;
      more();
      if (!rows.length) {
        const tr = document.createElement("tr"); const td = cell(tr, "No visits in this period yet.", "empty");
        td.colSpan = 5; tbody.append(tr);
      }
    }

    function load() {
      const s = startIn.value, e = endIn.value;
      const q = new URLSearchParams();
      if (s) q.set("start", s);
      if (e) q.set("end", e);
      $("v-status").textContent = "Loading…";
      getJSON("/stats" + (q.toString() ? "?" + q : "")).then((d) => {
        $("c-today").textContent = fmt.format(d.cards.today);
        $("c-7").textContent = fmt.format(d.cards.d7);
        $("c-30").textContent = fmt.format(d.cards.d30);
        $("c-all").textContent = fmt.format(d.cards.all);
        $("v-since").textContent = d.since ? `Counting since ${niceDay(d.since)}.` : "Counting has just started.";
        const label = !s && !e ? "All dates" : s && e && s === e ? niceDay(s) : `${s ? niceDay(s) : "the start"} to ${e ? niceDay(e) : "today"}`;
        $("v-status").textContent = `${fmt.format(d.range.total)} ${d.range.total === 1 ? "visit" : "visits"} · ${label} (UTC). The globe and tables below show this period.`;
        globe.setPoints(d.points);
        const top = Math.max(1, ...d.countries.map((c) => c.n));
        fillTable($("t-countries"), d.countries, (c) => {
          const tr = document.createElement("tr");
          cell(tr, country(c.cc));
          const td = cell(tr, fmt.format(c.n), "num");
          const bar = document.createElement("i"); bar.className = "bar"; bar.style.width = Math.max(3, Math.round(90 * c.n / top)) + "px";
          td.prepend(bar);
          return tr;
        }, 15, $("m-countries"));
        fillTable($("t-cities"), d.cities, (c) => {
          const tr = document.createElement("tr");
          cell(tr, country(c.cc)); cell(tr, c.region || "–"); cell(tr, c.city || "–");
          cell(tr, fmt.format(c.n), "num"); cell(tr, c.last, "date");
          return tr;
        }, 25, $("m-cities"));
        fillTable($("t-recent"), d.recent, (r) => {
          const tr = document.createElement("tr");
          cell(tr, r.day, "date"); cell(tr, country(r.cc)); cell(tr, r.region || "–"); cell(tr, r.city || "–");
          return tr;
        }, 25, $("m-recent"));
      }).catch(() => { $("v-status").textContent = "The visitor counter could not be reached right now. Please try again later."; });
    }

    $("v-apply").onclick = load;
    $("v-todaybtn").onclick = () => { startIn.value = endIn.value = todayUTC(); load(); };
    $("v-allbtn").onclick = () => { startIn.value = endIn.value = ""; load(); };
    [startIn, endIn].forEach((i) => i.addEventListener("keydown", (ev) => { if (ev.key === "Enter") load(); }));
    load();

    const ignore = $("v-ignore");
    try { ignore.checked = localStorage.getItem("visitors-ignore") === "1"; } catch (e) { /* storage blocked */ }
    ignore.addEventListener("change", () => {
      try { ignore.checked ? localStorage.setItem("visitors-ignore", "1") : localStorage.removeItem("visitors-ignore"); } catch (e) { /* storage blocked */ }
    });
  }
})();
