// YOLO mode: one button flies the camera through the stops in tour-stops.js
// like a show. The HUD hides, a card tells each stop's story, and the next
// stop starts once the card has been up long enough to read. Back, Pause,
// Next and Exit (or Escape) stay on screen throughout.
//
// The scene does the flying: each stop calls the same moves the list and the
// Sky / 3D switch call, so the show can never reach a state the page can't.
// A move starts only when the last one has landed (view.settled), because a
// close-up that is still flying in or out ignores the next request.
//
// The narrator reads each card as the camera lands, and the card waits for
// them to finish. A clip that is missing or will not load leaves the card on
// its reading-time clock, so the show runs the same with or without sound.
// Music (tour-music.js) plays underneath and dips while the narrator talks.
// While a card is up the camera drifts, a slow turn and push in, so the
// picture never sits still.
import { constellationFacts } from './sky.js';
import { TOUR_STOPS, VOICE_FILES, cardFor, dwellMs } from './tour-stops.js';
import { createMusic } from './tour-music.js';

const SPLASH_MS = 3200;
const VOICE_GAP_MS = 900; // a beat of quiet after the narrator finishes
const SOUND_KEY = 'constellations:sound';
const $ = (id) => document.getElementById(id);
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

export function createTour({ view, sky, show, syncMode, onToggle }) {
  const root = $('tour');
  const segments = TOUR_STOPS.map(() => {
    const el = document.createElement('span');
    el.className = 'tour__seg';
    return el;
  });
  $('tour-progress').replaceChildren(...segments);

  const worlds = TOUR_STOPS.filter((s) => s.body).length;
  const figures = new Set(TOUR_STOPS.filter((s) => s.constellation).map((s) => s.constellation)).size;
  $('tour-splash-sub').textContent = `${worlds} worlds, ${figures} constellations, one galaxy. Every fact is real. Sit back.`;

  const indexOf = (name) => sky.constellations.findIndex((c) => c.name === name);

  let active = false;
  let index = 0;
  let phase = 'off'; // splash → waiting → travel → here, then the next stop
  let staged = false; // the first stop's move has started, during the splash
  let paused = false;
  let elapsed = 0;
  let dwell = 0;
  let last = 0;
  let raf = 0;

  // One audio element for every clip. Its first play is inside the YOLO
  // click, which is what lets Safari play it again later without a tap.
  const voice = new Audio();
  let cued = -1; // which clip is loaded
  let speaking = false; // the card's clip has been asked to play and has not finished
  let voiceMs = 0; // its length, once known
  let soundOn = true;
  try { soundOn = localStorage.getItem(SOUND_KEY) !== 'off'; } catch {}
  voice.muted = !soundOn;
  const release = () => { speaking = false; };
  voice.addEventListener('loadedmetadata', () => { voiceMs = Number.isFinite(voice.duration) ? voice.duration * 1000 : 0; });
  voice.addEventListener('ended', release);
  voice.addEventListener('error', release);
  const music = createMusic();
  voice.addEventListener('playing', () => music.duck(true));
  for (const type of ['pause', 'ended', 'error']) voice.addEventListener(type, () => music.duck(false));

  // Load clip n while the camera is still flying, so it is ready on landing.
  function cue(n) {
    voice.pause();
    release();
    voiceMs = 0;
    cued = n;
    voice.src = `${import.meta.env.BASE_URL}audio/narration/${VOICE_FILES[n]}.mp3`;
  }
  function speak() {
    speaking = true;
    if (!paused && !document.hidden) voice.play().catch(release);
  }
  const voiceDue = () => (voiceMs ? voiceMs + VOICE_GAP_MS : 0);
  // The narrator holds the card while talking, but a clip that stalls never
  // holds it past twice its time.
  const holding = (due) => speaking && elapsed < due * 2;

  // Fly to a stop: the moves the list and the view switch make.
  function stage(stop) {
    if (stop.body) {
      view.goTo(stop.body);
      syncMode();
      return;
    }
    const run = () => {
      const i = stop.constellation ? indexOf(stop.constellation) : -1;
      const mode = stop.mode || 'sky';
      if (i >= 0 && view.mode === mode) view.select(i);
      else if (i >= 0) {
        view.select(i, { turn: false });
        view.setMode(mode);
      } else if (mode === '3d') {
        view.select(-1);
        view.setMode('3d');
      } else view.home();
      show(i); // keeps the hidden panel in step, for when the show ends
      syncMode(mode);
    };
    if (view.mode === 'close') view.leaveClose(run);
    else run();
  }

  // The card: kicker and title as the camera sets off, the rest on arrival.
  function fill(i) {
    const stop = TOUR_STOPS[i];
    const c = stop.constellation ? sky.constellations[indexOf(stop.constellation)] : null;
    const card = cardFor(stop, c ? constellationFacts(sky, c) : null);
    $('tour-kicker').textContent = card.kicker;
    $('tour-title').textContent = card.title;
    $('tour-text').textContent = card.text;
    $('tour-stat').textContent = card.stat;
    $('tour-stat-label').textContent = card.statLabel;
    $('tour-stat-row').hidden = !card.stat;
    $('tour-count').textContent = `${String(i + 1).padStart(2, '0')} / ${String(TOUR_STOPS.length).padStart(2, '0')}`;
    $('tour-back').disabled = i === 0;
    segments.forEach((el, j) => {
      el.classList.toggle('is-done', j < i);
      el.style.setProperty('--fill', '0');
    });
    dwell = dwellMs(card);
  }

  function go(i) {
    if (i >= TOUR_STOPS.length) {
      stop();
      return;
    }
    index = Math.max(0, i);
    phase = 'waiting';
    view.drift(false);
    root.classList.remove('is-splash'); // Next skips the title card
    elapsed = 0;
    root.classList.remove('is-here');
    fill(index);
    cue(index + 1);
    if (!reduceMotion.matches) {
      $('tour-card').animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 500, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
    }
  }

  function tick(now) {
    raf = requestAnimationFrame(tick);
    const dt = Math.min(100, now - last); // a hidden tab pauses the show
    last = now;
    if (phase === 'splash') {
      elapsed += dt;
      if (!staged && view.settled) {
        stage(TOUR_STOPS[0]);
        staged = true;
      }
      const due = Math.max(SPLASH_MS, voiceDue());
      if (elapsed < due || holding(due)) return;
      root.classList.remove('is-splash');
      phase = staged ? 'travel' : 'waiting';
      return;
    }
    if (phase === 'waiting' && view.settled) {
      stage(TOUR_STOPS[index]);
      phase = 'travel';
      return;
    }
    if (phase === 'travel' && view.settled) {
      phase = 'here';
      elapsed = 0;
      root.classList.add('is-here');
      view.drift(!paused);
      if (cued !== index + 1) cue(index + 1);
      speak();
      return;
    }
    if (phase === 'here' && !paused) {
      elapsed += dt;
      const due = Math.max(dwell, voiceDue());
      segments[index].style.setProperty('--fill', String(Math.min(1, elapsed / due)));
      if (elapsed >= due && !holding(due)) go(index + 1);
    }
  }

  function setPaused(on) {
    paused = on;
    root.classList.toggle('is-paused', on);
    $('tour-pause').textContent = on ? 'Play' : 'Pause';
    $('tour-pause').setAttribute('aria-pressed', String(on));
    music.hold(on);
    view.drift(!on && phase === 'here');
    if (!speaking) return;
    if (on) voice.pause();
    else voice.play().catch(release);
  }

  function setSound(on) {
    soundOn = on;
    voice.muted = !on;
    music.setOn(on);
    $('tour-sound').setAttribute('aria-pressed', String(on));
    try { localStorage.setItem(SOUND_KEY, on ? 'on' : 'off'); } catch {}
  }

  function start() {
    if (active) return;
    active = true;
    setPaused(false);
    root.hidden = false;
    root.classList.remove('is-here');
    root.classList.add('is-splash');
    document.body.classList.add('is-touring');
    if (onToggle) onToggle(true);
    // The first stop flies while the title card is up.
    index = 0;
    fill(0);
    cue(0);
    speak(); // inside the click, so the browser lets it play
    music.start(); // likewise
    staged = false;
    phase = 'splash';
    elapsed = 0;
    last = performance.now();
    raf = requestAnimationFrame(tick);
    $('tour-pause').focus({ preventScroll: true });
  }

  // Ends the show where it is: the panel already shows the stop it was on.
  function stop() {
    if (!active) return;
    active = false;
    phase = 'off';
    cancelAnimationFrame(raf);
    voice.pause();
    release();
    music.stop();
    view.drift(false);
    root.hidden = true;
    root.classList.remove('is-splash', 'is-here', 'is-paused');
    document.body.classList.remove('is-touring');
    if (onToggle) onToggle(false);
    $('tour-start').focus({ preventScroll: true });
  }

  $('tour-start').addEventListener('click', start);
  $('tour-exit').addEventListener('click', stop);
  $('tour-pause').addEventListener('click', () => setPaused(!paused));
  $('tour-next').addEventListener('click', () => go(index + 1));
  $('tour-back').addEventListener('click', () => go(index - 1));
  $('tour-sound').addEventListener('click', () => setSound(!soundOn));
  setSound(soundOn);
  // A hidden tab stops the frames, so the narrator and music stop with them.
  document.addEventListener('visibilitychange', () => {
    if (!active) return;
    music.hold(document.hidden || paused);
    if (!speaking) return;
    if (document.hidden) voice.pause();
    else if (!paused) voice.play().catch(release);
  });

  return {
    start,
    stop,
    get active() { return active; },
  };
}
