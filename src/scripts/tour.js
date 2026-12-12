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
// The narrator reads each card a line at a time: the title as the card comes
// up, then, once the camera has landed, the fact, shown as subtitles along
// the bottom, centred as in a film, in step with the voice
// (src/data/captions.json, made with the clips by scripts/narration.py). The
// card waits for the narrator to finish. A clip that is missing or will not
// load shows the fact in the card instead and leaves it on its reading-time
// clock, so the show runs the same with or without sound.
// Music (tour-music.js) is already playing from the page; the show turns it
// into the show's piece without starting it again, and it dips while the
// narrator talks.
// While a card is up the camera drifts, a slow turn and push in, so the
// picture never sits still.
// The show carries on out of sight (frames.js): switch desktops and the
// narrator keeps talking, and the camera is further along on the way back.
import { constellationFacts } from './sky.js';
import { INTRO_VOICE, TOUR_STOPS, VOICE_FILES, cardFor, dwellMs } from './tour-stops.js';
import { createMusic } from './tour-music.js';
import { everyFrame } from './frames.js';
import CAPTIONS from '../data/captions.json';

const SPLASH_MS = 3200;
const FIRST_LINE_MS = 2000; // quiet before "Buckle up", for the title card's rise and boom
const BEAT_MS = 800; // quiet between one line and the next, after its echo
const VOICE_GAP_MS = 900; // a beat of quiet after a card's last line
const VOICE_LEVEL = 0.8; // the narrator, about 2 dB under the clips' own level (an iPhone ignores this and plays them in full)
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
  $('tour-splash-sub').textContent = `${worlds} worlds, ${figures} constellations, one galaxy.`;
  const splashLines = root.querySelectorAll('.tour__splash .tour__said');

  const indexOf = (name) => sky.constellations.findIndex((c) => c.name === name);

  let active = false;
  let index = 0;
  let phase = 'off'; // splash → waiting → travel → here, then the next stop
  let staged = false; // the first stop's move has started, during the splash
  let paused = false;
  let elapsed = 0;
  let dwell = 0;
  let last = 0;
  let frames = null; // stops the frame loop
  let sounded = false; // this stop's move has had its sound

  // One audio element says every line. Its first play is inside the YOLO
  // click, which is what lets Safari play it again later without a tap.
  const voice = new Audio();
  const clip = (name) => `${import.meta.env.BASE_URL}audio/narration/${name}.mp3`;
  let lines = []; // the card's lines still to say: { name, landed, cues, show }
  let line = null; // the line being said, until it ends
  let lineAt = 0; // the clock when it was asked to play
  let quietAt = -Infinity; // the clock when the last line that was heard ended
  let voiceMs = 0; // the length of the line being said, once known
  let factDue = 0; // when, after landing, the fact and its beat are over
  let clock = 0; // show time, which stops while paused
  let firstLineAt = 0; // the clock before which the narrator stays quiet
  let soundOn = true;
  try { soundOn = localStorage.getItem(SOUND_KEY) !== 'off'; } catch {}
  voice.muted = !soundOn;
  voice.volume = VOICE_LEVEL;
  const music = createMusic();
  voice.addEventListener('loadedmetadata', () => { voiceMs = Number.isFinite(voice.duration) ? voice.duration * 1000 : 0; });
  voice.addEventListener('playing', () => {
    if (!line) return;
    if (line.landed && !line.heard) factDue = elapsed + voiceMs + VOICE_GAP_MS;
    line.heard = true;
    subtitle();
    reveal(line);
  });
  voice.addEventListener('ended', () => finish(line));
  voice.addEventListener('error', () => finish(line));

  const introLines = () => INTRO_VOICE.map((name, i) => ({ name, show: () => splashLines[i].classList.add('is-said') }));
  const stopLines = (i) => [
    { name: `${VOICE_FILES[i]}-title` },
    { name: `${VOICE_FILES[i]}-fact`, landed: true, cues: CAPTIONS[`${VOICE_FILES[i]}-fact`], show: () => root.classList.add('is-here') },
  ];

  // A new card's lines, cutting off whatever was being said.
  function narrate(next) {
    voice.pause();
    line = null;
    lines = next;
    quietAt = -Infinity;
    factDue = 0;
    for (const l of next) fetch(clip(l.name)).catch(() => {}); // fetched early, so each line starts on its cue
  }
  // The next line starts a beat after the last, and a fact only once the
  // camera has landed.
  function next() {
    if (line || !lines.length || paused || clock < quietAt + BEAT_MS || clock < firstLineAt) return;
    if (lines[0].landed && phase !== 'here') return;
    line = lines.shift();
    lineAt = clock;
    voiceMs = 0;
    voice.src = clip(line.name);
    play();
  }
  function play() {
    const l = line;
    if (l && !paused) voice.play().catch((e) => { if (e.name !== 'AbortError') finish(l); });
  }
  // The first line waits for the title card, but Safari lets the voice play
  // later only if it has played inside the click, so it plays here, silent,
  // and stops at once.
  function unlockVoice() {
    voice.muted = true;
    voice.src = clip(INTRO_VOICE[0]);
    voice.play()
      .then(() => { if (!line) voice.pause(); }, () => {})
      .finally(() => { voice.muted = !soundOn; });
  }
  function reveal(l) {
    if (l.shown) return;
    l.shown = true;
    if (l.show) l.show();
  }
  // A line is over: it ended, would not play, or stalled. Its words show
  // either way, and only a line that was heard leaves a beat after it. A fact
  // that was heard takes its subtitle with it; one that never played shows
  // in the card.
  function finish(l) {
    if (!l || l !== line) return;
    voice.pause();
    if (l.cues && l.heard) $('tour-subtitle').classList.remove('is-on');
    else if (l.cues) $('tour-card').classList.remove('has-subtitles');
    reveal(l);
    line = null;
    if (l.heard) quietAt = clock;
  }
  // A line still going at twice its length (or 4 s in, with no length yet)
  // has stalled.
  function stalled() {
    if (line && clock - lineAt > voiceMs * 2 + 4000) finish(line);
  }
  // The music dips under each line and through the beats between them, and
  // comes back up while the camera flies.
  function duck() {
    const waiting = lines.length && lines[0].landed && phase !== 'here';
    music.duck(Boolean(line?.heard || (lines.length && !waiting && quietAt > -Infinity)));
  }
  const talking = () => Boolean(line || lines.length);
  // The subtitle: the phrase of the fact the narrator is on.
  function subtitle() {
    const l = line;
    if (!l?.cues || !l.heard) return;
    const was = l.cue ?? -1;
    let i = was;
    while (i + 1 < l.cues.length && l.cues[i + 1][0] <= voice.currentTime) i++;
    if (i === was) return;
    l.cue = i;
    const text = $('tour-subtitle');
    text.textContent = l.cues[i][1];
    text.classList.add('is-on');
    if (!reduceMotion.matches) {
      // translate, not transform: transform would replace the centring
      // translateX(-50%) for the length of the animation.
      text.animate([{ opacity: 0, translate: '0 6px' }, { opacity: 1, translate: '0 0' }], { duration: 350, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
    }
  }

  // Fly to a stop: the moves the list and the view switch make.
  function stage(stop) {
    sounded = false;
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
    $('tour-text').textContent = card.text; // on screen only if the fact has no subtitles
    $('tour-card').classList.toggle('has-subtitles', Boolean(CAPTIONS[`${VOICE_FILES[i]}-fact`]));
    $('tour-subtitle').classList.remove('is-on');
    $('tour-subtitle').textContent = '';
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
    narrate(stopLines(index));
    if (!reduceMotion.matches) {
      $('tour-card').animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 500, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
    }
  }

  function tick(now) {
    const dt = Math.min(document.hidden ? 1000 : 100, now - last); // hidden, frames can come a second apart
    last = now;
    if (!paused) clock += dt;
    stalled();
    next();
    duck();
    subtitle();
    if (phase === 'splash') {
      elapsed += dt;
      if (!staged && view.settled) {
        stage(TOUR_STOPS[0]);
        staged = true;
      }
      if (elapsed < SPLASH_MS || talking() || clock < quietAt + VOICE_GAP_MS) return;
      root.classList.remove('is-splash');
      phase = staged ? 'travel' : 'waiting';
      narrate(stopLines(0));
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
      music.arrive();
      view.drift(!paused);
      next(); // the fact, if the title is done
      return;
    }
    if (phase === 'here' && !paused) {
      elapsed += dt;
      const due = Math.max(dwell, factDue);
      segments[index].style.setProperty('--fill', String(lines.length ? 0 : Math.min(1, elapsed / due)));
      if (elapsed >= due && !talking()) go(index + 1);
    }
  }

  function setPaused(on) {
    paused = on;
    root.classList.toggle('is-paused', on);
    $('tour-pause').textContent = on ? 'Play' : 'Pause';
    $('tour-pause').setAttribute('aria-pressed', String(on));
    music.hold(on);
    view.drift(!on && phase === 'here');
    if (on) voice.pause();
    else play();
  }

  // Two Sound buttons, the page's and the show's, set the same thing.
  function setSound(on) {
    soundOn = on;
    voice.muted = !on;
    music.setOn(on);
    if (on) music.play(); // inside the click, so the browser lets it play
    for (const id of ['sound', 'tour-sound']) $(id).setAttribute('aria-pressed', String(on));
    try { localStorage.setItem(SOUND_KEY, on ? 'on' : 'off'); } catch {}
  }

  // The music starts as the page opens where the browser allows sound before
  // a click (most often when the visitor clicked through to this page), and
  // otherwise at the first click, tap or key.
  const wake = () => { if (soundOn) music.play(); };
  for (const type of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(type, wake, true);

  function start() {
    if (active) return;
    active = true;
    view.sunlit = true; // close-ups keep to the day side
    view.visitors = true;
    setPaused(false);
    root.hidden = false;
    root.classList.remove('is-here');
    root.classList.add('is-splash');
    document.body.classList.add('is-touring');
    if (onToggle) onToggle(true);
    // The first stop flies while the title card is up.
    index = 0;
    fill(0);
    splashLines.forEach((el) => el.classList.remove('is-said'));
    staged = false;
    phase = 'splash';
    elapsed = 0;
    narrate(introLines());
    firstLineAt = clock + FIRST_LINE_MS;
    unlockVoice();
    music.become('show');
    music.play(); // already playing, most often: then this does nothing
    music.opening();
    last = performance.now();
    frames = everyFrame(tick);
    $('tour-pause').focus({ preventScroll: true });
  }

  // Ends the show where it is: the panel already shows the stop it was on.
  function stop() {
    if (!active) return;
    active = false;
    phase = 'off';
    frames();
    narrate([]);
    music.hold(false); // the music plays on after the show
    music.duck(false);
    music.become('page');
    view.drift(false);
    view.sunlit = false;
    view.visitors = false;
    root.hidden = true;
    root.classList.remove('is-splash', 'is-here', 'is-paused');
    document.body.classList.remove('is-touring');
    if (onToggle) onToggle(false);
    $('tour-start').focus({ preventScroll: true });
  }

  // One sound a stop, for the move that matters: the dive in to a body (not
  // the pull out and turn before it), or else the stop's first move. The
  // first stop flies under the title card, which has its own.
  view.onMove = (kind, ms) => {
    if (!active || phase === 'splash' || sounded) return;
    if (TOUR_STOPS[index].body && kind !== 'in') return;
    sounded = true;
    music.move(kind, ms);
  };

  $('tour-start').addEventListener('click', start);
  $('tour-exit').addEventListener('click', stop);
  $('tour-pause').addEventListener('click', () => setPaused(!paused));
  $('tour-next').addEventListener('click', () => go(index + 1));
  $('tour-back').addEventListener('click', () => go(index - 1));
  $('tour-sound').addEventListener('click', () => setSound(!soundOn));
  $('sound').addEventListener('click', () => setSound(!soundOn));
  setSound(soundOn);

  return {
    start,
    stop,
    get active() { return active; },
  };
}
