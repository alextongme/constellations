// YOLO mode: the stops of the guided flight, in order. No Three.js or DOM
// here, so the tests check every name against the data in Node.
//
// Each stop is one of:
//   { home: true }                  the sky view, facing the centre of the galaxy
//   { body: 'Saturn' }              a close-up, as if picked from the list
//   { constellation: 'Orion' }      the figure drawn in the sky view
//   { constellation, mode: '3d' }   the same figure from the side, in 3D
//   { mode: '3d' }                  the whole cloud of stars in 3D
// and carries the card: a kicker, a title, the fact, and an optional big
// figure (stat) with its label. text and stat may be functions of the
// constellation's measured facts (sky.js constellationFacts), so the numbers
// on screen come from the same data the panel uses.
//
// Every fact is checked against NASA or the paper it comes from; where
// sources disagree (how long the Sun's energy takes to get out), the text
// says so rather than picking one.

const number = (n) => Math.round(n).toLocaleString('en-US');

export const TOUR_STOPS = [
  {
    home: true,
    kicker: 'Where you are looking',
    title: 'The heart of the Milky Way',
    text: 'You are facing the centre of our galaxy, 26,000 light-years away behind Sagittarius. A black hole four million times the mass of the Sun sits there. The light from there set out during the last Ice Age.',
    stat: '4 million',
    statLabel: 'Suns’ worth of black hole',
  },
  {
    body: 'Sun',
    kicker: 'Our star',
    title: 'The Sun',
    text: 'The sunlight on your face left the Sun eight minutes ago. Before that, its energy spent tens of thousands of years, by some estimates over 100,000, bouncing its way out from the core.',
    stat: '99.8%',
    statLabel: 'of all the mass in the Solar System',
  },
  {
    body: 'Mercury',
    kicker: 'Planet',
    title: 'Mercury',
    text: 'On average, Mercury is Earth’s closest planet. Not Venus. It is the closest planet to every other planet too, because it never strays far from the Sun. And it has ice, in polar craters sunlight never reaches.',
    stat: '88 days',
    statLabel: 'one year',
  },
  {
    body: 'Venus',
    kicker: 'Planet',
    title: 'Venus',
    text: 'Venus takes 243 Earth days to spin once, longer than its 225-day year. It spins backwards, so the Sun rises in the west. It is hotter than Mercury: hot enough to melt lead, day and night.',
    stat: '450°C+',
    statLabel: 'on the ground',
  },
  {
    body: 'Earth',
    kicker: 'Our planet',
    title: 'Earth',
    text: 'Earth is the only world known to have life, and the only one known to have liquid water on its surface. Right now it is carrying you round the Sun at about 107,000 km/h.',
    stat: '71%',
    statLabel: 'of its surface is ocean',
  },
  {
    body: 'Moon',
    kicker: 'Our moon',
    title: 'The Moon',
    text: 'The Sun is about 400 times wider than the Moon and about 400 times farther away, so the Moon covers it almost exactly. That coincidence is why we get total eclipses. The Moon is slowly drifting away, so one day they will stop.',
    stat: '3.8 cm',
    statLabel: 'farther from Earth every year',
  },
  {
    body: 'Mars',
    kicker: 'Planet',
    title: 'Mars',
    text: 'Sunsets on Mars are blue. Its fine dust sends blue light toward you around the setting Sun while the rest of the sky glows butterscotch. Its volcano Olympus Mons is about two and a half times as tall as Everest.',
    stat: '2.5×',
    statLabel: 'Everest: Olympus Mons',
  },
  {
    body: 'Jupiter',
    kicker: 'Planet',
    title: 'Jupiter',
    text: 'Jupiter is so heavy that it does not really orbit the Sun. The two circle a point just outside the Sun’s surface. It weighs more than twice as much as all the other planets put together.',
    stat: '9 h 55 min',
    statLabel: 'one day',
  },
  {
    body: 'Saturn',
    kicker: 'Planet',
    title: 'Saturn',
    text: 'Saturn is less dense than water. Its main rings are about 270,000 km across but mostly only about 10 metres thick, far thinner for their size than a sheet of paper.',
    stat: '10 m',
    statLabel: 'typical thickness of the rings',
  },
  {
    body: 'Uranus',
    kicker: 'Planet',
    title: 'Uranus',
    text: 'Uranus rolls round the Sun on its side. Each pole gets 42 years of sunlight, then 42 years of night. William Herschel, who found it in 1781, wanted to call it George’s Star, after his king.',
    stat: '98°',
    statLabel: 'tilt',
  },
  {
    body: 'Neptune',
    kicker: 'Planet',
    title: 'Neptune',
    text: 'Neptune was found with maths before anyone saw it. In 1846 Urbain Le Verrier worked out where it had to be, and it was there. Its winds reach 2,000 km/h, the fastest in the Solar System.',
    stat: '165 years',
    statLabel: 'one orbit: its first since we found it ended in 2011',
  },
  {
    body: 'Pluto',
    kicker: 'Dwarf planet',
    title: 'Pluto',
    text: 'Pluto has not finished one orbit since it was found in 1930: its first lap ends in 2178. In 2015 New Horizons found a heart on it, a plain of frozen nitrogen about 1,000 km wide.',
    stat: '248 years',
    statLabel: 'one Pluto year',
  },
  {
    constellation: 'Orion',
    kicker: 'Constellation · the hunter',
    title: 'Orion',
    text: 'Betelgeuse, the red shoulder, is so big that in the Sun’s place it would swallow every planet out to Mars. In 2019 it suddenly lost nearly two-thirds of its light: it had coughed out a cloud of dust.',
  },
  {
    constellation: 'Orion',
    mode: '3d',
    kicker: 'The same stars, from the side',
    title: 'Orion falls apart',
    text: (f) => `These are the same stars in 3D. They only line up from Earth: they are ${number(f.nearestLy)} to ${number(f.farthestLy)} light-years away. From almost anywhere else in space, there is no hunter.`,
    stat: (f) => `${number(f.farthestLy - f.nearestLy)} ly`,
    statLabel: 'from its nearest star to its farthest',
  },
  {
    constellation: 'Canis Major',
    kicker: 'Constellation · the great dog',
    title: 'Sirius, the Dog Star',
    text: 'Sirius is the brightest star in the night sky. It has a hidden partner, Sirius B: the burnt-out core of a star, as heavy as the Sun but squeezed to the size of Earth. A teaspoon of it would weigh about as much as a bus.',
    stat: '8.6 ly',
    statLabel: 'away: one of our nearest neighbours',
  },
  {
    constellation: 'Ursa Major',
    kicker: 'Constellation · the great bear',
    title: 'The Big Dipper is not a constellation',
    text: 'It is seven stars inside Ursa Major. Five of them were born together and still travel through space as a family. The other two are going their own way, so in about 100,000 years the Dipper will look quite different.',
    stat: '5 of 7',
    statLabel: 'stars moving together',
  },
  {
    constellation: 'Crux',
    kicker: 'Constellation · the Southern Cross',
    title: 'Crux',
    text: 'The smallest of all 88 constellations is on five national flags: Australia, Brazil, New Zealand, Papua New Guinea and Samoa. From most of the United States and Europe, it never rises.',
    stat: '1 of 88',
    statLabel: 'the smallest constellation',
  },
  {
    constellation: 'Ursa Minor',
    kicker: 'Constellation · the little bear',
    title: 'Polaris, the North Star',
    text: 'Polaris is only about the 48th brightest star. It matters because Earth’s axis points at it, and the axis slowly wobbles like a spinning top. In about 12,000 years, Vega will be the North Star.',
    stat: '26,000 years',
    statLabel: 'for one wobble of Earth’s axis',
  },
  {
    constellation: 'Andromeda',
    kicker: 'Constellation · the princess',
    title: 'A whole galaxy, by eye',
    text: 'In Andromeda is a faint smudge you can see without a telescope: the Andromeda Galaxy, about a trillion stars. The light reaching you tonight left it before our species existed.',
    stat: '2.5 million ly',
    statLabel: 'away',
  },
  {
    mode: '3d',
    kicker: 'Zooming out',
    title: 'All of this is our back yard',
    text: 'Every star here is within about 3,200 light-years of us. The Milky Way is about 100,000 light-years across. Shrink it to a dinner plate, and everything in this sky fits in a bubble about the size of a marble.',
    stat: '100–400 billion',
    statLabel: 'stars in the Milky Way',
  },
  {
    home: true,
    kicker: 'That’s the show',
    title: 'Now you drive',
    text: 'Drag to look around, pick anything from the list, or press Play to run time. The planets are where they really are today.',
  },
];

// The narration: public/audio/narration/<name>.mp3, recorded line by line.
// The title card says the three INTRO lines. Each stop says <name>-title as
// its card comes up and <name>-fact once the camera lands. The words are in
// docs/narration-script.md. A clip that is not there leaves its card on the
// reading-time clock, with its words on the card. Earth joined after the
// others were recorded, so it is 04b and nothing after it is renumbered.
export const INTRO_VOICE = ['00-intro-1', '00-intro-2', '00-intro-3'];
export const VOICE_FILES = [
  '01-milky-way', '02-sun', '03-mercury', '04-venus', '04b-earth', '05-moon', '06-mars', '07-jupiter',
  '08-saturn', '09-uranus', '10-neptune', '11-pluto', '12-orion', '13-orion-3d', '14-sirius',
  '15-big-dipper', '16-crux', '17-polaris', '18-andromeda', '19-zoom-out', '20-outro',
];

// The card's words, with any measured numbers filled in. facts is the
// constellation's constellationFacts(), or null for the other stops.
export function cardFor(stop, facts) {
  const fill = (v) => (typeof v === 'function' ? v(facts) : v || '');
  return { kicker: stop.kicker, title: stop.title, text: fill(stop.text), stat: fill(stop.stat), statLabel: stop.statLabel || '' };
}

// How long a card stays up once the camera has arrived: an easy reading
// pace for its words, never a blink, never a wait.
export function dwellMs(card) {
  const words = `${card.title} ${card.text} ${card.stat} ${card.statLabel}`.split(/\s+/).filter(Boolean).length;
  return Math.min(12000, Math.max(6500, 1500 + words * 210));
}
