// A small twin-propeller plane heard from far below, made in the browser (no recording): two engines a little out of step,
// so the sound slowly swells and falls, with soft wind around them. Returns { out, set(level 0 to 1, left-right, pitch) }.
window.PlaneSound = (ac) => {
  const now = () => ac.currentTime, node = (n, o) => Object.assign(n, o), gain = (v) => { const g = ac.createGain(); g.gain.value = v; return g; };
  const out = gain(0), pan = ac.createStereoPanner ? ac.createStereoPanner() : gain(1), far = node(ac.createBiquadFilter(), { type: "lowpass" }), thin = node(ac.createBiquadFilter(), { type: "highpass" });
  far.frequency.value = 780; far.Q.value = 0.3; thin.frequency.value = 70; far.connect(thin); thin.connect(pan); pan.connect(out);
  const n = 18, re = new Float32Array(n), im = new Float32Array(n); for (let k = 1; k < n; k++) { const a = Math.pow(k, -0.75) * (k % 3 ? 0.72 : 1); re[k] = a * Math.cos(k * k * 1.7); im[k] = a * Math.sin(k * k * 1.7); }
  const wave = ac.createPeriodicWave(re, im), engines = [];
  for (const [f, v] of [[92, 0.5], [93.1, 0.5], [46.1, 0.22], [184.9, 0.12]]) { const o = ac.createOscillator(), g = gain(v); o.setPeriodicWave(wave); o.frequency.value = f; o.connect(g); g.connect(far); o.start(); engines.push([o, f]); }
  const slow = ac.createOscillator(), depth = gain(7); slow.frequency.value = 0.31; slow.connect(depth); engines.forEach(([o]) => depth.connect(o.detune)); slow.start();
  const len = ac.sampleRate * 5, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0); let b0 = 0, b1 = 0;
  for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = 0.985 * b0 + 0.12 * w; b1 = 0.8 * b1 + 0.2 * w; d[i] = b0 + b1 * 0.5; }
  for (let i = 0, m = ac.sampleRate / 2; i < m; i++) d[i] = d[i] * (i / m) + d[len - m + i] * (1 - i / m);      // the loop has no seam
  const wind = ac.createBufferSource(), air = gain(0.32); wind.buffer = buf; wind.loop = true; wind.loopEnd = 4.5; wind.connect(air); air.connect(far); wind.start();
  return { out, set(level, side, pitch) {
    out.gain.setTargetAtTime(0.12 * level, now(), 0.35); if (pan.pan) pan.pan.setTargetAtTime(side, now(), 0.3);
    engines.forEach(([o, f]) => o.frequency.setTargetAtTime(f * pitch, now(), 0.4)); far.frequency.setTargetAtTime(480 + 420 * level, now(), 0.5);
  } };
};
