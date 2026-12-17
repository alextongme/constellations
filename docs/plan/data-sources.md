# Research: data sources, licences and CORS (2026-12-15)

Real data that could feed the app, with its terms. Checked with live `curl` (Origin: https://example.org) unless marked UNVERIFIED. ACAO = the `Access-Control-Allow-Origin` header, which a browser needs before a page on another site may read the file. It is research, not a decision. The order of work is in [README.md](README.md).

## 1. HiPS all-sky surveys (A = `https://alasky.cds.unistra.fr`)

Tile path: `{base}/Norder{k}/Dir{floor(n/10000)*10000}/Npix{n}.{ext}`, 512 px tiles.

| HiPS | Base URL | Format, max order | `obs_copyright` | Licence fields | Catch |
|---|---|---|---|---|---|
| DSS2 colour | A/DSS/DSSColor | jpeg, 9 (~0.8"/px, ~281 GB) | "Digitized Sky Survey - STScI/NASA, Colored & Healpixed by CDS" | `hips_license` ODbL-1.0; source CC BY-NC-SA 4.0, "not in the public domain" (archive.stsci.edu/dss/copyright.html) | NC + SA |
| Mellinger | A/MellingerRGB | jpeg, 4 | "Copyright 2000-2017 Axel Mellinger. All rights reserved." | no `hips_license` | all rights reserved |
| 2MASS colour | A/2MASS/Color | jpeg, 9 | "University of Massachusetts & IPAC/Caltech" | ODbL-1.0 | |
| Pan-STARRS DR1 | A/Pan-STARRS/DR1/color-z-zg-g | jpeg, 11 | "PS1 Science Consortium" | ODbL-1.0 | partial sky |
| Gaia DR3 colour flux | A/ancillary/GaiaDR3/color-Rp-G-Bp-flux-map | jpeg, 7 | "ESA/Gaia mission/DPAC" | ODbL-1.0 | Gaia data licence is NC |
| DECaPS DR2 | A/DECaPS/DR2/CDS_P_DECaPS_DR2_color | png, 11 | "DECaM Plane Survey / NOIRLab" | ODbL-1.0 | partial sky |
| DESI Legacy DR10 | A/DESI-legacy-surveys/DR10/CDS_P_DESI-Legacy-Surveys_DR10_color | png, 11 | "DESI Imaging Legacy Surveys" | ODbL-1.0 | partial sky |
| Fermi colour | A/Fermi/Color | jpeg, 3 | "Distributed by SkyView/HEASARC - HEALPixed by CDS" | ODbL-1.0 | |
| Planck HFI colour | A/PLANCK/R2/HFI_Color_353_545_857 | jpeg, 3 (256 px) | "Planck Legacy Archive" | ODbL-1.0 | |
| AllWISE colour | A/AllWISE/RGB-W4-W2-W1 | jpeg, 8 | "IPAC/NASA" | ODbL-1.0 | |

- **CORS:** `ACAO: *` on alasky tiles and `properties` (DSS, Mellinger, Fermi, Planck, DECaPS tested). Also `*` on the DSS mirrors at irsa.ipac.caltech.edu, healpix.ias.u-psud.fr, casda.csiro.au and ESASky `https://cdn.skies.esac.esa.int/DSSColor/`.
- **Hot-linking terms:** UNVERIFIED. No CDS terms page was found.
- **Mirroring:** all are `hips_status = public master clonableOnce`. IVOA HiPS 1.0: "the copy is allowed, but only from the master site".
- **Public domain or CC BY HiPS:** none. Every CDS-built set checked is ODbL-1.0 with `hips_copyright` CNRS/Unistra, plus the source survey's rights.

## 2. NASA SVS Deep Star Maps 2020 (svs.gsfc.nasa.gov/4851)

| Item | Files (`https://svs.gsfc.nasa.gov/vis/a000000/a004800/a004851/<name>`) | Sizes |
|---|---|---|
| Star map | `starmap_2020_{4k,8k,16k,32k,64k}.exr` | 34.3 MB / 124.5 MB / 422.9 MB / 1.4 GB / 3.8 GB |
| Milky Way only | `milkyway_2020_{4k..64k}.exr` | 34.7 MB / 130.9 MB / 413.9 MB / 1.4 GB / 3.7 GB |
| Bright stars only | `hiptyc_2020_{4k..64k}.exr` | 20.3 / 48.2 / 68.0 / 132.1 / 236.5 MB |
| Constellation figures | `constellation_figures_{4k..64k}.tif` | 361 KB to 10.8 MB |
| Boundaries, grid | `constellation_bounds_*.tif`, `celestial_grid_{16k,32k,64k}.tif` | up to 16.9 MB |

- **Resolution:** 4k = 4096×2048, 64k = 65536×32768. Galactic versions use the `_gal` suffix.
- **Formats:** EXR only for the maps; the only JPGs are 1024×512 previews.
- **Credit:** "NASA/Goddard Space Flight Center Scientific Visualization Studio. Gaia DR2: ESA/Gaia/DPAC".
- **Terms:** no licence on the page; NASA media guidelines: "generally are not subject to copyright in the United States… NASA should be acknowledged".
- **CORS:** a fixed foreign origin, so it must be self-hosted and converted.
- **Catch:** built on Gaia DR2.

## 3. Star catalogues

| Source | URL | Rows | Licence | Catch |
|---|---|---|---|---|
| Gaia DR3 TAP | `https://gea.esac.esa.int/tap-server/tap/sync?REQUEST=doQuery&LANG=ADQL&FORMAT=csv&QUERY=…` | live counts: G<7 21,329; <8 62,723; <9 177,426; <10 482,106; <11 1,247,240; <12 3,087,821 | CC BY-NC 3.0 IGO (cosmos.esa.int/web/gaia-users/license) | no ACAO; bright-star incompleteness UNVERIFIED |
| AT-HYG v4.0 | codeberg.org/astronexus/athyg, `data/subsets/` | full >2.5 M; `athyg_40_reduced_m10.csv.gz` 332,178 (27.6 MB compressed; kept in Git LFS, so fetch `…/media/branch/main/data/subsets/…`: the `raw` address returns a 133-byte pointer; no ACAO); `…_m11.csv.gz` 875,292 | CC BY-SA 4.0 | V/VT magnitudes; includes Gaia DR3 data |
| HYG v4.4 | codeberg.org/astronexus/hyg | 119,614 | CC BY-SA 4.0 | the app's catalogue today is HYG v4.1 |
| Tycho-2, Hipparcos-2 | VizieR I/259, I/311 | UNVERIFIED | UNVERIFIED | |

## 4. Deep-sky photographs

| Source | Policy URL | Licence | Credit | Position metadata, CORS |
|---|---|---|---|---|
| ESO | eso.org/public/copyright/ | CC BY 4.0 | "ESO", or per image | `https://www.eso.org/public/images/<id>/api/json/` gives AVM `Spatial.*` fields, ACAO `*`; `cdn.eso.org` images ACAO `*` |
| NOIRLab | noirlab.edu/public/copyright/ | CC BY 4.0 | per image | same `/api/json/`; `noao-m31` returned ReferenceValue, Scale, Rotation, TAN |
| ESA/Webb | esawebb.org/copyright/ | CC BY 4.0 | per image, wording unaltered | feed `esawebb.org/images/d2d/` ACAO `*` |
| ESA/Hubble | esahubble.org/copyright/ | CC BY 4.0, from a search snippet only | "ESA/Hubble" | site returned 403; UNVERIFIED directly |
| NASA/STScI | stsci.edu/copyright | "may be freely used as in the public domain"; acknowledge NASA and STScI | NASA, STScI | third-party items may be copyrighted |
| WorldWide Telescope | worldwidetelescope.org | terms: "for your personal and non-commercial use. You may not… copy, distribute" | per image | positions for 1,008 places; tiles have no ACAO |

AVM is metadata inside the image record that says where on the sky the picture sits, its scale and its rotation, which is what placing it accurately needs.

## 5. NASA 3D models (github.com/nasa/NASA-3D-Resources, `3D Models/`)

All are glTF 2.0 `.glb` with Draco compression (needs three's DRACOLoader); the textured ones use WebP. Triangle counts are read from the glb headers, unique meshes only.

| Model | Size | Triangles |
|---|---|---|
| ISS (A) / (B) | 0.04 / 0.48 MB | 6.6k / 174k, untextured |
| ISS (D) IGOAL | 95.9 MB | 2.71 M |
| ISS (C) High Res | 24.8 MB `.7z` | contents not inspected |
| JWST (A) / (B) | 4.71 / 1.00 MB | 494k / 99k |
| Hubble (A) / (B) | 1.69 / 5.14 MB | 7.7k textured / 819k |
| Voyager (A) / (B) | 0.29 / 1.72 MB | 30k / 20k textured |
| Cassini-Huygens (A), Cassini Assembly | 1.66 / 2.39 MB | 26k textured / 454k |
| Juno (A) / (B) | 9.00 / 0.26 MB | 17k textured / 30k |
| Perseverance | 4.99 MB | 200k textured |
| New Horizons | STL print parts only | no glb |

- **Terms:** README says "These assets are free and without copyright"; no LICENSE file; NASA media guidelines apply. Credit NASA, or NASA/JPL-Caltech where authored.

## 6. Planetary tile services

**NASA GIBS (Earth):** `https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/{Layer}/default/{Time}/{TMS}/{z}/{row}/{col}.{jpeg|png}`. Static layers omit `{Time}`. Tiles are 512 px, `ACAO: *`.

| Layer | TMS, max zoom | Time range |
|---|---|---|
| `BlueMarble_NextGeneration`, `BlueMarble_ShadedRelief`, `BlueMarble_ShadedRelief_Bathymetry` | 500m, z7, jpeg | cloud-free; static. **Corrected 2026-12-15:** the layer has no Time dimension, and every date in the address returns the same bytes, so there are no months to pick from. Its own address has no date: `…/default/500m/{z}/{row}/{col}.jpeg` |
| `VIIRS_NOAA20_` / `VIIRS_NOAA21_CorrectedReflectance_TrueColor` | 250m, z8, jpeg | 2018-01-05 / 2023-02-10 to today. Today's date is blank early in the UTC day (tested at 00:29 UTC) |
| `MODIS_Aqua_…` / `MODIS_Terra_…` / `VIIRS_SNPP_…TrueColor` | 250m, z8 | from 2002-07-03 / 2000-02-24 / 2015-11-24 |
| `VIIRS_Black_Marble` | 500m, z7, png | yearly, 2012 to 2016 |
| `VIIRS_CityLights_2012` | 500m, z7, jpeg | static |
| `GOES-East_ABI_GeoColor`, `GOES-West_ABI_GeoColor` | 1km, z6, png | every 10 min, ~4-month window, ~1 h behind. **Tested 2026-12-15:** covers the Americas and the Pacific only; tiles over Germany and India are the same blank 1,108 bytes. Tiles are 136 to 500 KB each. It shows ground and cloud together |
| `{GOES-East,GOES-West}_ABI_Band13_Clean_Infrared`, `Himawari_AHI_Band13_Clean_Infrared` | 2km, z5, png | every 10 min. **Tested 2026-12-15:** between them they leave a gap from about 18° E to 54° E (blank tiles) |
| `MODIS_{Aqua,Terra}_Cloud_Fraction_{Day,Night}` | 2km, colour-mapped | daily |

- **Clouds:** there is no cloud-only alpha layer, and no Himawari GeoColor.
- **Terms:** NASA-led mission data are CC0 unless marked (earthdata.nasa.gov/engage/open-data-services-software-policies/data-use-guidance).
- **Credit:** "We acknowledge the use of imagery provided by services from NASA's Global Imagery Browse Services (GIBS), part of NASA's Earth Science Data and Information System (ESDIS)."
- **Tested by hand 2026-12-15:** `BlueMarble_NextGeneration/default/2004-08-01/500m/7/29/45.jpg` returns a 25 KB tile of Andros Island with `ACAO: *`; `2004-12-01` works too. `BlueMarble_NextGeneration` is the plain photograph; `ShadedRelief_Bathymetry` paints a drawn sea floor, which is not what the eye sees.

**NASA Solar System Treks:** `https://trek.nasa.gov/tiles/{Body}/EQ/{Layer}/1.0.0/default/default028mm/{z}/{row}/{col}.{ext}`. Equirectangular, 2×1 tiles at z0, 256 px, `ACAO: *` on every layer below.

| Body | Layer (ext) | Max z |
|---|---|---|
| Moon | `LRO_WAC_Mosaic_Global_303ppd_v02` (jpg) | 8 |
| Moon | `LRO_LOLA_ClrShade_Global_128ppd_v04` (png) / `…256ppd_v06` | 5 / 6 |
| Mars | `Mars_Viking_MDIM21_ClrMosaic_global_232m` (jpg) | 7 |
| Mars | `Mars_MGS_MOLA_ClrShade_merge_global_463m` (jpg) | 7 |
| Mars CTX | proxied to `https://astro.arcgis.com/arcgis/rest/services/OnMars/CTX/MapServer/tile/{z}/{row}/{col}` (512 px) | 11 |
| Mercury | `Mercury_MESSENGER_MDIS_Basemap_BDR_Mosaic_Global_166m`, `…EnhancedColor_Mosaic_Global_665m` (jpg) | 7 |
| Vesta | `Vesta_Dawn_HAMO_TrueClr_DLR_global_74ppd_IAU` (png) | 6 |
| Ceres | `Ceres_Dawn_FC_HAMO_ClrShade_DLR_Global_60ppd_Oct2016` (jpg, a colour hillshade) | 5 |
| Titan | `Titan_ISS_P19658_Mosaic_Global_4km` (png) | 3 |
| Europa | `Europa_Voyager_GalileoSSI_global_mosaic_500m` (png) | 5 |
| Ganymede, Callisto | `{Body}_Voyager_GalileoSSI_global_mosaic_1km` (png) | 5 |
| Enceladus | `Enceladus_Cassini_mosaic_global_110m` (jpg) | 5 |
| Venus | `Venus_Magellan_C3-MDIR_Global_Mosaic_2025m` (png) | 5 |

- **Real sharpness (tested 2026-12-15):** tiles stop at the max z shown (one level up returns 404). The Moon's z8 is 131,072 px round, enough for the layer's 100 m. Mars and Mercury at z7 are 65,536 px round: about 326 m and 234 m, not the 232 m and 166 m in the layer names.
- **Baked sunlight (seen 2026-12-15):** the Moon WAC, Mercury BDR and Mars Viking tiles are photographs with crater shadows in them, strongest away from the equator.
- **Server:** plain Apache, no `Cache-Control`, no CDN; `Last-Modified` 2018.
- **Terms:** Treks usage terms UNVERIFIED (no terms page found).
- **Non-NASA layers:** DLR, Kaguya and Chang'e-2 layers may carry their own rights.
- **Not found:** Io, Pluto and Charon layer names were guessed and returned 404.

## 7. Live data

| Source | URL | CORS | Terms / catch |
|---|---|---|---|
| NOAA SWPC OVATION (aurora) | `https://services.swpc.noaa.gov/json/ovation_aurora_latest.json` | `*` | 919 KB (152 KB gzipped on the wire), 1° grid `[Longitude, Latitude, Aurora]`, refreshed each minute; US weather service data is "in the public domain, unless specifically noted otherwise" |
| CelesTrak ISS orbit | `https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=TLE` | `*` | new data at most every 2 hours; over-polling gets blocked; data licence not stated |
| wheretheiss.at | `https://api.wheretheiss.at/v1/satellites/25544` | `*` | about 1 request a second; licence not stated |
| SSEC RealEarth global IR | `https://realearth.ssec.wisc.edu/tiles/globalir/{z}/{x}/{y}.png` | `*` | terms UNVERIFIED |
| GIBS geostationary | section 6 | `*` | CC0 |
| NASA SDO HMI white light (the Sun, in use since 2026-12-17) | `https://sdo.gsfc.nasa.gov/assets/img/latest/latest_{2048,4096}_HMIIF.jpg` (1.4 MB, 4.9 MB); dated copies under `https://sdo.gsfc.nasa.gov/assets/img/browse/YYYY/MM/DD/` | none, so the site fetches it through its own address (`vercel.json`) | not copyrighted; credit "Courtesy of NASA/SDO and the AIA, EVE, and HMI science teams" (sdo.gsfc.nasa.gov/data/rules.php). `Cache-Control: no-cache`, so the rewrite sets its own; `Last-Modified` is some 25 minutes after the picture. Limb darkening taken out; red is saturated on the quiet Sun, green carries the brightness |

## 8. Saturn's rings

| Source | URL | Content | Licence |
|---|---|---|---|
| Cassini RSS, CORSS_8001 | `https://pds-rings.seti.org/holdings/volumes/CORSS_8xxx/CORSS_8001/data/Rev007/Rev007E/Rev007E_RSS_2005_123_X43_E/RSS_2005_123_X43_E_TAU_10KM.TAB` (plus `.LBL`) | 5.2 MB, 28,888 rows, 72,770 to 144,987.5 km at 10 km, X band; 1 km version 52 MB | no licence text at the Rings node; PDS use policy UNVERIFIED; no ACAO, so preprocess offline |
| Cassini UVIS, COUVIS_8001 | `https://pds-rings.seti.org/holdings/volumes/COUVIS_8xxx/COUVIS_8001/data/UVIS_HSP_2005_139_126TAU_E_TAU10KM.TAB` | 859 KB; exists (size checked 2026-12-15), not downloaded | same |
| Measured ring colour profile | none found | | |

## Lists

**Safe to ship (public domain / CC0 / CC BY, CORS ok)**
- GIBS Blue Marble, Black Marble, daily true colour and GeoColor.
- Treks NASA-origin layers (LRO WAC, LOLA, Viking MDIM2.1, MOLA, MESSENGER, Galileo/Voyager, Cassini, Magellan), credited to NASA; their terms page is unverified.
- NASA 3D glb models, self-hosted.
- SWPC OVATION.
- ESO, NOIRLab and ESA/Webb images placed with AVM from `/api/json/`.
- STScI Hubble/Webb images.
- PDS ring profiles, preprocessed offline.
- CelesTrak orbit data, cached for at least 2 hours.

**Usable with a flag**
- SVS Deep Star Maps (Gaia DR2 inside; self-host).
- Gaia DR3 subsets (CC BY-NC 3.0 IGO).
- AT-HYG and HYG (CC BY-SA 4.0, the licence the app's star file already carries).
- CDS HiPS: 2MASS, AllWISE, Fermi, Planck, Pan-STARRS, DECaPS, DESI, Gaia flux (ODbL-1.0 plus survey credit; hot-link terms unverified).
- DSS2 colour (CC BY-NC-SA 4.0).
- ESA/Hubble (policy not read directly).
- DLR and Kaguya Treks layers, CTX via Esri, RealEarth, wheretheiss.at.

**Do not use**
- Mellinger (all rights reserved).
- WorldWide Telescope tile pyramids (no-copy terms; no CORS).
- ISS (D) glb as shipped (95.9 MB).
- SVS files hot-linked.
- Björn Jónsson's maps (his page asks that copies not be placed on websites).
