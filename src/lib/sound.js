// Klackende Geräusche, live mit der Web Audio API erzeugt (keine Audiodateien nötig).

let ctx = null;
let noise = null;

function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    // Kurzer Rauschpuffer als Grundlage für das "Klack"
    noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.12), ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

/** Ein einzelner holziger Klack: gefiltertes Rauschen + kurzer tiefer "Körper". */
function clack(a, t, { freq = 1900, q = 1.4, decay = 0.045, gain = 0.55, body = 190 } = {}) {
  const src = a.createBufferSource();
  src.buffer = noise;
  const bp = a.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = freq;
  bp.Q.value = q;
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  src.connect(bp).connect(g).connect(a.destination);
  src.start(t);
  src.stop(t + decay + 0.02);

  // Tiefer Holzkörper
  const osc = a.createOscillator();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(body * 1.4, t);
  osc.frequency.exponentialRampToValueAtTime(body, t + 0.04);
  const og = a.createGain();
  og.gain.setValueAtTime(0.0001, t);
  og.gain.exponentialRampToValueAtTime(gain * 0.5, t + 0.003);
  og.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
  osc.connect(og).connect(a.destination);
  osc.start(t);
  osc.stop(t + 0.09);
}

/**
 * Zwei harte Kugeln, die sich berühren (wie Golfbälle): ein extrem kurzer, heller Anschlag
 * plus ein kurzes, glasiges "Klingen" aus zwei hohen Eigenfrequenzen – ohne tiefen Holzkörper.
 */
function ballTick(a, t, gain = 0.8) {
  const jitter = 1 + (Math.random() - 0.5) * 0.08; // jedes Klicken klingt minimal anders
  // Anschlag: sehr kurzes, hochpassgefiltertes Rauschen
  const src = a.createBufferSource();
  src.buffer = noise;
  const hp = a.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 2800;
  const ng = a.createGain();
  ng.gain.setValueAtTime(0.0001, t);
  ng.gain.exponentialRampToValueAtTime(gain * 0.7, t + 0.0008);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.012);
  src.connect(hp).connect(ng).connect(a.destination);
  src.start(t);
  src.stop(t + 0.03);
  // Eigenschwingungen der Kugeln: zwei hohe Sinustöne, die sehr schnell abklingen
  for (const [f, g, d] of [
    [3400 * jitter, 0.45, 0.05],
    [5650 * jitter, 0.28, 0.03],
    [8200 * jitter, 0.12, 0.018],
  ]) {
    const o = a.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(f, t);
    const og = a.createGain();
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(gain * g, t + 0.0006);
    og.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(og).connect(a.destination);
    o.start(t);
    o.stop(t + d + 0.01);
  }
}

/** Schlagen: heller Klick wie zwei Golfbälle, die sich berühren (mit winzigem Nachtippen). */
export function playCapture() {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + 0.005;
  ballTick(a, t, 0.8);
  ballTick(a, t + 0.032, 0.18);
}

/** Schach: heller, scharfer Doppelklack. */
export function playCheck() {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + 0.005;
  clack(a, t, { freq: 3200, q: 2.2, gain: 0.75, decay: 0.04, body: 260 });
  clack(a, t + 0.08, { freq: 3600, q: 2.5, gain: 0.6, decay: 0.035, body: 300 });
}
