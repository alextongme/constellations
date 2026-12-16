# Research: bodies and the sky (2026-12-15)

A per-body and sky survey of the best real data and the shading it enables. It is research, not a decision: vet each item against the code before building it. The order of work is in [README.md](README.md).

**How things were checked.** USGS files: the public bucket behind `https://planetarymaps.usgs.gov/mosaic/<file>` was listed and each TIFF header read, so names and pixel sizes are real. USGS catalogue pages return 403 to a fetcher; their FGDC metadata XML was read instead. NASA SVS and Solar System Scope (SSS) pages were fetched. Anything else is marked UNVERIFIED.

**The dominant problem is resolution.** At `controls.minDistance = 1.25` a screen pixel is about 230 m on the Moon, while `moon.webp` (2048) is 5.3 km per texel, so the map is magnified about 23 times. Mercury is the same; Mars and Jupiter about 11 times. Shading changes matter less than this.

GPU cost with mipmaps: 8192×4096 RGBA 179 MB, R8 45 MB; 5760×2880 R8 22 MB; 4096×2048 RGBA 45 MB, R8 11 MB; 2048×1024 RGBA 11 MB.

## 1. Per body

| Body | Now | Best real data | Shading it enables |
|---|---|---|---|
| Moon | 2048 colour, 4 ppd slopes | SVS CGI Moon Kit, https://svs.gsfc.nasa.gov/4720: `lroc_color_poles_8k.tif` (8192×4096, 48 MB; native 27360), `ldem_16_uint.tif` (5760×2880, 32 MB) or `ldem_64_uint.tif` (506 MB). Public domain, credit "NASA's Scientific Visualization Studio". Colour is Hapke-normalised, so no baked shadows | 16× finer `RELIEF`; baked horizon map for real cast shadows at the terminator; opposition surge; earthshine |
| Mercury | SSS 2k | `8k_mercury.jpg` (SSS, CC BY 4.0, same credit). Relief: `Mercury_Messenger_USGS_DEM_Global_665m_v2.tif` (23040×11520 int16, 506 MB, "please cite authors", Becker et al. 2016) | `RELIEF` + horizon shadows (obliquity 0°), surge |
| Mars | SSS 8k cut to 4096 | Same `8k_mars.jpg` at 8192. Relief: MOLA MEGDR `megt90n000eb.img` (16 ppd, 5760×2880, 31.6 MB) or `megt90n000fb.img` (32 ppd, 126.6 MB), https://pds-geosciences.wustl.edu/missions/mgs/megdr.html, public domain (read the `.lbl` for byte order) | `RELIEF` under Minnaert `uK`. No horizon map (25° tilt) |
| Jupiter | SSS 8k cut to 4096 | Nothing better. Source is Cassini PIA07782 (NASA/JPL/SSI), smallest features 120 km, about 3,700 real pixels round | Sub-texel streaks only |
| Saturn globe, Uranus, Venus | SSS | As good as the data allows | None |
| Saturn rings | 4096×1 strip, ad hoc `lit` | Keep SSS strip for colour. Optical depth: Cassini UVIS 10 km occultation profiles, https://pds-rings.seti.org/cassini/uvis/ (file: `data-sources.md` section 8; licence UNVERIFIED) | See section 3 |
| Neptune | SSS 2k, deep blue | Same map, colour corrected (see section 5) | None |
| Pluto | 4096 colour | Add `Pluto_NewHorizons_Global_Mosaic_300m_Jul2017_8bit.tif` (24888×12444 grey, 295 MB) as luma, and `..._Global_DEM_300m_Jul2017_16bit.tif` (591 MB, encounter hemisphere only). NASA/JHUAPL/SwRI/LPI | Sharper luma, `RELIEF` where measured |
| Charon | 4096 | `Charon_NewHorizons_Global_Mosaic_300m_Jul2017_8bit.tif` (12693×6347, 77 MB), `..._DEM_...16bit.tif` (154 MB) | Same |
| Ceres | Shader with invented craters | `Ceres_Dawn_FC_DLR_global_20ppd_Oct2015.tif` (7383×3691 grey, 26 MB); `Ceres_Dawn_FC_HAMO_DTM_DLR_Global_60ppd_Oct2016.tif` (21600×10800, 445 MB). The 140 m mosaic's file location is UNVERIFIED | Real map replaces `craters()` and `FACULAE` |
| Io | Flat colour | `Io_GalileoSSI-Voyager_Global_Mosaic_ClrMerge_1km.tif` (11445×5723 RGB, 188 MB, public domain) | `mapMaterial`, no invented craters |
| Europa | Flat colour | `Europa_Voyager_GalileoSSI_global_mosaic_500m.tif` (19631×9816 grey, 184 MB) | R8 × `uTint` |
| Ganymede | Flat colour | `Ganymede_Voyager_GalileoSSI_Global_ClrMosaic_1435m.tif` (11520×5760 RGB, 190 MB, public domain) | Same as Io |
| Callisto | Flat colour | `Callisto_Voyager_GalileoSSI_global_mosaic_1km.tif` (15138×7569 grey, 109 MB) | R8 × `uTint` |
| Triton | Flat colour | `Triton_Voyager2_ClrMosaic_GlobalFill_600m.tif` (14138×7069 RGB, 286 MB, public domain) | Same as Io |
| Titan | Flat colour | No map: to the eye it is featureless haze | Give moons an `air` shell (`airFragment`), strong limb darkening |
| Uranian moons | Shader | No USGS mosaic in the bucket; other sources UNVERIFIED | Leave |
| Phobos, Deimos | Shader | `Phobos_ME_SRC_Mosaic_Global_16ppd.tif` exists, but they are never over 10 px | Leave |
| Haumea | Shader | Its ring is measured (Ortiz 2017: 2,287 km, 70 km wide, opacity 0.5) | Draw it; `ringDensity` needs a per-body uniform |
| Makemake, Eris | Shader | Never resolved | Leave |
| Sun | Shader | Keep modelled | Measured limb-darkening law (Neckel & Labs, UNVERIFIED coefficients); granules at `detail(p, 70.0, px)` are about 10 times too big |

Björn Jónsson's maps are out: his page says "please do not place a copy of the maps on your website".

## 2. The sky

- **Milky Way, data.** NASA SVS Deep Star Maps 2020, https://svs.gsfc.nasa.gov/4851, `milkyway_2020_4k.exr` (4096×2048, 34.7 MB, linear half-float). Gaia DR2 with the bright Hipparcos and Tycho stars left out, so it layers under the app's own points. Credit "NASA/Goddard Space Flight Center Scientific Visualization Studio" plus "ESA/Gaia/DPAC".
  - Bake to a cube map (6×1024²) in `textures.py`: no seam, no pole pinch.
  - `milkyWayFragment` becomes one lookup times `uStrength`. Cheaper than the two 5-octave `fbm` calls, and adds the Magellanic Clouds and M31.
  - Keep the procedural band as the fallback and cross-fade.
  - Pillow cannot read EXR. **Tested 2026-12-15:** three's own `EXRLoader` (already in `node_modules`) reads the file in Node: 4096×2048, linear float, about a second. So a Node build step needs no new dependency. `sips` converts it but flattens it to 8 bits; do not use it.
  - ESA's own Gaia map is CC BY-SA 3.0 IGO: avoid.
- **Stars, modelled from data.** In `starVertex` pass flux `10^(-0.4(m-6.5)) * uExposure`. In `starFragment` evaluate flux × PSF (Gaussian core plus an r⁻³ wing), in linear light, with a `1 - exp(-x)` shoulder per channel. Bright stars then clip to white cores with coloured halos.
- **Shimmer.** `pointSize` clamps at 1.5 px, which flickers as the view drifts on 1× screens. Use a 3 px minimum with flux conserved.
- **Stars between magnitude 6.5 and 11.5** are in neither layer. Either say so, or load a deeper HYG set on zoom (data, CC BY-SA).
- **Exposure, modelled.** One `uExposure` shared by stars and Milky Way, eased on the CPU from the lit disc's share of the view. Floor about 0.35.
- **Earthshine, modelled.** Sky `moonFragment` has a constant night colour; scale it by Earth's phase. In `mapFragment` add `uShine` so night sides get planet light.
- **Zodiacal light, modelled** from `sunSky` and the ecliptic. Low priority.
- **Bloom.** Leave.

## 3. Cross-cutting

- **Luma and chroma split.** `tLuma` 8192 R8 (45 MB) times `tMap` chroma 2048 RGBA (11 MB) replaces a 179 MB RGBA.
- **One `finish()` chunk** replacing both `toDisplay` copies: highlight shoulder, sRGB, static interleaved-gradient dither. `bodyFragment`, `moonFragment`, `ringFragment` and `airFragment` currently light display values; linearise first.
- **`moon-relief.webp` packs east and north in R and G of a 4:2:0 WebP**, which loses fine detail. Use two grey files, and widen the ±0.5 slope range in `encode` for finer DEMs.
- **Rings.** View opacity `1 - exp(-τ/|μ|)` in `ringMapFragment`; shadow on the planet `exp(-τ/|uSunLocal.y|)` in the `RINGED` block (it now ignores the slant path); lit and unlit faces by single scattering with a forward lobe; soften the hard planet shadow by `uSunSize`.
- **Airless phase law.** Opposition surge `1 + B0/(1 + tan(α/2)/h)` in the `DUSTY` branch (parameters UNVERIFIED).
- **Sub-texel detail.** Port `detail()` into `mapFragment`, starting at the map's own texel frequency, amplitude tied to local map contrast.
- **Smooth loading.** `dress()` swaps materials mid-flight, so 8k uploads and shader compiles stall the fly-in. Use `ImageBitmapLoader`, `renderer.initTexture()` one per frame, `compileAsync`, and dress the planet before its moons. (Same as animation audit finding 5.)
- **Small ones.** Anisotropy to the device maximum (now capped at 8); `SphereGeometry(1, 256, 128)`.

## 4. Priority

| # | Work | Download | GPU |
|---|---|---|---|
| 1 | `finish()`, smooth loading, ring fixes, surge | 0 | 0 |
| 2 | Moon 8k + 16 ppd slopes + horizon map | 80 MB | about 110 MB |
| 3 | Milky Way cube + star PSF + exposure | 35 MB | 8 to 33 MB |
| 4 | Mars 8192 + MOLA | 32 MB | about 100 MB |
| 5 | Mercury 8k + DEM | 506 MB+ | about 100 MB |
| 6 | Io, Europa, Ganymede, Callisto, Triton, Titan haze | 957 MB | 14 MB each at 4096 luma + 1024 chroma |
| 7 | Pluto and Charon luma + DEM | 1.1 GB | +90 MB |
| 8 | Ceres | 471 MB | 55 to 100 MB |
| 9 | Neptune colour, Haumea ring, Sun, zodiacal light | 0 | 0 |

**Phone flags.** Never upload an 8192 RGBA. Jupiter loads five maps at once: keep moons at 4096 luma. No full-screen half-float pass.

## 5. Honesty flags

- **Neptune.** The SSS map is the contrast-boosted Voyager azure. Irwin et al. 2024 (MNRAS 527) found it a pale greenish blue close to Uranus.
- **Io.** USGS calls its mosaic "false color"; true colours are "similar but much more muted". Desaturate and say so.
- **Triton.** Orange, violet and UV shown as RGB, and `GlobalFill` invents the unseen north.
- **Do not use as the eye's view:** Mercury "EnhancedColor" and "MD3Color", Titan ISS (938 nm), Venus Magellan radar.
- **Grey mosaics × one measured colour** (Europa, Callisto, Ceres, Pluto luma): the README must say the colour is not mapped.
- **Baked sunlight.** Europa, Ganymede, Callisto and Ceres mosaics have shadows that will not move with the Sun. Do not add DEM relief on top of those.
- **SVS caveats.** The Moon kit is "optimized for aesthetics, not science"; Gaia colours were balanced "by eye". Milky Way brightness is measured, colour approximate.
- **Modelled, to label as such:** sub-texel grain, exposure, earthshine strength, the surge.
