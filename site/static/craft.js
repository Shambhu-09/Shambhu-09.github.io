// Real aircraft for the scan scenes: a DJI Mavic 3 and a Piper Navajo, cut out of photographs
// (credited in the footer). The propellers are soft spinning blurs drawn over the still photo.
window.Craft = (() => {
  const base = (window.SITE_BASE || "") + "/images/scene/", waiting = [];
  const load = (name) => { const i = new Image(); i.decoding = "async"; i.onload = () => waiting.forEach((f) => f()); i.src = base + name + ".webp"; return i; };
  const drone = load("drone"), plane = load("survey-plane");
  const DW = 874, SENSOR = [400, 196];                                   // the drone photo's own pixels
  const FRONT = [[46, 97, 180, 20, 1], [810, 72, 185, 21, -1]], BACK = [[328, 186, 165, 15, -1], [837, 181, 165, 15, 1]];
  const PL = { w: 913, h: 424, sensor: [0.56, 0.69] };
  const ok = (i) => i.complete && i.naturalWidth > 0;

  let disc = null;                                                       // one propeller seen from above, blurred by its spin
  function blur() {
    if (disc) return disc;
    const n = 160, c = document.createElement("canvas"); c.width = c.height = n;
    const x = c.getContext("2d"), d = x.createImageData(n, n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n * 2 - 1, v = (j + 0.5) / n * 2 - 1, r = Math.hypot(u, v), k = (j * n + i) * 4;
      const edge = Math.max(0, Math.min(1, (1 - r) / 0.08)), blade = Math.pow(Math.abs(Math.cos(Math.atan2(v, u))), 10);
      d.data[k] = 196; d.data[k + 1] = 210; d.data[k + 2] = 222; d.data[k + 3] = 255 * edge * (0.16 + 0.42 * blade) * (0.6 + 0.4 * r);
    }
    x.putImageData(d, 0, 0); return (disc = c);
  }
  function rotors(ctx, list, k, now) {
    for (const [hx, hy, rx, ry, s] of list) {
      ctx.save(); ctx.translate((hx - SENSOR[0]) * k, (hy - SENSOR[1]) * k); ctx.scale(rx * k, ry * k); ctx.rotate(s * now * 0.021 + hx);
      ctx.drawImage(blur(), -1, -1, 2, 2); ctx.restore();
    }
  }
  return {
    onload(f) { waiting.push(f); },
    // (x, y) is the sensor under the drone's nose, where the laser leaves
    drone(ctx, x, y, width, tilt, now) {
      if (!ok(drone)) return;
      const k = width / DW;
      ctx.save(); ctx.translate(x, y); ctx.rotate(tilt);
      rotors(ctx, BACK, k, now);
      ctx.drawImage(drone, -SENSOR[0] * k, -SENSOR[1] * k, width, width * drone.naturalHeight / drone.naturalWidth);
      rotors(ctx, FRONT, k, now);
      ctx.restore();
    },
    // face runs from -1 (flying left) to 1 (flying right), so a turn looks like a turn
    plane(ctx, x, y, width, face, pitch) {
      if (!ok(plane)) return;
      const h = width * PL.h / PL.w, f = Math.abs(face) < 0.12 ? 0.12 * (face < 0 ? -1 : 1) : face;
      ctx.save(); ctx.translate(x, y); ctx.scale(f, 1); ctx.rotate(pitch);
      ctx.drawImage(plane, -PL.sensor[0] * width, -PL.sensor[1] * h, width, h);
      ctx.restore();
    },
  };
})();
