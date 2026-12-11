// The music under YOLO mode, made in the browser: no track to license or
// download. Slow chords through a low-pass filter and a long reverb, a low
// drone, and now and then a high note, like a star coming out. It dips while
// the narrator talks, follows the Sound button, and stops when the show does.
// The show's sound effects come from here too, so they pause and mute with
// it: a rise and a boom under the title card, a sound for each kind of move
// the camera makes, and a low thump with a glint as it lands. They never dip.
// No two are quite alike: each is pitched, timed and placed a little
// differently every time it plays.
// They sound from the back of the narrator's room: the same hall the voice
// was given (scripts/narration.py), but less of them direct, with the top
// end lost to the air, far more of the hall, and an echo off the far wall.
//
// Notes are scheduled a little ahead against the audio clock, so a suspended
// context (Pause) holds the music instead of piling it up.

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
const FX_LEVEL = 0.75;
const HALL_S = 1.3; // the narrator's hall: its time to fade by 60 dB
const NEAR = 0.45; // how much of an effect is heard direct
const AIR_HZ = 4500; // the top end that does not make it across the room
const HALL_LEVEL = 0.75;
const PRE_S = 0.012; // the hall answers sooner than for the voice (30 ms): the far wall is closer
const ECHO_S = 0.42; // the echo, left then right, each repeat darker and quieter
const ECHO_BACK = 0.35;
const ECHO_LEVEL = 0.22;

const hz = (m) => 440 * 2 ** ((m - 69) / 12);
const vary = (x, by = 0.15) => x * (1 + (Math.random() * 2 - 1) * by);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const side = () => (Math.random() < 0.5 ? 1 : -1);

export function createMusic() {
  let ctx = null;
  let master, pad, sparkle, fx, bus, far, noise;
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

  // The narrator's hall, made the way narration.py makes it: pink noise
  // dying away by 60 dB over HALL_S, a different noise on each side.
  function hall() {
    const len = Math.round(ctx.sampleRate * HALL_S);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    const fall = -6.91 / (HALL_S * ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      let b0 = 0, b1 = 0, b2 = 0; // pink from white (Paul Kellet's filter)
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + w * 0.099046;
        b1 = 0.963 * b1 + w * 0.2965164;
        b2 = 0.57 * b2 + w * 1.0526913;
        d[i] = (b0 + b1 + b2 + w * 0.1848) * Math.exp(fall * i);
      }
    }
    return buf;
  }

  // Where the effects go in: bus is direct, echo and hall; far is echo and
  // hall only, for sounds that should barely be heard direct.
  function room() {
    bus = ctx.createGain();
    far = ctx.createGain();
    bus.connect(far);

    const air = ctx.createBiquadFilter();
    air.type = 'lowpass';
    air.frequency.value = AIR_HZ;
    air.Q.value = 0.5;
    const near = ctx.createGain();
    near.gain.value = NEAR;
    bus.connect(air).connect(near).connect(fx);

    // The hall, fed as narration.py feeds it, through 250 Hz to 5.5 kHz.
    const send = ctx.createGain();
    const low = ctx.createBiquadFilter();
    low.type = 'highpass';
    low.frequency.value = 250;
    const high = ctx.createBiquadFilter();
    high.type = 'lowpass';
    high.frequency.value = 5500;
    const pre = ctx.createDelay(0.1);
    pre.delayTime.value = PRE_S;
    const verb = ctx.createConvolver();
    verb.buffer = hall();
    const wet = ctx.createGain();
    wet.gain.value = HALL_LEVEL;
    far.connect(send);
    send.connect(low).connect(high).connect(pre).connect(verb).connect(wet).connect(fx);

    // The echo: a band of the sound bounced left, then right, then left,
    // each time quieter, and into the hall like the rest.
    const thin = ctx.createBiquadFilter();
    thin.type = 'highpass';
    thin.frequency.value = 400;
    const dark = ctx.createBiquadFilter();
    dark.type = 'lowpass';
    dark.frequency.value = 2200;
    const left = ctx.createDelay(2);
    const right = ctx.createDelay(2);
    left.delayTime.value = ECHO_S;
    right.delayTime.value = ECHO_S;
    const across = ctx.createGain();
    across.gain.value = ECHO_BACK;
    const back = ctx.createGain();
    back.gain.value = ECHO_BACK;
    const sides = ctx.createChannelMerger(2);
    const echo = ctx.createGain();
    echo.gain.value = ECHO_LEVEL;
    far.connect(thin).connect(dark).connect(left);
    left.connect(across).connect(right).connect(back).connect(left);
    left.connect(sides, 0, 0);
    right.connect(sides, 0, 1);
    sides.connect(echo);
    echo.connect(fx);
    echo.connect(send);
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

    // The effects: their own level, so the music's dip leaves them alone,
    // heard from the back of the narrator's room.
    fx = ctx.createGain();
    fx.gain.value = 0;
    fx.connect(ctx.destination);
    room();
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
  function sweep(t, seconds, { from, peak, to, gain, at = 0.55, q = 1.4, pan = [-0.6, 0.6] }) {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = q;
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
    src.connect(band).connect(env).connect(panner).connect(bus);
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
    o.connect(g).connect(bus);
    o.start(t);
    o.stop(t + seconds + 0.05);
    o.onended = () => g.disconnect();
  }

  // A high bell note, heard only in the room.
  function ping(t, note, gain, pan = 0) {
    const o = ctx.createOscillator();
    o.frequency.value = hz(note);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.5);
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;
    o.connect(g).connect(panner).connect(far);
    o.start(t);
    o.stop(t + 2.6);
    o.onended = () => panner.disconnect();
  }

  function glint(t, notes, gain) {
    for (const note of notes) ping(t, note, gain);
  }

  // Two tones a hair apart, sliding from one pitch to another over the whole
  // sound and loudest at `at` of the way through: the pitch of a move.
  function glide(t, seconds, { from, to, gain, at = 0.8, type = 'sine' }) {
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + seconds * at);
    env.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    env.connect(bus);
    for (const cents of [-9, 9]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(from, t);
      o.frequency.exponentialRampToValueAtTime(to, t + seconds);
      o.detune.value = cents;
      o.connect(env);
      o.start(t);
      o.stop(t + seconds + 0.05);
      o.onended = () => env.disconnect();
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

  // ── A sound for each move, as long as the move (s, in seconds) ──

  // Across the sky to another figure: air rushing past, left to right or back.
  function turn(s) {
    const flip = side();
    sweep(ctx.currentTime + 0.02, s + vary(0.9, 0.2), {
      from: vary(220), peak: vary(1800, 0.3), to: vary(380), gain: vary(0.6, 0.2),
      at: vary(0.55, 0.15), q: vary(1.4, 0.3), pan: [-0.6 * flip, 0.6 * flip],
    });
  }

  // Into a close-up: a rush that climbs and quickens as the body fills the
  // screen, with a tone rising under it.
  function zoomIn(s) {
    const t = ctx.currentTime + 0.02;
    sweep(t, s + 0.3, {
      from: vary(160), peak: vary(4500, 0.25), to: vary(3000, 0.25), gain: vary(0.5, 0.2),
      at: vary(0.85, 0.05), q: vary(2, 0.3), pan: [0.3 * side(), 0],
    });
    const root = hz(pick([38, 41, 43, 45]));
    glide(t, s + 0.4, { from: root, to: root * pick([2, 3, 4]), gain: vary(0.05, 0.2), at: 0.9, type: 'triangle' });
  }

  // Out of a close-up: a breath out, bright at first, falling away to one side.
  function zoomOut(s) {
    const t = ctx.currentTime + 0.02;
    sweep(t, s + 0.6, {
      from: vary(3000, 0.25), peak: vary(1800, 0.25), to: vary(140), gain: vary(0.45, 0.2),
      at: vary(0.2, 0.3), q: vary(1, 0.3), pan: [0, 0.5 * side()],
    });
    const root = hz(pick([62, 64, 67, 69]));
    glide(t, s + 0.5, { from: root, to: root / pick([2, 3]), gain: vary(0.035, 0.2), at: 0.25 });
  }

  // Out of the sky into 3D: a deep swell that opens up, and stars coming out
  // here and there as the depth appears.
  function toSpace(s) {
    const t = ctx.currentTime + 0.02;
    sweep(t, s + 1, {
      from: vary(120), peak: vary(2400, 0.25), to: vary(1400, 0.25), gain: vary(0.4, 0.2),
      at: vary(0.7, 0.1), q: vary(0.7, 0.3), pan: [-0.3 * side(), 0],
    });
    const sub = vary(40, 0.1);
    glide(t, s + 1.2, { from: sub, to: sub * 2, gain: vary(0.12, 0.2), at: 0.7 });
    const count = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < count; i++) ping(t + s * (0.3 + 0.7 * Math.random()), pick(STARS), vary(0.025, 0.3), Math.random() * 1.6 - 0.8);
  }

  // Back from 3D to the sky: the swell in reverse, settling down and in.
  function toSky(s) {
    const t = ctx.currentTime + 0.02;
    sweep(t, s + 0.6, {
      from: vary(2200, 0.25), peak: vary(1600, 0.25), to: vary(160), gain: vary(0.4, 0.2),
      at: vary(0.3, 0.2), q: vary(0.8, 0.3), pan: [0.3 * side(), 0],
    });
    const sub = vary(80, 0.1);
    glide(t, s + 0.8, { from: sub, to: sub / 2, gain: vary(0.1, 0.2), at: 0.4 });
  }

  const MOVES = { turn, in: zoomIn, out: zoomOut, space: toSpace, sky: toSky };
  function move(kind, ms) {
    if (ready() && MOVES[kind]) MOVES[kind](ms / 1000);
  }

  // The camera lands: a thump and two bell notes, never quite the same twice.
  function arrive() {
    if (!ready()) return;
    const t = ctx.currentTime + 0.02;
    thump(t, { from: vary(95, 0.12), to: vary(45, 0.12), seconds: vary(1.4, 0.15), gain: vary(0.15, 0.15) });
    glint(t, pick([[86, 93], [84, 91], [81, 88], [86, 91], [89, 96]]), vary(0.03, 0.2));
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

  // Pause holds the music where it is.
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

  return { start, stop, hold, duck, setOn, opening, move, arrive };
}
