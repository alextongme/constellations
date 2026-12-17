import './styles/main.css';
import sky from './data/sky.json';
import { createScene } from './scripts/scene.js';
import { constellationFacts, stripPosition } from './scripts/sky.js';
import { DWARF_PLANETS, PLANETS } from './scripts/planets.js';
import { SPIN_SECONDS, bodyFacts } from './scripts/bodies.js';
import { STATION, stationFacts } from './scripts/station-data.js';
import { createTour } from './scripts/tour.js';

const $ = (id) => document.getElementById(id);
const number = (n) => Math.round(n).toLocaleString('en-US');

const starCount = number(sky.stars.length);
$('star-count').textContent = starCount;
for (const el of document.querySelectorAll('.js-star-count')) el.textContent = starCount;

// The list, for people who would rather pick than tap: the Sun, the Moon and
// the planets out from the Sun, the dwarf planets, then the constellations A to Z.
// PLANETS is the ones in Earth's sky, so Earth goes in here, after Venus.
const WORLDS = ['Sun', 'Moon', ...PLANETS];
WORLDS.splice(WORLDS.indexOf('Venus') + 1, 0, 'Earth');
function group(label, options) {
  const el = document.createElement('optgroup');
  el.label = label;
  el.append(...options);
  return el;
}
const order = sky.constellations.map((c, i) => [c.name, i]).sort(([a], [b]) => a.localeCompare(b));
$('pick').append(
  group('Sun, Moon and planets', WORLDS.map((name) => new Option(name, `body:${name}`))),
  group('Dwarf planets', DWARF_PLANETS.map((name) => new Option(name, `body:${name}`))),
  group('Made by people', [new Option('International Space Station', `body:${STATION}`)]),
  group('Constellations', order.map(([name, i]) => new Option(name, String(i)))),
);

// One line in the middle of the screen: "Loading the sky" until the scene is
// drawing, then only when the sky cannot be drawn.
function skyStatus(text) {
  $('sky-status').textContent = text;
  $('sky-status').hidden = !text;
}

// The sky needs WebGL 2. Where the browser cannot start it, say so and hide
// the controls that would do nothing, instead of leaving them over a black page.
function startSky() {
  try {
    return createScene($('scene-container'), $('labels'), sky, { onSelect: show, onTime: showTime, onBody: showBody, onLost });
  } catch (error) {
    document.body.classList.add('no-sky');
    skyStatus('This sky is drawn with WebGL 2, and this browser could not start it. Turning on hardware acceleration, or trying another browser, may help.');
    throw error; // nothing below works without the scene
  }
}

function onLost(lost) {
  skyStatus(lost ? 'The graphics card stopped drawing the sky. It should come back in a moment; if it does not, reload the page.' : '');
}

const view = startSky();
skyStatus('');

// The clock for the planets and the Moon. Called every frame while playing,
// so the page is only touched when the text changes.
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
function setText(el, text) {
  if (el.textContent !== text) el.textContent = text;
}
function showTime(ms, playing) {
  const date = dateFormat.format(ms);
  setText($('time-date'), date);
  // Now only does something once the sky is on another day.
  $('time-now').disabled = date === dateFormat.format(Date.now());
  setText($('time-play'), playing ? 'Pause' : 'Play');
  $('time-play').setAttribute('aria-pressed', String(playing));
}
showTime(view.time, false);
$('time-play').addEventListener('click', () => view.play(!view.playing));
$('time-now').addEventListener('click', () => {
  view.resetTime();
  // Now has just switched itself off, so keep keyboard focus in the strip.
  if (view.playing) return;
  $('time-play').focus();
});
$('time-rate').addEventListener('change', (e) => view.setRate(Number(e.target.value)));

function show(index) {
  const panel = $('brief');
  if (panel.hidden) togglePanel(true);
  $('intro').hidden = index >= 0;
  $('detail').hidden = index < 0;
  $('body').hidden = true;
  $('pick').value = index >= 0 ? String(index) : '';
  if (index < 0) return;

  const c = sky.constellations[index];
  const facts = constellationFacts(sky, c);
  $('detail-abbr').textContent = c.id.toUpperCase();
  $('detail-name').textContent = c.name;
  $('detail-stars').textContent = String(facts.starCount);
  $('detail-brightest').textContent = `${facts.brightest.name || 'unnamed'} · magnitude ${facts.brightest.mag.toFixed(1)}`;
  $('detail-distance').textContent = `${number(facts.nearestLy)}–${number(facts.farthestLy)} light-years`;
  // One dot per star on a fixed light-year scale: a tight cluster means the
  // figure is a real group, a wide spread means it only lines up from Earth.
  $('detail-strip').replaceChildren(
    ...facts.distancesLy.map((ly) => {
      const dot = document.createElement('span');
      dot.className = 'strip__dot';
      dot.style.left = `${(stripPosition(ly) * 100).toFixed(2)}%`;
      return dot;
    }),
  );
  $('detail-note').textContent =
    `From Earth these stars make one flat shape. In space they are ${number(facts.nearestLy)} to ${number(facts.farthestLy)} light-years away, so from anywhere else the shape falls apart.`;
  updateModeButton();
}

function updateModeButton() {
  $('detail-mode').textContent = view.mode === 'sky' ? 'See it in 3D' : 'Back to the sky';
}

// The close-up card: the body's numbers, and what in the picture is real.
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const CLOUDS = ['Venus', 'Jupiter', 'Saturn', 'Uranus', 'Neptune']; // their maps show cloud tops
function showBody(name) {
  if (!name) {
    $('pick').value = '';
    show(-1);
    return;
  }
  syncMode(); // the first close-up starts late, once its module has loaded
  if ($('brief').hidden) togglePanel(true);
  const f = name === STATION ? stationFacts() : bodyFacts(name, view.time);
  $('intro').hidden = true;
  $('detail').hidden = true;
  $('body').hidden = false;
  $('body-kind').textContent = f.kind;
  $('body-name').textContent = f.title || name;
  $('body-day').textContent = f.day;
  $('body-year-row').hidden = !f.year;
  $('body-year').textContent = f.year ? `${f.year} around ${name === 'Moon' || name === STATION ? 'Earth' : 'the Sun'}` : '';
  $('body-tilt').textContent = f.tilt;
  $('body-width').textContent = f.width;
  $('body-distance-label').textContent = `From ${f.distanceFrom || 'Earth'}`;
  $('body-distance').textContent = f.distance;
  if (f.note) {
    $('body-note').textContent = f.note;
    return;
  }
  const many = f.moons.length > 1;
  const names = many ? `${f.moons.slice(0, -1).join(', ')} and ${f.moons.at(-1)}` : name === 'Earth' ? 'The Moon' : f.moons[0];
  const moons = f.moons.length === 0 ? ''
    : ` ${names} ${many ? 'are' : 'is'} where ${many ? 'they really are' : 'it really is'} on this date, at the real distance. Zoom out to watch ${many ? 'them' : 'it'} go round.`;
  const pair = name === 'Pluto' ? ' Charon is heavy enough that the two circle a point between them, above Pluto.' : '';
  const spin = reduceMotion.matches ? '' : `Spinning ${f.sped} times faster than real: one turn every ${SPIN_SECONDS / 60} minutes, slower as you zoom in.`;
  const real = f.poleKnown ? 'the shape, tilt and sunlight are real'
    : 'the size and sunlight are real, but no one has measured which way its pole points, so it is drawn upright to its orbit';
  let surface = 'The surface is drawn';
  if (CLOUDS.includes(name)) surface = 'The clouds are from spacecraft photographs, a portrait rather than today\'s weather';
  else if (name === 'Earth') surface = 'The land, sea and night lights are from Solar System Scope\'s maps, and the clouds are a portrait rather than today\'s weather';
  else if (name === 'Sun') surface = 'The side facing Earth is a recent photograph from NASA\'s Solar Dynamics Observatory, sunspots and all, and the far side is drawn';
  else if (name === 'Pluto') surface = 'The surface is from New Horizons photographs; the far south was in darkness and is filled in';
  else if (f.mapped) surface = 'The surface is from spacecraft photographs';
  $('body-note').textContent = `${spin}${moons}${pair} Drag to go round it. ${surface}; ${real}.`.trim();
}

$('body-back').addEventListener('click', () => {
  view.leaveClose();
  $('pick').focus();
});
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (tour.active) tour.stop();
  else if (!$('body').hidden) view.leaveClose(); // up close, or still turning toward a dive
});

function syncMode(mode = view.mode) {
  $('mode-sky').setAttribute('aria-pressed', String(mode !== '3d'));
  $('mode-3d').setAttribute('aria-pressed', String(mode === '3d'));
  updateModeButton();
}

function setMode(mode) {
  view.setMode(mode);
  syncMode(mode);
}

$('mode-sky').addEventListener('click', () => setMode('sky'));
$('mode-3d').addEventListener('click', () => setMode('3d'));
$('detail-mode').addEventListener('click', () => setMode(view.mode === 'sky' ? '3d' : 'sky'));

$('pick').addEventListener('change', (e) => {
  if (e.target.value.startsWith('body:')) {
    view.goTo(e.target.value.slice(5)); // into the sky view if in 3D
    syncMode();
    return;
  }
  const index = e.target.value === '' ? -1 : Number(e.target.value);
  const pick = () => {
    view.select(index);
    show(index);
  };
  if (view.mode === 'close') view.leaveClose(pick);
  else pick();
});

$('detail-back').addEventListener('click', () => {
  view.select(-1);
  show(-1);
  $('pick').focus();
});

// The arrow at the top left is the way back to wherever you were: from a
// close-up or a constellation, back to the sky; only from the sky itself, out
// to alextong.me (the link's own behaviour, set up in index.html). Caught on
// the way down, before the link's own listener.
function backTarget() {
  if (!$('body').hidden) return 'body-back';
  if (!$('detail').hidden) return 'detail-back';
  return null;
}
function labelBack() {
  const inside = backTarget();
  const name = inside ? 'Back to the sky' : 'Back to alextong.me';
  document.querySelector('.hud__back').setAttribute('aria-label', name);
  document.querySelector('.hud__back').title = name;
  // The word says where the button goes: back inside the app while a panel
  // is open, otherwise out to alextong.me.
  document.querySelector('.hud__back-word').textContent = inside ? 'Back' : 'alextong.me';
}
document.addEventListener('click', (e) => {
  const back = e.target.closest && e.target.closest('.hud__back');
  const target = back && backTarget();
  if (!target || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  e.stopPropagation();
  $(target).click();
}, true);
new MutationObserver(labelBack).observe($('brief'), { subtree: true, attributes: true, attributeFilter: ['hidden'] });
labelBack();

// Hide and show the panel. Focus moves to whichever button is left, so a
// keyboard user is never stranded on a button that just disappeared.
function togglePanel(open) {
  $('brief').hidden = !open;
  $('brief-open').hidden = open;
}
$('brief-close').addEventListener('click', () => {
  togglePanel(false);
  $('brief-open').focus();
});
$('brief-open').addEventListener('click', () => {
  togglePanel(true);
  $('brief-close').focus();
});

// A trackpad pinch reaches the page as a wheel event with ctrlKey set (Safari
// sends gesture events instead). The sky zooms on it, but only when the
// pointer is on the sky and no move is under way; anywhere else the browser
// zoomed the whole page and pushed the panel off screen. Keyboard page zoom
// (Cmd and +) still works.
window.addEventListener('wheel', (e) => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
for (const type of ['gesturestart', 'gesturechange']) {
  document.addEventListener(type, (e) => e.preventDefault());
}

// YOLO mode, the guided flight. The panel stays in step while it plays, so
// whatever stop the show ends on, the panel is already showing it.
const tour = createTour({ view, sky, show, syncMode, onToggle: updateInset });

// Keep the view centred in the sky the panel leaves open: beside it on wide
// screens, above it where it is a sheet along the bottom. In YOLO mode the
// panel is hidden; on phones the view sits above the show's card instead.
function updateInset() {
  const panel = $('brief');
  if (document.body.classList.contains('is-touring')) {
    const card = $('tour-card').getBoundingClientRect();
    return view.setInset(0, window.innerWidth <= 640 ? Math.max(0, window.innerHeight - card.top) : 0);
  }
  if (panel.hidden) return view.setInset(0, 0);
  const r = panel.getBoundingClientRect();
  const sheet = r.width > window.innerWidth * 0.6;
  view.setInset(sheet ? 0 : r.right, sheet ? window.innerHeight - r.top : 0);
}
const insetWatch = new ResizeObserver(updateInset);
insetWatch.observe($('brief'));
insetWatch.observe($('tour-card'));
window.addEventListener('resize', updateInset);

// Rhino home link: a mouse moving onto it starts the graze <animate> in its path.
// Touch and reduced motion get the colour change only.
document.addEventListener('pointerover', function (event) {
  var link = event.target.closest && event.target.closest('.rhino-link');
  if (!link || event.pointerType !== 'mouse' || link.contains(event.relatedTarget)) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var graze = link.querySelector('animate');
  var now = Date.now();
  if (!graze || !graze.beginElement || now - (link.grazedAt || 0) < 1600) return;
  link.grazedAt = now;
  graze.beginElement();
});
