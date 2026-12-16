# Master plan: make Constellations as visually impressive as it can be

Started 2026-12-15. This is a working document: edit it, reorder it, strike things out. It is done in steps, one at a time, each shipped before the next starts.

**Files in this folder**

| File | What it holds |
|---|---|
| `README.md` | This plan: the steps, their order, the open decisions, the log |
| [`bodies-and-sky.md`](bodies-and-sky.md) | Research: for every body and the sky, the best real data and the shading it enables |
| [`data-sources.md`](data-sources.md) | Research: tile servers, sky surveys, star catalogues, photographs, 3D models, live feeds, with licences and CORS |
| [`rendering-tech.md`](rendering-tech.md) | Research: what browsers and three.js support today (HDR, WebGPU, compressed textures, anti-aliasing, atmosphere libraries, WebXR) |
| [`animation-audit.md`](animation-audit.md) | The motion audit: eleven findings with exact fixes |

## The one finding that orders everything

**Far views already look good. Close views all blur.** Every map in the app is stretched 10 to 25 times past its own detail when you zoom in: Earth from the space station, Mars, the Moon, Mercury. A map is a printed photo; zoom past its dots and you get mush. Better shading cannot fix that. More dots can.

The fix is the one a maps app uses: fetch sharp tiles only for the patch in view. NASA serves them free, open to any website: Earth at 500 m a pixel (10 times sharper than the app's map), the Moon at 100 m, Mars at 232 m, Mercury at 166 m. One tile engine serves every body. That is step 1.

## The rules (already decided)

1. Never lower resolution, pixel ratio, geometry detail, bloom or texture size to gain smoothness.
2. Images only where they are data: spacecraft and survey imagery, public domain or CC BY, each credited in `src/data/NOTICE.md`. Modelled detail only below a map's own resolution, and the README's accuracy table says what is modelled.
3. No framework. No new npm dependencies without a decision (see Open decisions).
4. It must keep working on phones. An 8192-wide colour map costs about 180 MB of graphics memory; that is the budget to watch.
5. One step at a time. Each step ends with tests passing, a build, screenshots before and after, and a push.

## The steps

Sizes: **S** under one session, **M** about one session, **L** several sessions.

### Done

- **2026-12-15, Earth under the station, part one** (`a71cd75`). 8k clouds with shadows, Sun glint on water, mountain shading, haze from the real path through the air, maps that load one by one. Oblique views are much better. Straight down is still blurry, which is what step 1 fixes.
- **2026-12-15, Step 1: sharp ground, the tile engine, Earth first.** Look straight down from the station and see coastlines, rivers, reefs and cities' shapes instead of a smear.
  - The engine is `src/scripts/tiles.js` (about 170 lines, no dependency): four levels of 4×4 tiles, each level a 2048² picture that wraps round as the station moves, so only the new edge loads. About 22 MB of graphics memory a level.
  - By day: NASA GIBS `BlueMarble_NextGeneration`, 500 m a pixel. By night: `VIIRS_Black_Marble` (2016), 500 m. Each set exists only while its side of Earth is in view.
  - The shipped maps stay as the first frame and the fallback if NASA's server is slow or down.
  - **Cost, measured:** 64 tiles, about 2 MB, when the station opens (about 3 seconds), then a row of 4 every half minute or so. The night set is about 21 MB (its tiles are PNG), fetched only if a visit reaches the night side, some 35 minutes in. No frame took longer with the tiles on than off.
  - **Not as planned:** Blue Marble on GIBS is one picture, not one a month, so the snow does not change with the date (corrected in `data-sources.md`).
  - **Left for later:** phones go without tiles until they are tested on one (`?tiles` in the address turns them on there). The clouds are still the 5 km map, so they now look soft over sharp ground, and one blocky patch in that map shows over Germany; real clouds are step 8.

### Step 2. Smooth motion (M)

**What you see:** no hitch when a dive starts, no camera landing in the wrong place, no snapping labels.

- Audit findings 1, 2, 3 and 5 first (visible glitches), then 4, 6, 7 and 9. Exact fixes are in `animation-audit.md`.
- Finding 5 is the big one: the dive's first frame compiles every shader and uploads every map. Decode pictures off the main thread, upload during the turn, compile ahead with `compileAsync`.
- No quality is traded: nothing gets smaller or coarser.

### Step 3. The same tile engine for the Moon, Mars and Mercury (M)

**What you see:** zoom in on the Moon and count craters; on Mars, see Valles Marineris sharp.

- NASA Solar System Treks tiles: Moon `LRO_WAC_Mosaic_Global_303ppd` (100 m), Mars `Viking_MDIM21_ClrMosaic` (232 m), Mercury `MESSENGER_MDIS_Basemap_BDR` (166 m, grey, tinted with the colour map already shipped).
- Works inside `mapFragment` in `closeup.js`; the shipped maps stay as fallback.
- **Risk:** the Treks terms page could not be found, though the layers are NASA's own (flagged in `data-sources.md`).

### Step 4. One light pipeline (M)

**What you see:** bright things glow like light, not like white paint. No banding in dark gradients. Smooth edges.

- Everything draws in linear light into one half-float picture with 4× multisampling, then one `finish()` step: highlight shoulder, sRGB, a fine dither. Today four shaders light display values and two copies of `toDisplay` exist.
- Stars as real brightness times a point-spread shape (a tight core plus a faint wide wing), so bright stars get white cores and coloured halos, and faint ones stop shimmering.
- Exposure that eases as a bright body fills the view, the way an eye or camera adapts.
- Wide-gamut (Display P3) output where the screen has it.
- Needs the three.js upgrade r170 → r187 for some of this (Open decision 2).

### Step 5. The real Milky Way, more stars, real deep-sky objects (L)

**What you see:** the Milky Way as measured, with the Magellanic Clouds and Andromeda; zoom in and more stars appear; zoom further and real photographs of nebulae and galaxies sit where they truly are.

- Milky Way: NASA SVS Deep Star Maps `milkyway_2020` (Gaia-based, bright stars already removed so it layers under the app's own stars), baked to a cube map. Replaces the drawn band, and is cheaper to draw.
- Deeper stars: AT-HYG to magnitude 10 (332,178 stars, same licence as the catalogue shipped today), loaded when you zoom in.
- Deep-sky photographs: ESO, NOIRLab, ESA/Webb and STScI images (CC BY 4.0 or free use) placed by their own sky-position metadata: Orion Nebula, Pleiades, Andromeda, the Magellanic Clouds, a few dozen Messier objects.
- Optional: zoom anywhere into a real photographic survey (HiPS tiles). The best-looking one (DSS2) is non-commercial share-alike; see Open decision 4.

### Step 6. Real relief on the airless bodies (M)

**What you see:** long true shadows creeping across craters at the terminator; a full Moon that brightens toward its centre the way the real one does.

- Moon: 8k colour, heights at 16 to the degree (16× finer than now), a baked horizon map so crater rims cast real shadows, the opposition surge, earthshine on the night side.
- Mars: MOLA heights. Mercury: MESSENGER heights (a 506 MB download to process, once).
- Fix found on the way: `moon-relief.webp` packs two numbers into one colour picture and loses fine detail; split it into two grey files as Earth's now are.

### Step 7. Rings, giants and their moons (L)

**What you see:** Saturn's rings with real gaps and the right glow when backlit; Io, Europa, Ganymede, Callisto and Triton as photographed instead of flat colours.

- Rings: opacity and shadow from the real light path through them; Cassini's measured ring profile at 10 km; a forward-scatter glow when the Sun is behind.
- Moons: USGS mosaics. Honesty flags apply: Io's and Triton's are false colour, and four mosaics have sunlight baked in (details in `bodies-and-sky.md`).
- Titan: a haze shell, since to the eye it is featureless.
- Neptune: correct the colour (2024 work shows it pale, close to Uranus, not deep blue).
- Haumea's measured ring. The Sun's granules at their real size.

### Step 8. Earth alive (L)

**What you see:** the station where it really is right now, over real weather, with the aurora glowing at the poles.

- The station's real position from public orbit data (CelesTrak), with a small orbit calculation written in-house.
- The aurora oval from NOAA's live forecast, drawn as a glow at 100 km.
- Recent real clouds from GIBS (GOES GeoColor, about an hour old; or the daily satellite photo for the date shown).
- A fuller atmosphere: precomputed scattering tables instead of the one-line model shipped today, if the simple model shows its limits.
- Volumetric clouds are possible but costly on phones; a ready library exists but breaks rule 3 (Open decision 3).

### Step 9. Real spacecraft (M)

**What you see:** NASA's own models of JWST, Hubble, Voyager, Cassini and Juno crossing the sky in YOLO mode, in place of simple shapes.

- NASA's glTF models are 0.3 to 9 MB each, free to use, and three.js already ships the decoder.
- The space station: NASA's detailed model is 96 MB, too big to ship as it is; the small one has no textures. Keep the hand-built station unless a cut-down version of NASA's looks better (Open decision 5).

### Step 10. Compressed textures (M, only if still needed)

- KTX2 cuts graphics memory 4 to 8 times, which makes large maps safe on phones. three.js ships the decoder.
- After steps 1 and 3 most big maps become small fallbacks, so this may not be needed. Decide then.

### Step 11. WebGPU and true HDR (L, last)

**What you see:** on an HDR screen (a recent MacBook or iPhone), stars and the Sun shine brighter than the page's white.

- True HDR output only exists through three.js's WebGPU renderer. Confirmed in Chrome; Safari's support is disputed between Apple's notes and MDN, so it needs a test on a real device first.
- It means rewriting every custom shader in three's node language, and three's own manual still calls that renderer experimental. So: a one-day spike first, and only after everything above.

### Step 12. New ways in (M each, pick any)

- **Point your phone at the sky:** the view follows the phone, using its motion sensors.
- **VR:** stand inside the star field on a Quest or Vision Pro.
- **Events as tour stops:** eclipses and moon-shadow transits on Jupiter on their real dates.
- Small interface polish: the panel easing in, the photo crossfading in, the sky fading up on first load.

## Open decisions

Each has a lean. Change any of them.

| # | Decision | Lean | Why |
|---|---|---|---|
| 1 | May the page fetch tiles from NASA's servers at run time? | **Decided by Alex, 2026-12-15: yes, with the shipped maps as fallback** | It is the only route to sharp close views. The page still works if NASA is down, just softer |
| 2 | Upgrade three.js r170 → r187? It changes the lockfile | **Yes, as its own small step before step 4** | Rated safe; needed for parts of step 4 and all of steps 10 and 11 |
| 3 | Allow new npm dependencies (a ready atmosphere and cloud library needs two)? | **No** | The hand-written model already shipped is close; the library also fixes its own frame of reference, which fights the app's |
| 4 | Use non-commercial data (DSS2 sky survey, Gaia DR3 direct)? | **No. Share-alike (AT-HYG) yes** | The app already carries a share-alike star file; non-commercial terms sit badly on a portfolio |
| 5 | Replace the hand-built station with NASA's model? | **Keep ours for now** | NASA's good one is 96 MB; revisit in step 9 |
| 6 | Do the WebGPU rewrite at all? | **Spike first, decide after step 10** | Large rewrite for one effect on some screens |

## Log

- **2026-12-15.** Step 1 built: NASA tiles under the station, by day and by night. Alex said yes to open decision 1. Checked in a desktop browser at 1400×900 over the Bahamas, the Nile delta, New York by night, Germany and the edge of night. Not yet tested: a phone, with or without `?tiles`.
- **2026-12-15.** Plan written. Earth part one shipped (`a71cd75`). Research files added. GIBS tiles tested by hand. Not yet tested: Earth's new maps on a phone.
