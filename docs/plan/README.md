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

The fix is the one a maps app uses: fetch sharp tiles only for the patch in view. NASA serves them free, open to any website: Earth at 500 m a pixel (10 times sharper than the app's map), the Moon at 100 m, Mars at about 326 m, Mercury at about 234 m. Step 1 built the tile engine for Earth. The other bodies need it widened first (step 3).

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
  - **Left for later:** ~~phones go without tiles until they are tested on one~~ (on for phones after the phone test, 2026-12-16, and off again the next day: phones go without NASA tiles so flying stays smooth, see the Log). The clouds are still the 5 km map, so they now look soft over sharp ground, and one blocky patch in that map shows over Germany. Live clouds were dropped by the audit (see step 8), so this stays until a better cloud map is found.
- **2026-12-16, Step 5a: the real Milky Way.** NASA's Gaia-based map replaces the drawn band, with the Large and Small Magellanic Clouds in their places. Six 1024² WebP faces, about 1.9 MB in all, built by `scripts/build-milkyway.mjs`; the drawn band shows until they load and fades out over 1.5 s. **Not as planned:** the Andromeda galaxy is not in NASA's map (its spot is as dark as the sky around it), so it waits for step 5c.
- **2026-12-15, Step 2a: three motion glitches** (`a3ac0dc`). Audit findings 1, 2 and 3: the flight out of a close-up lands on the body, a pick or button pressed during the flight out is kept and runs on landing, and the sky's lines and labels fade instead of snapping when a dive turns round. The dead Back button it left behind is fixed too (`9ca45bd`). Details and what was not tested are in the Log.

### Build order

Set by the audit of 2026-12-15 (see the Log). Step numbers are kept from the first draft so older notes still match. This table is the order.

| Order | Step | Size | Why here |
|---|---|---|---|
| ~~1~~ | ~~5a. The real Milky Way~~ | S to M | Done 2026-12-16 |
| ~~2~~ | ~~Phone test~~ | S | Done 2026-12-16: tiles on for phones, bloom stays off |
| ~~3~~ | ~~2b. The hitch when a dive starts~~ | M | Done 2026-12-16; passed Alex's iPhone check the same day |
| 4 | 3. Tiles for Mars, Mercury and the Moon | L | Built 2026-12-16; waiting for Alex's check |
| 5 | 4. Stars as light | M | Built 2026-12-16; waiting for Alex's check |
| 6 | 8. The aurora | S | |
| 7 | 6. Real relief on the Moon and Mars | M | Built 2026-12-16; waiting for Alex's check |
| after | 5b, 5c, 7, 9, 12 | | Pick any |

### Phone test (S)

**What you learn:** whether tiles and bloom can be switched on for phones.

- Open the app on a real phone, with and without `?tiles` in the address. Note memory, frame times and anything that looks wrong.
- Today both tiles and bloom are off on touch screens (`(pointer: fine)` in `station.js` and `scene.js`), so step 1 is desktop-only until this is done.
- **Done 2026-12-16** (see the Log). Tiles were turned on for phones, then off again on 2026-12-17 so flying stays smooth (Alex: plainer is fine on a phone). Bloom stays off: it had already been measured on a phone (a quarter more time each frame, per `scene.js`), so "never tried" was wrong.
- **Test from the app's own address.** alextong.me/constellations is the portfolio's wrapper page and shows the app in a frame at `/constellations/index.html`; anything added to the wrapper's address (`?tiles`) never reaches the app.

### Step 2b. The hitch when a dive starts (M)

**What you see:** no stall on the first frame of a dive.

- Audit finding 5. Take a Performance recording first: the finding came from reading code and has not been measured.
- **Worse on a phone (phone test, 2026-12-16):** on an iPhone 14 Pro, picking the station or anything from the list freezes the screen, then shows the end of the flight; the fly-in never plays.
- Step 1 added to it: each tile handed to the graphics card rebuilds the smaller copies (mipmaps) of its level's whole 2048² picture, up to two a frame.
- The fix: decode pictures off the main thread, upload during the turn, compile ahead with `compileAsync`. All three are in the three.js already installed (r170).
- No quality is traded: nothing gets smaller or coarser.
- Optional afterwards, any order: findings 4, 6, 7, 9, then 8, 10 and 11.
- **Done 2026-12-16** (see the Log): station 1684 → 42 ms, Mars 150 → 9, Moon 58 → 9 on desktop. **Passed Alex's iPhone check on 2026-12-16.** The optional findings are not done.

### Step 3. Tiles for Mars, Mercury and the Moon (L)

**What you see:** zoom in on Mars and see Valles Marineris sharp; on Mercury and the Moon, count craters.

- **Built 2026-12-16** (see the Log), waiting for Alex's check. What was measured and chosen:
  - **The view.** At its closest (1.25 radii from the middle, a 30° view) a 1400×900 screen sees 3.9° either side top to bottom, 6.2° across and 7.6° to the corners. At twice the pixels it needs about 234 pixels a degree; the Moon's sharpest level gives 364, the one below 182.
  - **The windows.** Moon 16×16 tiles (4096², 22 MB a level with its smaller copies), Mercury and Mars 12×12 (3072², 12.6 MB). All keep one channel: the Moon and Mercury are grey, and Mars keeps its red, where the Viking mosaic's fine detail is.
  - **Fewer levels at once.** Only two levels are wanted at a time: the coarsest at least 0.9 times as sharp as the screen, and the one below it. Each is made when first wanted and freed 3 s after it stops being wanted, so the Moon holds about 45 to 67 MB at most. Only tiles on the screen are fetched, none while the view moves fast, and none while the shipped map is sharp enough (Mars at its opening view asks for nothing).
  - **Tone.** The tiles' brightness differs a lot from the shipped maps (the Moon's WAC mosaic is darker, Viking's Mars browner). A tile adds only its detail: the shipped map times the tile divided by the tile blurred to the map's sharpness. The colour stays the shipped map's.
  - **The spin.** One turn in 2 minutes moved the ground 3° a second at the closest view, about 60 tiles a second. The close-up's clock now slows as the camera closes in, so the ground crosses the screen at the same pace at any height.
- **Widen the engine first.** `tiles.js` is fixed at 512 px tiles on NASA's Earth grid. NASA Solar System Treks tiles are 256 px on a different grid (2 across by 1 down at the first level). Make tile size and grid part of each set.
- **The window is too small for a close-up.** At its closest the close-up sees about 7.7° of the Moon top to bottom; the sharpest 4×4 window of 256 px tiles covers 2.8°. Under the station it is the other way round: the window is 3.3 times the view. So the window must be 3 to 4 times wider (about 50 to 90 MB of graphics memory a level against 22 MB now), or use fewer levels. Measure before choosing.
- A visitor drags a close-up freely, so the window moves much faster than it does under the station.
- **Layers and their real sharpness:** Moon `LRO_WAC_Mosaic_Global_303ppd_v02`, 100 m. Mars `Mars_Viking_MDIM21_ClrMosaic_global_232m`, about 326 m. Mercury `Mercury_MESSENGER_MDIS_Basemap_BDR_Mosaic_Global_166m`, about 234 m (grey, tinted with the colour map already shipped). The Mars and Mercury servers stop one level short of what the layer names promise.
- **The tiles have sunlight baked in.** They are photographs, and crater shadows are part of them (seen in Moon, Mercury and Mars tiles). So where a tile shows, modelled relief shading fades out, and the README's accuracy table says the close-up light is as photographed. See Open decision 7.
- Works inside `mapFragment` in `closeup.js`; the shipped maps stay as fallback.
- **Risk:** the Treks terms page still cannot be found. The tiles come from a plain server with no cache header, and a wide window asks it for a few hundred tiles per close-up.

### Step 4. Stars as light (M)

**What you see:** bright stars with white cores and coloured halos; faint ones stop shimmering; the sky dims a little when a bright body fills the view.

- One `finish()` step replacing both copies of `toDisplay`: highlight shoulder, sRGB, a fine dither. Four shaders light display values today; make them light linear values first.
- Stars as real brightness times a point-spread shape (a tight core plus a faint wide wing).
- Exposure that eases as a bright body fills the view, the way an eye or camera adapts.
- **Dropped by the audit:** drawing everything into one full-screen half-float picture with 4× multisampling. At 1400×900 on a 2× screen that is about 280 MB of graphics memory, past rule 4's 180 MB line, and `bodies-and-sky.md` already says no full-screen half-float pass on phones. Today the scene draws to the normal 8-bit picture with the browser's own smoothing, and bloom runs at half size. That stays.
- Needs no three.js upgrade.
- **Done 2026-12-16** (see the Log). One `finish()` in `src/scripts/finish.js`; stars as light in `scene.js`; the exposure in `scene.js`, told what lights the view by a `glare` getter in `closeup.js` and `station.js`. Not as planned: the air round planets and the Sun's drawn surface keep their old look (reasons in the Log).

### Step 5a. The real Milky Way (S to M)

**What you see:** the Milky Way as measured, with the Magellanic Clouds, in place of the drawn band. (Andromeda was promised here, but it is not in the map: see Done.)

- NASA SVS Deep Star Maps `milkyway_2020_4k.exr` (Gaia-based, bright stars already removed so it layers under the app's own stars), baked to a cube map of six 1024² faces. Cheaper to draw than the band it replaces.
- **Reading the file is solved:** three's own `EXRLoader` reads it in a Node build script (tested: 4096×2048, linear values, about a second), so no new dependency. Do not use `sips`: it flattens the file to 8 bits.
- NASA's server is not open to other websites, so the baked faces ship with the app.
- Keep the drawn band as the fallback and cross-fade to the real one.

### Step 5b. More stars when you zoom (M)

**What you see:** zoom in and fainter stars appear.

- AT-HYG to magnitude 10: 332,178 stars, CC BY-SA 4.0 (the licence of the catalogue shipped today; confirmed).
- The file is `athyg_40_reduced_m10.csv.gz`, 27.6 MB compressed, kept in Git LFS. Cut it at build time to a small binary (position, brightness, colour), ship that with the app, and load it on zoom.

### Step 5c. Real deep-sky photographs (L)

**What you see:** zoom further and real photographs of nebulae and galaxies sit where they truly are.

- ESO, NOIRLab, ESA/Webb and STScI images (CC BY 4.0 or free use), placed by their own sky-position metadata (confirmed for ESO and NOIRLab): Orion Nebula, Pleiades, Andromeda, the Magellanic Clouds, a few dozen Messier objects.
- **Flag:** many of these are infrared or filtered pictures in invented colours (two of the three Orion images found were infrared). Pick visible-light ones, or label the rest as false colour.
- **Flag:** a photograph is a rectangle with its own stars in it. Feather the edges, and do not draw the app's stars twice.
- **Dropped:** zooming anywhere into a photographic survey (HiPS tiles).

### Step 6. Real relief on the Moon and Mars (M)

**What you see:** long true shadows creeping across craters at the terminator; a full Moon that brightens toward its centre the way the real one does.

- Moon: 8k colour, heights at 16 to the degree (16× finer than now), a baked horizon map so crater rims cast real shadows, the opposition surge, earthshine on the night side. Both files confirmed on NASA's server.
- Mars: MOLA heights (not re-checked: its server was outside the audit's list).
- Where step 3's tiles show, this shading fades out (Open decision 7).
- Fix found on the way: `moon-relief.webp` packs two numbers into one colour picture and loses fine detail; split it into two grey files as Earth's now are.

**As built (2026-12-16; see the Log):**

- **Heights.** The Moon from LOLA `ldem_16_uint.tif` (5760×2880, 1.9 km a pixel), Mars from MOLA `megt90n000eb.img` (the same size, 3.7 km a pixel; the PDS server answers). `scripts/textures.py` turns each into two grey slope files (`*-tilt-east.webp`, `*-tilt-north.webp`), each slope stored as its signed square root over ±1, so gentle slopes keep their detail and slopes up to 45° fit (the old file stopped at ±0.5, 27°).
- **Shadows.** `moon-horizon-{east,north,west,south}.webp` (2880×1440): the skyline's height toward each, marched out to about 10° of arc (300 km). The shader blends the four by the Sun's bearing and hides the Sun behind the skyline, its width softening the edge. Moon only: Mars's shadows at this sharpness would be a few pixels.
- **8k Moon as brightness only.** `moon-luma.webp`, the 8192 map's brightness (5.4 MB, 45 MB of graphics memory as one byte a pixel), sharpens the 2k colour. A plain 8k colour map would be 179 MB.
- **Opposition surge.** Hapke's form, B0 = 2.01 and h = 0.07, from Helfenstein and Veverka (1987)'s fit to telescope measurements of the whole Moon; the map is NASA's Hapke-normalised mosaic, made as at 60° phase, so the surge is divided by its value there. Drawn in full it turns the full Moon's highlands white, so the view meets it half way (see the Log).
- **Earthshine.** Earth's light on the night side from its phase, size and distance and its albedo (0.434), times 500 so a crescent's night side shows about as the eye sees it. The sky's Moon now dims its night side with Earth's phase too.
- **Decision 7 kept by moving the tiles:** they now start only where the screen needs ground finer than the shipped maps (8192 around for the Moon, 5760 for Mars), so the modelled relief and shadows show from the opening view to fairly close in, and the tiles' photographed ones only closer.

### Step 7. Rings, giants and their moons (L)

**What you see:** Saturn's rings with real gaps and the right glow when backlit; Io, Europa, Ganymede, Callisto and Triton as photographed instead of flat colours.

- Rings: opacity and shadow from the real light path through them; Cassini's measured ring profile at 10 km (both files confirmed, 5.2 MB and 0.9 MB); a forward-scatter glow when the Sun is behind.
- Europa, Ganymede and Callisto: Treks tiles through the widened engine from step 3 (confirmed open to any website), not downloaded mosaics.
- Io and Triton: USGS mosaics, since Treks has neither.
- Honesty flags apply: Io's and Triton's are false colour, and four mosaics have sunlight baked in (details in `bodies-and-sky.md`).
- Titan: a haze shell, since to the eye it is featureless.
- Neptune: correct the colour (2024 work shows it pale, close to Uranus, not deep blue).
- Haumea's measured ring. The Sun's granules at their real size.

### Step 8. The aurora (S)

**What you see:** from the station, the aurora glowing at the poles as it is right now.

- The aurora oval from NOAA's live forecast, drawn as a glow at 100 km. The file is 919 KB (152 KB as sent), refreshed each minute, open to any website.
- It exists only for the present moment. When the time shown is not now, draw none.
- **Built 2026-12-16** (see the Log). It works, but from where the station is put it is a faint arc near Earth's edge, in view only part of a visit and always over sunlit ground. Seen in the app at a 10% chance (a quiet night): a thin green band above the edge with a hint of red over it.
- **Dropped by the audit:**
  - *The station's real position.* The station is placed in daylight on purpose. The real one is in Earth's shadow for a third or more of each orbit and over ocean most of the time, so many visits would open on dark sea and fetch the 21 MB night tiles at once.
  - *Live clouds.* NASA's GeoColor covers the Americas and the Pacific only: tiles over Europe, Africa and Asia come back blank. It is a picture of ground and cloud together, not cloud alone, at 136 to 500 KB a tile. The daily satellite photo is blank for today until the day is well under way.
  - *Precomputed scattering tables and volumetric clouds.* The simple model has not shown its limits, and the clouds need a library that breaks rule 3.

### Step 9. Real spacecraft (M)

**What you see:** NASA's own models of JWST, Hubble, Voyager, Cassini and Juno crossing the sky in YOLO mode, in place of simple shapes.

- NASA's glTF models are 0.3 to 9 MB each, free to use (sizes not re-checked in the audit).
- The three.js already installed reads them, compressed shapes and WebP pictures included. Its decoder files (about 250 KB) must be copied into `public/`.
- The space station: NASA's detailed model is 96 MB, too big to ship as it is; the small one has no textures. Keep the hand-built station unless a cut-down version of NASA's looks better (Open decision 5).

### Step 12. New ways in (S to M each, pick any)

- **Events as tour stops:** eclipses and moon-shadow transits on Jupiter on their real dates.
- Small interface polish: the panel easing in, the photo crossfading in, the sky fading up on first load.

### Parked

Taken out of the order by the audit of 2026-12-15. Each can come back; the reason is beside it.

- **Step 10, compressed textures.** After step 1 the big maps are small fallbacks, so there is nothing left for it to fix. If that changes, the three.js already installed ships the loader and decoder.
- **Step 11, WebGPU and true HDR.** A rewrite of every custom shader for one effect on some screens, on a renderer three's own manual calls experimental. A one-day spike at most, and the three.js upgrade goes with it.
- **Step 12's "point your phone at the sky" and VR.** New surfaces, not better pictures.
- **Wide-gamut (Display P3) output.** Every custom shader would need its own conversion.
- **Mercury's measured heights.** A 506 MB download, and Mercury gets photographed shadows from step 3's tiles anyway.
- **From step 8:** the station's real position, live clouds, scattering tables, volumetric clouds (reasons in step 8).
- **From step 5:** HiPS survey tiles.

## Open decisions

Each has a lean. Change any of them.

| # | Decision | Lean | Why |
|---|---|---|---|
| 1 | May the page fetch tiles from NASA's servers at run time? | **Decided by Alex, 2026-12-15: yes, with the shipped maps as fallback** | It is the only route to sharp close views. The page still works if NASA is down, just softer |
| 2 | Upgrade three.js r170 → r187? It changes the lockfile | **Not now. Only with the step 11 spike** (was: yes, before step 4) | The audit found r170 already has everything steps 2 to 9 use. Only true HDR needs the newer version. "Rated safe" was never tested against this app, and `tiles.js` leans on three's internals |
| 3 | Allow new npm dependencies (a ready atmosphere and cloud library needs two)? | **No** | The hand-written model already shipped is close; the library also fixes its own frame of reference, which fights the app's |
| 4 | Use non-commercial data (DSS2 sky survey, Gaia DR3 direct)? | **No. Share-alike (AT-HYG) yes** | The app already carries a share-alike star file; non-commercial terms sit badly on a portfolio |
| 5 | Replace the hand-built station with NASA's model? | **Keep ours for now** | NASA's good one is 96 MB; revisit in step 9 |
| 6 | Do the WebGPU rewrite at all? | **Parked** (was: spike first, decide after step 10) | Large rewrite for one effect on some screens |
| 7 | Tiles carry photographed shadows; step 6 models moving ones. Which wins on a body that has both? | **Tiles close in, modelled relief far out, never both on one spot** | Close up, sharpness is what was missing. Far out, the creeping terminator shadows are the point. Two sets of shadows on one crater would be wrong |

## Log

- **2026-12-17.** Phones made smooth, outside the numbered steps (Alex: on his iPhone, flying between bodies stuttered badly and Earth stayed plain blue; phones must be smooth, plainer is fine, best on a computer is acceptable). Cause, measured in WebKit (Safari's engine) at phone size: every `texSubImage2D` of a decoded picture (`ImageBitmap`) costs the whole picture, however few rows are sent, so `picture.js` sent 8192-wide maps 8 rows a frame at about 30 ms each, some 12 s of every 15. The one upload queue carried the Moon's and Mars's leftover maps into the next body, so Earth's day map never started. Chromium-only numbers had missed it. (1) For every browser: a worker (`picture-worker.js`) decodes each picture and hands it back a band of rows at a time as plain bytes, already turned over, which go straight into the texture; bytes cost only their own size. The old way stays for pictures with alpha (the rings) and as the fallback if there is no worker or it fails. Level 0 of six maps (two colour, four grey, up to 8192 wide) is byte for byte the same as the old way in Chromium and WebKit (SHA-256 of `readPixels`). (2) Phones only (`phone.js`: no fine pointer, the test `earth.js` already used): no NASA tiles (station and bodies), Earth's day, clouds and water at 4096 wide, the Moon's and Mars's relief and the Moon's horizons at half size, and no `moon-luma`. The `-phone.webp` files are made from the shipped ones by `scripts/phone-maps.py` (Lanczos for photographs, 2×2 averages for data; qualities as `textures.py`). `px` and `tiltPx` in `MAPS` are unchanged.
  - **WebKit, phone size** (390×844 at three times, touch), one page, Moon then Mars then Earth, 15 s each, before → after: frames 406 → 890, 810 → 894, 642 → 896; the Moon's uploads 12.7 s of main thread → 2 ms; Earth's maps all on 0.34 s after the pick (before, its day map had not started at 15 s). Station: 410 → 897 frames, 12.8 s → 8 ms. The production build (`vite preview`): Earth and the Moon, no frame over 50 ms. Earth's day map alone, WebKit desktop: 16.3 s to load → 0.6 s.
  - **Chromium, desktop** (1400×900 at twice): frames, the longest frame at each dive (17 to 33 ms) and graphics memory unchanged (Moon 420 MB, Mars 368, station 802); upload time on the main thread lower (station 335 → 147 ms over 6 s, the Moon 128 → under 9).
  - **Chromium, phone size:** graphics memory, before → after, Moon 249 (peak 294) → 110 MB, Mars 197 (222) → 138, station 542 → 251; downloads Moon 21.8 MB plus 8.7 MB of tiles → 5.8 MB, Mars 9.7 plus 4.8 → 3.2, station 11.2 plus 0.6 → 3.6. Longest frame at each dive 17 ms (a first run showed 183 and 133 ms while a build ran beside it; the rerun was clean, as was a profiled run).
  - The assistant's calls, open to Alex: first guesses for the byte bands' cost (1.5 ns a pixel colour, 0.5 grey, then learned), at most two bands waiting per picture, the `-phone` file names.
  - Not tested: a real iPhone, Android, Firefox, the WebGL context being lost and restored with the worker.
- **2026-12-16.** Step 6 built: real relief on the Moon and Mars (see step 6's "As built"). (1) Heights: the Moon's from LOLA (`ldem_16_uint.tif`), Mars's from MOLA (`megt90n000eb.img`, PDS Geosciences Node), each turned into two grey slope files by `scripts/textures.py`, replacing the packed `moon-relief.webp`. (2) The Moon's skyline toward east, north, west and south, so crater rims cast shadows from the Sun's real direction. (3) The 8k Moon's brightness alone (`moon-luma.webp`) sharpens its 2k colour. (4) The opposition surge, B0 = 2.01 and h = 0.07 from Helfenstein and Veverka (1987, NASA NTRS 19870013999), divided by its value at 60° because LROC's mosaic is normalised to that phase angle. (5) Earthshine from Earth's phase, size and distance and its albedo, 0.434, as NASA's Earth Fact Sheet gives it, read from a Wikipedia table citing the sheet, not from the sheet; the sky's Moon dims its night side with Earth's phase too. (6) A body's finer maps load after its photograph, into one-pixel stand-ins, so nothing is rebuilt or compiled when they arrive; a body is dressed only once its shader has compiled (this fixed an `isReady` page error). The assistant's calls, open to Alex: earthshine 500 times its real share of sunlight (measured on the crescent of 2026-12-14T00:00Z: the night side was black, now a median 12 of 255, 6 in the seas and 27 in the brightest highlands, against the sky's Moon's about 8); the surge met half way, divided by the square root of its value at 60° times its value now, as an eye adapts (in full it turns the full Moon's highlands white); tiles only where the screen needs more than 8192 pixels around the Moon or 5760 around Mars (the Moon's tile levels are now 5 to 8), which keeps Open decision 7; WebP quality 92 (88 for the luma map); the four-direction skyline out to about 300 km; slopes stored as their signed square root; no skyline for Mars. Costs, production builds against `master`, Chromium, M1 Max: the Moon's own files 0.7 → 21.2 MB of download, Mars's 1.0 → 9.7 MB; the Moon's tiles while close in and dragged 54 → 49 MB on desktop and 13 → 9 MB at phone size, because they now start closer in. Graphics memory, `master` → step 6: phone settings (390×844, three times the pixels), the Moon 121 → 204 MB at the opening view, 144 → 249 zoomed in and dragged, peak 233 → 294, under the 542 MB budget; Mars 127 → 172 opening, peak 178 → 222. Desktop (1400×900, twice the pixels): the Moon 292 → 375 opening, peak 404 → 465; Mars 298 → 343, peak 349 → 393. The station is unchanged (802 desktop, 542 phone). Frames: the longest frame as a Moon or Mars dive starts was 17 ms in both builds, desktop and phone, with no frame over 50 ms (the 6 s stall script, fresh page per pick, and the memory script); the Moon's new uploads, 123 ms in all, go out in bands during the fly-in. One open question: the first two phone-size runs of the memory script, on the dev server and then on the production build, each had one 217 ms frame at the start of the Mars dive (`master`: 17); four later runs did not repeat it (that script again, the stall script at phone size, and two runs logging every upload and shader link). The station's phone dive, which step 6 does not touch, read 33 ms, then 50 in the rerun. Checked in WebKit (webkit-2365) at 1400×900 and in Chromium at phone size: the quarter Moon (2026-12-17T06:00Z), the full Moon (2026-12-24T00:00Z) and Mars (2026-12-17T06:00Z), right way up, the same as Chromium on desktop, no stripes, no page errors. Possible double shading on Mars: its Viking-based colour map has some shading photographed in, and the modelled relief adds more; Valles Marineris shows pale and dark streaks near the shadow line. `npm test` (133) and `npm run build` pass. Not tested: a real phone, Safari on a device, Firefox, Android.
- **2026-12-16.** Baseline before step 6, production builds of `fb9148c` (steps 3, 4 and 8) against `0c834de` (before them), Chromium on an M1 Max, desktop 1400×900 at twice the pixels and phone size 390×844 at three times with touch and bloom off. No stall from steps 3, 4 and 8: the longest frame when a dive starts was 17 to 33 ms in both, and the work a frame 0.3 to 2.3 ms (under the station on phone settings, dragging went from 0.9 to 2.3 ms, likely the aurora). Graphics memory, before → after: open sky 253 → 253 MB desktop (181 of it screen buffers), 82 → 82 phone; Moon close-up 270 → 315, peaking at 404 while zooming in, desktop, 99 → 121 phone (the opening view only: the wheel zoom did nothing on touch, fixed in `perf.mjs` during step 6); Mars 298 → 324, peak 349, desktop, 127 → 127 phone; station 802 → 802 desktop, 542 → 542 phone. On the phone the station's Earth colour map (8192×4096) is 179 MB and each of its 8192 one-channel maps 45 MB; the Moon's tiles reach about 130 MB at the zoom peak. Downloads: 2.3 MB on first load; the Moon close in, dragged for 30 s, fetched about 1,800 tiles, 56 MB. Step 6's budget from this: the Moon on phone settings, zoomed fully in and dragged, stays under the station's 542 MB.
- **2026-12-16.** Step 4 built: stars as light. (1) One `finish()` (`src/scripts/finish.js`) replaces both copies of `toDisplay`: light past 0.8 rolls off toward white instead of clipping, then the sRGB curve, then a dither of under one step of 256, fixed to the screen, that leaves black black. Every lit shader ends in it. The four close-up shaders that lit a screen's colours now turn them into light first: the drawn bodies (Ceres, Haumea, Makemake, Eris, and any body before its map loads), the small moons and the drawn rings, and the sky's Moon too. Not as planned: the air round planets keeps its old screen-value sum (as light it hazed Jupiter's and Saturn's discs, because it is added over a picture already on screen), and so does the Sun's drawn surface (as light its edge darkening went flat); both get the finish and its dither. (2) Each star's light is 2.5 times more per magnitude (0.15 for magnitude 6.5), spread by a Gaussian core (sigma 0.35 CSS px, never under 0.6 of a screen pixel) plus a wing falling as the cube of the distance (half the light, width 1.2 CSS px). Colour is taken as light and scaled so the magnitude alone sets brightness, and each dot is cut where its light falls under 0.0015, between 1.5 and 22 CSS px. Nothing is drawn brighter than magnitude −5. 3D keeps its 4 magnitudes of exposure times 0.4, so about 3. (3) The exposure: a 12 × 8 grid of rays through the close-up's view, each tested against the body's ball, gives the lit share; the sky (stars, planets, Milky Way, the stars' glow) dims to 0.35 once 60% of the view is lit ground, the Sun's disc counting 3 times. It eases darker in about 0.4 s and back in about 1.6 s, and jumps under reduced motion. Measured: Sun's close-up 0.46, under the station 0.63, Venus 0.90, the Moon 0.93. The Milky Way keeps its step 5a look at exposure 1. Measured flicker, Chromium on a 1× screen, opening sky nudged 12 times: for faint stars the brightest pixel swung by a median 111 of 255 levels before, 21 after. Dive frames (Chromium, M1 Max, 1400×900, two runs each of master and this branch): longest frame 35 ms in all 12 runs for station, Moon and Mars, no frame over 50 ms; this machine's test browsers run at 30 fps, so step 2b's 42 and 9 ms could not be measured like for like. Checked before and after against `master` in Chromium and WebKit (webkit-2365) at 1400×900 and Chromium at 390×844, 3× (no bloom, as on phones): the sky, Orion, Sirius, Sagittarius's Milky Way (unchanged), 3D, Libra with Venus, and the Sun, Moon, Mars, Venus, Jupiter, Saturn, Ceres and station close-ups. Maps look unchanged; Ceres's drawn shading is softer, as photographed bodies already were. No page errors; `npm test` and `npm run build` pass. The assistant's calls, open to Alex: the star settings above, which show more faint stars than before; Venus as a large glow; the 3D factor 0.4; the exposure floor, its 60% and its speeds; keeping the air and the Sun's look. Step 8's aurora, merged before this, keeps its own copy of the sRGB step and no shoulder; it adds light, so it is unaffected. Not tested: a real phone, Firefox, Android, a 120 Hz screen, a real 1× monitor (the flicker test used a 1× page in Chromium).
- **2026-12-16.** Step 3 built: NASA Treks tiles on the close-ups of the Moon, Mercury and Mars (see step 3 for the numbers and choices). `tiles.js` now takes a grid, a window side and a one-channel switch per set (Earth: GIBS, 512 px tiles; the bodies: Treks, 256 px, 2×1 at level 0). Tiles go straight into their level's picture with the WebKit switches off before each, and each level's smaller copies are made once a frame instead of once a tile, so the station's tile work fell from about 190 ms to 17 ms of main thread over 6 s. `body-tiles.js` holds the layers and their shader. Where a tile shows, the Moon's modelled relief fades out (Open decision 7). The card now says the spin slows as you zoom in. Requests, desktop at twice the pixels: Moon 78 at the opening view (3.7 MB), about 350 for a zoom to the closest, 7 during four fast drags, then about 4 a second (120 KB/s) while it turns; a full visit to Mercury about 390, Mars about 280. At phone size (390×844, three times the pixels) Moon 256, Mercury 137, Mars 66. If NASA's server fails, fetching pauses 15 s and the shipped map stays (checked with the server blocked). Found in the data, not the code: the Moon's WAC mosaic has straight brightness seams between orbit strips, and the Viking mosaic of Mars is soft in places and shows frame edges; both show close in. Checked in Chromium and WebKit, desktop and phone size: opening and closest views of all three, right way up, no stripes, no page errors. The station is unchanged against `master` (the same 72 tiles, the same picture). `npm test` (125) and `npm run build` pass. Frame times: this machine held Chromium near 35 ms a frame today, on `master` too (other sessions share it), so the 42, 9 and 9 ms baseline could not be re-measured; no frame went over 50 ms in the station, Moon or Mars dives, nor in a fast zoom and fast drags at the Moon's closest view. The assistant's calls, open to Alex: the slower spin when zoomed in (all bodies, not only these three); the 0.9 sharpness threshold (0.75 would fetch about 4 times fewer tiles at the closest view and look a little softer); 6 fetches and 4 uploads at once; levels kept 3 s; Mars from its red channel only. Not tested: a real phone, Safari on a device, Firefox, Android, true frame times. Still open: the Treks terms page.
- **2026-12-16.** Step 8 built: the aurora under the station, from NOAA SWPC's live OVATION forecast (`https://services.swpc.noaa.gov/json/ovation_aurora_latest.json`; checked: `access-control-allow-origin: *`, 922 KB, 156 KB gzipped, `max-age=60`). A worker (`aurora-worker.js`) fetches and reads it off the main thread, at most every 5 minutes while the station is open, into a 360×181 one-byte grid (65 KB on the graphics card, a `DataTexture`, which three.js uploads with the flip and premultiply set each time). `aurora.js` draws it as added light along each ray through 90 to 320 km, green peaking at 110 km, a faint red near 240 km, brightest edge-on. Shown only when the time shown is within 10 minutes of now and the forecast is under 3 hours old; it fades in and out over 2 s. If the fetch fails there is none and nothing else changes. Not touched: the station's position, live clouds.
  - **Can it be seen?** Barely, and not at the start of a visit. The station is put at the Sun's latitude, so in December it opens at 23° south with the oval out of reach; it comes into view from about 2 to 25 minutes in, low near Earth's edge, over ground with the Sun 17 to 47° up. It never shows over the night side unless a visit runs past about 35 minutes. Looking down, against sunlit ground, it hardly shows at all; above the edge, against black sky, it shows as a thin band. In daylight the real aurora would not be visible to the eye at all, so even this is generous.
  - Checked in desktop Chromium and WebKit (webkit-2365) at 1400×900, with the station's clock moved 14 minutes on: the glow on the pole's side, none on the other side (so the grid is not upside down), and none when the time shown is an hour off now. Longest frame when the station dive starts, three fresh pages each: 42, 33, 33 ms with the aurora, 42, 42, 42 without; Moon and Mars 9 ms. With NOAA's server blocked the station opens as before, with no page errors. The production build (`vite preview`) loads the worker and the forecast. `npm test` (new `tests/aurora.test.js`) and `npm run build` pass.
  - The assistant's calls, open to Alex: brightness (a 10% chance stays faint, a strong storm is bright), the 10-minute "now" window, 3-hour staleness, 5-minute refetch, 32 steps along each ray.
  - Not tested: a phone (its cost per pixel: 32 texture reads where the glow is drawn), Firefox, a strong storm, the night side, June (the northern oval).
- **2026-12-16.** Step 2b passed Alex's iPhone check after the stripe fix (`86900a5`): the Moon's stripes are gone, the other maps look right, the station's fly-in is fine, and the top-left arrow and the card's top buttons work. Step 2b is done.
- **2026-12-16.** iPhone check of step 2b (Alex): the station's fly-in now plays but still stutters on the way; the Moon flies in smoothly but wore horizontal stripes. Cause: three.js leaves `UNPACK_FLIP_Y_WEBGL` and premultiply on; Chrome ignores them for an `ImageBitmap`, WebKit obeys them, so each band came from the far end of the picture. Fixed by switching them off before each band (`86900a5`); checked row by row against the source in WebKit and Chromium for the Moon, its relief, the rings, Earth's day, night and clouds, Mars and Saturn. Outside the numbered steps (Alex's ask): "Back to the sky" and the constellation card's buttons moved to the top of the card, and the arrow at the top left now goes back to the sky from a close-up or a constellation, and out to alextong.me only from the sky. The assistant's call, open to Alex: the arrow keeps the same look and only its spoken name changes (Back to the sky, Back to alextong.me). Checked in desktop WebKit at 390×844: Moon, Orion, the arrow with the panel hidden, no page errors; `npm test` and `npm run build` pass. Not fixed: the station's stutter on the phone (not measured; no tools on the phone). Not tested: a real iPhone after the fix, Firefox.
- **2026-12-16.** Step 2b built (`43d6125`): no stall when a dive starts. Pictures are decoded off the main thread with no `createImageBitmap` options (Chrome runs a main-thread pass for any option: the flip alone took 49 ms per 8192 map, 203 ms with the CPU slowed), handed to the graphics card in timed bands, and flipped on the graphics card (`src/scripts/picture.js`). The station and body close-ups get their pictures ready during the turn (`prepare()` in `closeup.js` and `station.js`, called from `scene.js` `goTo`), and the flight clock (`flightTime` in `bodies.js`) counts no frame as longer than 50 ms, so a slow frame can no longer skip the fly-in. Longest frame when a dive starts, desktop Chrome, M1 Max, 1400×900, fresh page per pick, before → after: station 1684 → 42 ms, Mars 150 → 9, Moon 58 → 9. With the CPU slowed 4×, the station's only long task is 183 ms at the pick itself (its code loading), none in the fly-in. Pixels checked identical to the old `TextureLoader` path (Earth, clouds, Moon relief, Mars, rings; rows at the top, bottom, middle and band edges). The station's fly-in snapping, which Alex saw on his Mac, is the same bug as on the phone. The assistant's calls, open to Alex: the 50 ms flight-clock cap, the 6 ms band budget, the 512-row staging height, and letting a band at most double. Not tested: the iPhone, Safari, Firefox, Android, a real loss of the graphics context. Not done: the optional audit findings 4, 6, 7, 9, then 8, 10 and 11.
- **2026-12-16.** Phone test, on Alex's iPhone 14 Pro in Safari, private browsing. The real Milky Way loads (the swap from the drawn band was not noticed), dragging is smooth, and nothing reloaded, went blank, stuttered or ran warm. With tiles forced on (`/constellations/index.html?tiles`) the ground under the station sharpened: riverbeds and a delta in Alex's screenshot. The first try used `alextong.me/constellations?tiles`, which does nothing: the wrapper page's address does not reach the app's frame. So tiles are now on for phones (the `(pointer: fine)` switch and `?tiles` removed from `station.js`). Bloom stays off on phones. Found: picking anything from the list freezes the screen and skips the fly-in (added to step 2b); the clouds look soft (known, step 1). Not measured: memory and frame times (no tools on the phone), a run longer than about a minute with tiles, the night side, Android.
- **2026-12-16.** Step 5a built: NASA SVS Deep Star Maps `milkyway_2020_4k.exr` baked by `scripts/build-milkyway.mjs` (three's `EXRLoader`, no new dependency) into a cube map of six 1024² faces, saved as WebP at quality 92 with `cwebp`, 0.29 to 0.34 MB each. The shader looks the map up by direction and cross-fades from the drawn band once it loads; if it never loads the band stays. Orientation checked against the data before any shader: the Large Magellanic Cloud lands on the Dorado and Mensa border, the Small one in Tucana, the brightest patch (the Sagittarius star cloud) beside the galactic centre, and the Great Rift runs through Cygnus. The assistant's calls, open to Alex: brightness 2.2 times the map's values (1.5 left Cygnus faint against the old band), the 1.5 s fade, WebP quality 92 (PNG was 12 MB), and the sRGB curve on the 8-bit faces. Found: the Andromeda galaxy is not in the map; nothing was drawn in its place. Checked in a desktop browser at 1400×900: the opening view, Sagittarius, Cygnus, Dorado, Andromeda, 3D, the Moon's close-up, with no page errors; `npm test` and `npm run build` pass. Not tested: a phone, Safari, Firefox.
- **2026-12-16.** The roadster taken out of YOLO mode's passing craft (Alex's call), leaving the probe and the capsule; its tumble went with it, as nothing else used it. Checked: `npm test`, `npm run build`, and two flights in a desktop browser at 1400×900 with no page errors. Not tested: a phone, Safari, Firefox.
- **2026-12-16.** UFO shapes taken out of YOLO mode's passing craft, outside the numbered steps (Alex's call); the three spacecraft stay and are easier to notice (Alex: "can u make the spacecraft more noticeable then?"). The assistant's calls, open to Alex: sizes roadster 48 px, probe 52, capsule 40 (were 18, 24, 20); all at 95% opacity (were 55 to 60%); a brighter red on the roadster; a flight every 15 to 30 s (was 35 to 60); the first 22 to 28 s after YOLO starts, so it comes after the title card (gone at about 19 s). README row, REVAMP line and a new "Is this real?" line updated. In a close-up the craft still pass behind the body, as before. Checked in a desktop browser at 1400×900: all three craft seen crossing, first flight at 26 s, no page errors; `npm test` and `npm run build` pass. Not tested: a phone, Safari, Firefox.
- **2026-12-15.** Earth added as a body, outside the numbered steps (Alex: its absence "makes no sense"). It is in the list after Venus and in YOLO mode as stop 5 of 21, between Venus and the Moon. It reuses the station's shader and maps through `earth.js` (one copy for the page) without the tiles, so at its closest it blurs like the other bodies until step 3. Its Moon is the sky's own (`moonOn`). The assistant's calls, open to Alex: the view starts 40° west of the Sun; no tiles; the clips are `04b-earth-title` and `04b-earth-fact`, so nothing recorded is renumbered. Not recorded yet: those two clips (the card shows its words until they are), and a new `00-intro-2`, which says "Ten worlds" over a title card that now counts eleven. Checked in a desktop browser at 1400×900: pick Earth, drag, zoom out to the Moon and back, Back to the sky, the YOLO stop with no clips (it moves on to the Moon by itself), and the station against `master` in three matching views (same picture, same 72 tiles). No page errors. Not tested: a phone, Safari, Firefox, a production build served under its real path (where a missing clip is a 404, not the dev server's stand-in page).
- **2026-12-15.** The dead Back button left over from step 2a is fixed: pressing 3D during the turn before a dive now calls the dive off the way Back does, so the body's card goes and the view moves to 3D. Before, the card stayed up in 3D with a Back button that did nothing. Checked in a desktop browser at 1400×900, from the sky and from 3D; Sky during the turn still lets the dive go on. Not tested: a phone, Safari, Firefox.
- **2026-12-15.** Step 2a built: audit findings 1, 2 and 3, each reproduced in the running app first. (1) The flight out of a close-up lands where the sky shows the body, at the sky's own time, and follows it while the sky's time plays: the Moon landed 103 px off centre after a straight in-and-out and 418 px off after 8 seconds up close, and now lands on it. (2) A pick, the 3D button or a constellation chosen during the flight out is kept, the latest one wins, and it runs on landing; Back and Escape during the turn before a dive call the dive off. (3) Turning a dive round no longer snaps the sky's lines and labels (they went from 60% to 0 in one frame); the fade is one function, `close-fade.js`, shared by the body close-up and the station. Checked in a desktop browser at 1400×900 with the Moon, Mars, Jupiter and the station, under reduced motion, and through YOLO mode's first two stops. Not tested: a phone or any touch screen, Safari and Firefox, a 120 Hz screen, and YOLO mode past its second stop. Found and left alone: pressing 3D during the turn before a dive stops the dive but leaves the body's card up, with a Back button that does nothing.
- **2026-12-15.** Plan audited and corrected. Tested live: every tile and data address steps 2 to 12 lean on, and each three.js feature against the installed r170. What changed: step 2 split in two, a phone test added, step 3 resized to L (the engine does not yet fit the other bodies, and their tiles have shadows baked in), step 4 cut down, step 5 split in three, step 8 cut to the aurora, steps 10 and 11 parked, open decision 2 reversed, open decision 7 added, and a build order set. Mars and Mercury sharpness corrected (326 m and 234 m, not 232 m and 166 m). Not tested: the three.js upgrade, the USGS and MOLA servers, NASA's model sizes, the Treks terms, a phone.
- **2026-12-15.** Step 1 built: NASA tiles under the station, by day and by night. Alex said yes to open decision 1. Checked in a desktop browser at 1400×900 over the Bahamas, the Nile delta, New York by night, Germany and the edge of night. Not yet tested: a phone, with or without `?tiles`.
- **2026-12-15.** Plan written. Earth part one shipped (`a71cd75`). Research files added. GIBS tiles tested by hand. Not yet tested: Earth's new maps on a phone.
