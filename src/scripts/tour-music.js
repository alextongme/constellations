// The music under YOLO mode, made in the browser: no track to license or
// download. Slow chords through a low-pass filter and a long reverb, a low
// drone, and now and then a high note, like a star coming out. It dips while
// the narrator talks, follows the Sound button, and stops when the show does.
// The show's sound effects come from here too, so they pause and mute with
// it: a rise and a boom under the title card, a whoosh as the camera sets
// off, and a low thump with a glint as it lands. They never dip.
//
// Notes are scheduled a little ahead against the audio clock, so a suspended
// context (Pause, or a hidden tab) holds the music instead of piling it up.

const CHORDS = [ // MIDI note numbers, low to high
  [38, 45, 53, 57, 64], // D minor, add 9
  [34, 41, 50, 57, 62], // B-flat major 7
  [41, 48, 57, 60, 67], // F major, add 9
  [36, 43, 50, 55, 62], // C, sus 2
];
const STARS = [74, 77, 79, 81, 84, 86]; // D minor pentatonic, up high
const CHORD_S = 16; // each chord's length; the next fades in over its tail
const FADE_S = 6;
const LEVEL = 0.5;
const DUCKED = 0.22; // while the narrator talks: about 10 dB under the voice
const AHEAD_S = 2;
const FX_LEVEL = 0.6;

const hz = (m) => 440 * 2 ** ((m - 69) / 12);

export function createMusic() {
  let ctx = null;
  let master, pad, sparkle, space, fx, noise;
  let timer = 0;
  let quiet = 0; // the suspend after a stop's fade
  let nextChord = 0;
  let chordIndex = 0;
  let nextStar = 0;
  let on = true;
  let ducked = false;
  let running = false;
  let held = false;

  function impulse(seconds) {
    const len = Math.round(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
    }
    return buf;
  }

  function build() {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);

    const reverb = ctx.createConvolver();
    reverb.buffer = impulse(5);
    const wet = ctx.createGain();
    wet.gain.value = 0.6;
    reverb.connect(wet).connect(master);

    // The effects: their own level, so the music's dip leaves them alone, and
    // a send into a shorter reverb of their own.
    fx = ctx.createGain();
    fx.gain.value = 0;
    fx.connect(ctx.destination);
    space = ctx.createConvolver();
    space.buffer = impulse(2.5);
    const spaceWet = ctx.createGain();
    spaceWet.gain.value = 0.5;
    space.connect(spaceWet).connect(fx);
    noise = ctx.createBuffer(2, ctx.sampleRate * 2, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = noise.getChannelData(c);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }

    // The pad: chords and drone, darkened by a filter that drifts open and shut.
    pad = ctx.createBiquadFilter();
    pad.type = 'lowpass';
    pad.frequency.value = 900;
    pad.Q.value = 0.5;
    const drift = ctx.createOscillator();
    drift.frequency.value = 0.03;
    const depth = ctx.createGain();
    depth.gain.value = 350;
    drift.connect(depth).connect(pad.frequency);
    drift.start();
    const dry = ctx.createGain();
    dry.gain.value = 0.5;
    pad.connect(dry).connect(master);
    pad.connect(reverb);

    // The high notes skip the filter and sit mostly in the reverb.
    sparkle = ctx.createGain();
    sparkle.gain.value = 1;
    sparkle.connect(reverb);
    const sparkleDry = ctx.createGain();
    sparkleDry.gain.value = 0.25;
    sparkle.connect(sparkleDry).connect(master);

    for (const [note, gain] of [[38, 0.22], [45, 0.1]]) {
      const o = ctx.createOscillator();
      o.frequency.value = hz(note);
      const g = ctx.createGain();
      g.gain.value = gain;
      o.connect(g).connect(pad);
      o.start();
    }
  }

  function chord(t, notes) {
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(1, t + FADE_S);
    env.gain.setValueAtTime(1, t + CHORD_S);
    env.gain.linearRampToValueAtTime(0, t + CHORD_S + FADE_S);
    env.connect(pad);
    const end = t + CHORD_S + FADE_S + 0.1;
    for (const note of notes) {
      for (const cents of [-7, 7]) {
        const o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.value = hz(note);
        o.detune.value = cents;
        const g = ctx.createGain();
        g.gain.value = 0.045;
        o.connect(g).connect(env);
        o.start(t);
        o.stop(end);
        o.onended = () => g.disconnect();
      }
    }
    setTimeout(() => env.disconnect(), (end - ctx.currentTime + 1) * 1000);
  }

  function star(t) {
    const o = ctx.createOscillator();
    o.frequency.value = hz(STARS[Math.floor(Math.random() * STARS.length)]);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.05, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 4);
    o.connect(g).connect(sparkle);
    o.start(t);
    o.stop(t + 4.1);
    o.onended = () => g.disconnect();
  }

  function schedule() {
    const horizon = ctx.currentTime + AHEAD_S;
    while (nextChord < horizon) {
      chord(nextChord, CHORDS[chordIndex++ % CHORDS.length]);
      nextChord += CHORD_S;
    }
    while (nextStar < horizon) {
      star(nextStar);
      nextStar += 4 + Math.random() * 5;
    }
  }

  function level(seconds) {
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const [node, target] of [[master, ducked ? DUCKED : LEVEL], [fx, FX_LEVEL]]) {
      node.gain.cancelScheduledValues(now);
      node.gain.setValueAtTime(node.gain.value, now);
      node.gain.setTargetAtTime(on && running ? target : 0, now, seconds / 3);
    }
  }

  // ── Sound effects ──
  const ready = () => ctx && running;

  // Noise through a band that sweeps up and back down, swelling as it goes.
  function sweep(t, seconds, { from, peak, to, gain, at = 0.55, pan = [-0.6, 0.6] }) {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 1.4;
    band.frequency.setValueAtTime(from, t);
    band.frequency.exponentialRampToValueAtTime(peak, t + seconds * at);
    band.frequency.exponentialRampToValueAtTime(to, t + seconds);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + seconds * at);
    env.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(pan[0], t);
    panner.pan.linearRampToValueAtTime(pan[1], t + seconds);
    src.connect(band).connect(env).connect(panner);
    panner.connect(fx);
    panner.connect(space);
    src.start(t, Math.random() * 1.5);
    src.stop(t + seconds + 0.05);
    src.onended = () => panner.disconnect();
  }

  // A sine that falls in pitch and dies away: the thump under an arrival.
  function thump(t, { from, to, seconds, gain }) {
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + seconds * 0.6);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    o.connect(g).connect(fx);
    o.start(t);
    o.stop(t + seconds + 0.05);
    o.onended = () => g.disconnect();
  }

  // High bell partials, mostly in the reverb.
  function glint(t, notes, gain) {
    for (const note of notes) {
      const o = ctx.createOscillator();
      o.frequency.value = hz(note);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.5);
      o.connect(g);
      g.connect(space);
      o.start(t);
      o.stop(t + 2.6);
      o.onended = () => g.disconnect();
    }
  }

  // Under the title card: a rise that lands as YOLO MODE comes into focus
  // (about 1.1 s in), then a boom.
  function opening() {
    if (!ready()) return;
    const t = ctx.currentTime + 0.02;
    sweep(t, 1.25, { from: 150, peak: 3500, to: 3000, gain: 0.6, at: 0.9, pan: [0, 0] });
    thump(t + 1.1, { from: 70, to: 32, seconds: 3, gain: 0.25 });
    sweep(t + 1.1, 2.5, { from: 2500, peak: 2500, to: 120, gain: 0.3, at: 0.02, pan: [0, 0] });
    glint(t + 1.1, [74, 81, 86], 0.04);
  }

  // The camera sets off.
  function whoosh() {
    if (!ready()) return;
    const flip = Math.random() < 0.5 ? 1 : -1;
    sweep(ctx.currentTime + 0.02, 2.2, { from: 220, peak: 1800, to: 380, gain: 0.7, pan: [-0.6 * flip, 0.6 * flip] });
  }

  // The camera lands.
  function arrive() {
    if (!ready()) return;
    const t = ctx.currentTime + 0.02;
    thump(t, { from: 95, to: 45, seconds: 1.4, gain: 0.15 });
    glint(t, [86, 93], 0.03);
  }

  // Call inside the click that starts the show, so the browser allows sound.
  function start() {
    if (!ctx) build();
    clearTimeout(quiet);
    running = true;
    held = false;
    ctx.resume();
    nextChord = ctx.currentTime + 0.05;
    nextStar = ctx.currentTime + 3;
    chordIndex = 0;
    clearInterval(timer);
    timer = setInterval(schedule, 500);
    schedule();
    level(3);
  }

  function stop() {
    if (!ctx || !running) return;
    running = false;
    level(1.5);
    clearInterval(timer);
    quiet = setTimeout(() => ctx.suspend(), 2000);
  }

  // Pause and a hidden tab hold the music where it is.
  function hold(on) {
    if (!ctx || !running || on === held) return;
    held = on;
    if (on) ctx.suspend();
    else ctx.resume();
  }

  function duck(on) {
    if (on === ducked) return;
    ducked = on;
    level(on ? 0.6 : 2);
  }

  function setOn(value) {
    on = value;
    level(0.5);
  }

  return { start, stop, hold, duck, setOn, opening, whoosh, arrive };
}
