// The music under YOLO mode, made in the browser: no track to license or
// download. Slow chords through a low-pass filter and a long reverb, a low
// drone, and now and then a high note, like a star coming out. It dips while
// the narrator talks, follows the Sound button, and stops when the show does.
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
const LEVEL = 0.36;
const DUCKED = 0.16; // while the narrator talks: about 15 dB under the voice
const AHEAD_S = 2;

const hz = (m) => 440 * 2 ** ((m - 69) / 12);

export function createMusic() {
  let ctx = null;
  let master, pad, sparkle;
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
    const target = on && running ? (ducked ? DUCKED : LEVEL) : 0;
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(master.gain.value, now);
    master.gain.setTargetAtTime(target, now, seconds / 3);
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

  return { start, stop, hold, duck, setOn };
}
