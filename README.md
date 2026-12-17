# constellations

[![CI](https://github.com/alextongme/constellations/actions/workflows/ci.yml/badge.svg)](https://github.com/alextongme/constellations/actions/workflows/ci.yml)

The real night sky in your browser: the 8,724 stars you can see with your own eyes, each at its measured position, joined into the 88 official constellations, over the Milky Way, with the Moon, all eight planets and the five dwarf planets where they are today, and a clock you can run to watch them move. Press **3D** and every star moves out to its true distance, so you can watch the constellations fall apart. Built with Three.js.

**[Live Demo](https://alextong.me/constellations)**

![Orion picked in the sky view: its figure drawn in amber, with a card giving its 23 stars, its brightest star Rigel and its distances of 26 to 1,977 light-years](./docs/sky-orion.jpg)

## Features

- **The sky from Earth.** Drag to look around, scroll or pinch to zoom, or use the arrow keys.
- **Pick a constellation** by tapping its lines or choosing it from the list. Its card gives the number of stars in the figure, the brightest one, and how far away they are.
- **Visit the Sun, the Moon, a planet or a dwarf planet.** The list turns the sky to it and flies up close: a globe at its real shape and tilt, lit from the Sun's real side and spinning the right way, one turn every 2 minutes. Saturn has its rings and their shadow; Haumea is an egg; Earth, Mars, Jupiter, Saturn, Uranus, Neptune and Pluto have their big moons going round where they really are, and Pluto and Charon circle a point between them. Earth is in the list too, seen from 40° west of the Sun, with its clouds, its night lights and the Sun's glint on the sea.
- **Visit the International Space Station.** It is in the list too: a simple model on a real ISS orbit, over the day side of an Earth that turns and is lit as it really is at the time shown, all at real speed.
- **3D.** Every star flies out to its measured distance, the figure turns side-on, and the flat shape comes apart. The Sun is labelled, so you can see where Earth's view comes from.
- **Time.** Play runs the clock at a day, a week or a month a second, anywhere from 1800 to 2050, and Now jumps back. Each planet trails where it was over the last 90 days.
- **YOLO mode.** One button flies a narrated show through the sky: 11 worlds, 6 constellations and one galaxy in 21 stops. A narrator reads each card, with film-style subtitles along the bottom (Earth's stop is not recorded yet, so its card shows its words instead). Back, Pause, Next and Exit stay on screen, and the show runs the same with the sound off.
- **Music made in the browser.** Slow chords, a low drone and the odd high note are synthesised live, so there is no track to download. The music dips under the narrator, YOLO mode turns it into a brighter piece with a sound for each camera move, and the Sound button mutes it all.
- **The same on a phone.** Touch wording, 40px tap targets, and the panel becomes a sheet at the bottom with the view centred in the sky above it.
- **Reduced motion** is respected: no camera flights, and figures appear at once instead of drawing themselves.

![Orion in 3D: its stars fly out to their true distances and the flat figure stretches into long lines](./docs/sky-3d.gif)

## How accurate is it?

The stars are real. The constellation figures are a convention. The Milky Way is NASA's map of it.

| Part | Real or modelled | Where it comes from |
|------|------------------|---------------------|
| Which stars | Real | Every star in the HYG catalog brighter than magnitude 6.5, about the faintest a person sees on a dark night |
| Positions | Real, measured | HYG v4.1, from ESA's Hipparcos satellite (1989–1993) for nearly all these stars |
| Distances | Real, measured by parallax | The same. Far stars have wide error bars, and 10 stars with no usable parallax stay in the sky view but fade out in 3D |
| Colours | Real, converted | Each star's measured B−V colour index, turned into a surface temperature (Ballesteros 2012) and then a blackbody colour |
| Brightness | Real light, modelled blur and exposure | Each star gives out the light its apparent magnitude says, 2.5 times more for each magnitude brighter. That light is spread by a modelled blur, a tight core and a faint wide wing, the way a lens or an eye scatters it, so bright stars burn white with their colour in a halo. In 3D, m = M + 5 log₁₀(d / 10 pc) from where the camera is, plus about 3 magnitudes of exposure so distant stars still show; their order is unchanged. When a lit body fills a close-up, the sky behind it dims, to 35% at most, the way an eye or a camera adapts: modelled, not measured |
| Constellations | Official list, common drawing | The 88 IAU constellations. The IAU fixes their names and boundaries, not stick figures; the lines are d3-celestial's, matched to catalog stars |
| Milky Way band | Measured, colour approximate | NASA SVS Deep Star Maps 2020, built from Gaia star counts with the bright stars taken out, so it sits under the app's own stars. Includes the Magellanic Clouds; the Andromeda galaxy is not in it. Its brightness is scaled to suit the screen and its colours were balanced by eye at NASA. A drawn band shows for the first moment, until the map has loaded, or if it never does |
| Planets | Real, computed | All eight, from JPL's approximate orbital elements (Standish, valid 1800–2050) and Meeus's magnitude formulas, for now or any date the clock is run to. Trails show the last 90 days. Checked against JPL Horizons: within 8 arcminutes and 0.2 magnitudes. Neptune is shown though too faint to see |
| Dwarf planets | Real, computed | Ceres, Pluto, Haumea, Makemake and Eris, from orbital elements fitted here to JPL Horizons' every 5 years from 1800 to 2050, and the H, G magnitude system with JPL's values. From Earth the fit stays within 12 arcminutes of JPL's orbits, except Ceres, which Jupiter pulls up to 27 arcminutes off its average orbit. Checked against JPL Horizons in 1900, 2026 and 2050: within 10 arcminutes and 0.05 magnitudes |
| Moon | Real, computed | Schlyter's method (a Kepler orbit plus the 17 largest solar perturbations), from the Earth's centre, so up to a degree off what one place on Earth sees. Lit from the Sun's real direction, so the phase is real. Within 4 arcminutes of JPL Horizons. Its night side glows faintly with earthshine, most at new Moon, when Earth seen from the Moon is full; how bright is modelled |
| Sun | Real, computed | From Earth's orbit, the same elements as the planets, at its true width. The sky stays dark around it |
| Close-ups | Real shape and spin; photographed maps for most | Poles, spin rates and radii from the IAU Working Group on Cartographic Coordinates and Rotational Elements (2015 report; Mars from 2009). Tilts come out within 0.1° of the published values. Dwarf planets from the latest measurements: Ceres's shape from Dawn, Haumea's pole and shape from its 2017 occultation, Eris locked to its moon Dysnomia (2023); Makemake's and Eris's poles are unmeasured, so they stand upright to their orbits. The spin is sped up to one turn in 2 minutes, and slows as you zoom in so the ground crosses the screen at the same pace. The Moon, the planets, Pluto and Charon wear maps made from spacecraft photographs, loaded when the body is picked; the Moon and Mars are also shaded by NASA's measured heights (LOLA for the Moon, 1.9 km a pixel; MOLA for Mars, 3.7 km), and the Moon's mountains and crater walls cast their shadows from the Sun's real direction, worked out from those heights out to about 300 km away. Near full Moon its ground brightens toward the point opposite the Sun (the opposition surge), with the strength fitted to telescope measurements by Helfenstein and Veverka (1987), and the view adapts to it half way, as an eye would: modelled. On the Moon's night side, Earth's light (earthshine) is modelled from Earth's phase, size and distance and its measured reflectivity, then brightened 500 times so it shows on a screen about as the eye sees it beside a crescent. Zoomed in on the Moon, Mercury and Mars, the ground sharpens with NASA's photograph tiles (Solar System Treks: the Moon from LRO's wide-angle camera, 100 m a pixel; Mercury from MESSENGER, about 234 m; Mars from Viking, about 326 m), fetched a tile at a time as you look; if NASA's server does not answer, the maps stay. The tiles give the fine detail and the maps keep their colour and tone. Where a tile shows, its light and shadows are as photographed, not the Sun's real direction today, and the height shading and the Moon's shadows give way to them. So on the Moon the tiles start only where the screen needs ground finer than the shipped maps, 1.3 km a pixel, and on Mars finer than its heights. The cloud maps of Venus and the giants are a portrait, not today's weather, and Solar System Scope says its colours are slightly saturated and its unmapped gaps filled in. Pluto's and Charon's far south was in darkness during the New Horizons flyby and is filled in. The Sun, Ceres, Haumea, Makemake, Eris and the other moons are shaders. Moons cast shadows on their planet and go dark in its shadow, and Saturn's rings, and the shadow they cast, follow Solar System Scope's ring map. 13 moons, among them the biggest of each planet and Charon, from JPL Horizons positions on 10 Dec 2026, moved along circles at their real periods; Pluto and Charon go round their shared centre of mass. Earth is drawn as it is under the space station (next row), from the same maps but without NASA's tiles, so a pixel of it is 5 km of ground; it turns by the IAU's sidereal time, is taken as round (it is squashed by a third of one percent), and its Moon is the sky's own Moon, in the same place in both. Earth is nowhere in its own sky, so its view starts 40° west of the Sun, a choice and not a measurement |
| Space station | Real orbit, not its real place | A 51.6° orbit about 415 km up, with the period that height gives (Kepler's third law, about 93 minutes), from NASA's ISS facts. Its real place needs fresh orbit data every few days, so each visit puts it 60° west of the point under the Sun, heading sunward. Earth wears Solar System Scope's day, night-lights and cloud maps, turns by the IAU's sidereal time and is lit from the Sun's real direction; time runs at real speed. Their maps of where the water is and which way the ground leans place the Sun's glint and shade the mountains. A pixel of those maps is 5 km of ground. Round the point below the station the land, the sea and the night lights are sharper: NASA's Blue Marble and Black Marble (2016) maps, down to 500 m a pixel, fetched from NASA's GIBS service a tile at a time as the station flies (not yet on phones); if NASA's server does not answer, the 5 km maps stay. Blue Marble is one cloud-free picture, so its snow does not follow the seasons. The grain finer than the 5 km maps (it gives way to the tiles), the roughness of the sea, the clouds' height (5 km) and the air's haze are modelled, not measured. When the time shown is now, the aurora glows round the poles from NOAA's live OVATION forecast (refreshed every minute, fetched every five); its chance at each place sets its brightness, and the heights it glows at (green from about 100 km, faint red above 200) are modelled. The station is kept in daylight, so the aurora is seen only near Earth's edge (in December, from about 2 to 25 minutes into a visit), and only faintly. Any other time shown, or if NOAA does not answer, there is none. The station is a simple model, built to size in metres from NASA's layout drawings |
| Passing craft (YOLO mode) | Not real | Now and then a spacecraft crosses the sky in YOLO mode: a Voyager-style probe or a capsule. Drawn by the program, not at any real position. Decoration only: no label or claim |
| Not shown | | Most moons, the asteroids and comets, the stars too faint to see, and where the space station really is right now |

Some numbers from the data: the nearest star is Alpha Centauri at 4.3 light-years, half the stars are farther than about 395, and the farthest is about 3,200, all within our own corner of a galaxy 100,000 light-years across. Orion's stars run from 26 to 1,977 light-years away.

## How it works

The 3D view is one number. Every star is uploaded to the GPU once with two positions: `aSky`, its direction on the sky, and `aSpace`, where it really sits in space. The vertex shader draws it at `mix(aSky, aSpace, uMix)`, and pressing **3D** animates the uniform `uMix` from 0 to 1. Brightness blends the same way, from the apparent magnitude seen from Earth to the magnitude seen from wherever the camera is. The constellation lines read the same `uMix`, so all 8,724 stars move in a single draw call, the figures move with them, and the CPU does no per-star work. The shaders are in [`src/scripts/scene.js`](./src/scripts/scene.js).

The close-ups load only when they are first picked: `closeup.js` (11 KB gzipped) for a body and `station.js` (11 KB, as of December 2026) for the space station. That took the script the page starts with from 1,016 KB to 977 KB minified, 323 KB to 311 KB gzipped, measured with `npm run build`. The saving is small because three.js (about 127 KB gzipped) and the star catalogue (150 KB) are most of what is left, and both are needed for the first frame.

## Data and licences

- **Stars:** [HYG Database v4.1](https://github.com/astronexus/HYG-Database) by David Nash, CC BY-SA 4.0.
- **Constellation lines and labels:** [d3-celestial](https://github.com/ofrohn/d3-celestial) by Olaf Frohn, BSD-3-Clause.
- **Planet maps:** [Solar System Scope](https://www.solarsystemscope.com/textures/) (Mercury, Venus, Earth with its night lights, clouds, water and relief, Mars, Jupiter, Saturn and its rings, Uranus, Neptune), CC BY 4.0.
- **Earth close under the space station:** tiles fetched as the page runs from NASA's [Global Imagery Browse Services (GIBS)](https://nasa-gibs.github.io/gibs-api-docs/): Blue Marble (MODIS) and Black Marble (VIIRS, Suomi NPP, 2016). NASA imagery, free to use.
- **The aurora under the space station:** NOAA Space Weather Prediction Center's live [OVATION aurora forecast](https://www.swpc.noaa.gov/products/aurora-30-minute-forecast), fetched as the page runs. Public domain.
- **Moon, Mercury and Mars close in:** tiles fetched as the page runs from NASA's [Solar System Treks](https://trek.nasa.gov/): the LRO WAC global mosaic (Moon), the MESSENGER MDIS basemap (Mercury) and the Viking MDIM 2.1 colour mosaic (Mars). NASA imagery, free to use.
- **Moon, Pluto and Charon maps:** NASA ([CGI Moon Kit](https://svs.gsfc.nasa.gov/4720), [Pluto](https://science.nasa.gov/resource/pluto-global-color-map), [Charon](https://science.nasa.gov/photojournal/global-map-of-plutos-moon-charon/)), public domain. `scripts/textures.py` resizes them into `public/textures/`.
- **Mars heights:** NASA Mars Global Surveyor's laser altimeter ([MOLA MEGDR](https://pds-geosciences.wustl.edu/missions/mgs/megdr.html)), public domain. `scripts/textures.py` turns them, and the Moon's LOLA heights, into slopes and skylines.
- **Milky Way:** [NASA SVS Deep Star Maps 2020](https://svs.gsfc.nasa.gov/4851) (NASA/Goddard Space Flight Center Scientific Visualization Studio; Gaia DR2, ESA/Gaia/DPAC), public domain. `scripts/build-milkyway.mjs` turns `milkyway_2020_4k.exr` into six cube faces in `public/textures/milkyway/` (needs `cwebp`: `brew install webp`).
- `src/data/sky.json` is derived from HYG, so it is shared under **CC BY-SA 4.0**. The code is MIT. Full notices: [src/data/NOTICE.md](./src/data/NOTICE.md).

### Rebuilding the data

Only needed when the catalogs change; the app reads the committed `sky.json`.

```bash
mkdir -p /tmp/skydata && cd /tmp/skydata
curl -LO https://raw.githubusercontent.com/astronexus/HYG-Database/main/hyg/CURRENT/hygdata_v41.csv
curl -LO https://raw.githubusercontent.com/ofrohn/d3-celestial/master/data/constellations.json
curl -LO https://raw.githubusercontent.com/ofrohn/d3-celestial/master/data/constellations.lines.json
cd - && node scripts/build-sky.mjs /tmp/skydata
```

It prints the star count, the number without a distance, and any line vertex it could not match to a star within half a degree (there should be none).

## Tech Stack

- **Three.js**: custom shaders for the stars, the figures and the Milky Way, so 8,724 stars draw in one call
- **Web Audio API**: the music and sound effects, synthesised in the browser
- **Vite**: dev server and build
- **Vercel**: hosting, deployed on every push to `master`
- Vanilla JS and CSS, no framework

## Run it locally

```bash
git clone https://github.com/alextongme/constellations.git && cd constellations
npm ci
npm run dev
```

`npm run build` writes the site to `dist/`, and `npm run preview` serves that build.

## Tests

```bash
npm test
```

133 tests on Node's built-in test runner, no extra dependencies. The strongest are the checks against JPL Horizons: the planets, the five dwarf planets and the Moon are compared with Horizons' positions and magnitudes (and, for the Moon, its phase and width) on dates from 1900 to 2050, and Jupiter and Saturn must meet at the 2020 great conjunction. The rest check:

- **Close-ups:** each body's tilt and spin period against the published values, Haumea's, Makemake's and Eris's poles, Pluto and Charon going round the point between them, every moon back at its start after one orbit, and Earth turned as it is under the space station with its Moon where the sky's is.
- **Space station:** a 51.6° orbit that starts in sunlight heading sunward, goes round in about 93 minutes, and an Earth that turns once a sidereal day. The aurora: NOAA's forecast read into the right place on the grid, and drawn only for the present with a fresh forecast.
- **YOLO mode:** every stop names a body or constellation the sky has, and has its card, title, narration clip and subtitles in order (but for stops not recorded yet); the tour starts and ends facing the centre of the galaxy.
- **Data and sky maths:** 88 constellations, every line points at a real star, only naked-eye stars, the numbers the page quotes (Orion, Alpha Centauri, the farthest and median distances), the galactic centre and pole land where they should, and star colours stay in range.
- **The page:** the arrow keys turn the view, `index.html` has every element the scripts look up, and the link-preview image gets a full address in the build.

CI runs them and the build on each push.

## Architecture

See [REVAMP.md](./REVAMP.md) for the architecture decisions and tradeoffs.

## Status

Live and maintained. First built in June 2020 as a Three.js exercise, rebuilt as the real night sky in December 2026.

## License

Code: [MIT](./LICENSE). Star data (`src/data/sky.json`): CC BY-SA 4.0, see [src/data/NOTICE.md](./src/data/NOTICE.md).

---

Built by [Alex Tong](https://alextong.me/?utm_source=github&utm_medium=bio&utm_campaign=evergreen&utm_content=footer).
