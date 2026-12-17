# Data notice

`sky.json` is built by `scripts/build-sky.mjs` from two public catalogs.

## Stars: HYG Database v4.1

By David Nash (astronexus), https://github.com/astronexus/HYG-Database.
Licensed under the Creative Commons Attribution-ShareAlike 4.0 International
License (https://creativecommons.org/licenses/by-sa/4.0/). `sky.json` is
derived from it (filtered to magnitude 6.5, re-indexed, rounded), so
`sky.json` is shared under the same CC BY-SA 4.0 license. The rest of this
repository is MIT.

## Close-up maps

`public/textures/` is built by `scripts/textures.py` from these downloads,
resized and saved as WebP (the Moon's heights turned into slopes; Earth's
clouds, water and tilt each saved in grey). The `-phone.webp` files are
smaller copies of some of them, made by `scripts/phone-maps.py`.

- **Mercury, Venus, Earth, Mars, Jupiter, Saturn, Saturn's rings, Uranus, Neptune:**
  Solar System Scope, https://www.solarsystemscope.com/textures/ (`2k_mercury.jpg`,
  `4k_venus_atmosphere.jpg`, `8k_earth_daymap.jpg`, `8k_earth_nightmap.jpg`,
  `8k_earth_clouds.jpg`, `8k_earth_specular_map.tif` (where the water is),
  `8k_earth_normal_map.tif` (which way the ground leans), `8k_mars.jpg`,
  `8k_jupiter.jpg`, `8k_saturn.jpg`, `8k_saturn_ring_alpha.png`,
  `2k_uranus.jpg`, `2k_neptune.jpg`). Licensed under
  the Creative Commons Attribution 4.0 International License
  (https://creativecommons.org/licenses/by/4.0/). The maps are based on NASA
  spacecraft imagery; Solar System Scope notes that colours are slightly
  saturated and unmapped areas are filled in. The files here are resized.
- **Moon:** NASA Scientific Visualization Studio, CGI Moon Kit,
  https://svs.gsfc.nasa.gov/4720 (`lroc_color_poles_2k.tif`, colour from the
  Lunar Reconnaissance Orbiter Camera, and `lroc_color_poles_8k.tif`, whose
  brightness alone is kept; `ldem_16_uint.tif`, heights from LOLA, from which
  `scripts/textures.py` works out the slopes and the skyline in four
  directions). Public domain.
- **Mars heights:** NASA Mars Global Surveyor, MOLA Mission Experiment Gridded
  Data Record (`megt90n000eb.img`, 16 pixels a degree), PDS Geosciences Node,
  https://pds-geosciences.wustl.edu/missions/mgs/megdr.html. `scripts/textures.py`
  works out the slopes from it. Public domain.
- **Pluto:** NASA/Johns Hopkins APL/Southwest Research Institute, Pluto global
  colour map from New Horizons, https://science.nasa.gov/resource/pluto-global-color-map
  (`pluto_color_mapmosaic.jpg`). Public domain.
- **Charon:** NASA/Johns Hopkins APL/Southwest Research Institute, PIA19866,
  https://science.nasa.gov/photojournal/global-map-of-plutos-moon-charon/.
  Public domain.

## The Sun: NASA SDO

The Sun's Earth-facing side is the newest white-light picture from the
Helioseismic and Magnetic Imager (HMI) on NASA's Solar Dynamics Observatory,
`https://sdo.gsfc.nasa.gov/assets/img/latest/latest_4096_HMIIF.jpg` (2048 wide
on phones), fetched while the Sun's close-up is open, through the site's own
address (`vercel.json`). `public/textures/sun-photo.webp` is a stand-in for
when it will not load: one such picture's green channel, made by
`scripts/sun-photo.py`. Courtesy of NASA/SDO and the AIA, EVE, and HMI
science teams (https://sdo.gsfc.nasa.gov/data/rules.php). Not copyrighted.

## Milky Way

`public/textures/milkyway/` is built by `scripts/build-milkyway.mjs` from
`milkyway_2020_4k.exr`, NASA SVS Deep Star Maps 2020,
https://svs.gsfc.nasa.gov/4851: turned into six cube faces of 1024 pixels
and saved as WebP. Credit: NASA/Goddard Space Flight Center Scientific
Visualization Studio. Gaia DR2: ESA/Gaia/DPAC. NASA imagery is public domain.

## Earth close under the space station: NASA GIBS

Not in this repository: `src/scripts/station.js` fetches these as 512-pixel
tiles while the station's close-up is open, from
`https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/`.

- **By day:** `BlueMarble_NextGeneration`, Blue Marble (MODIS), NASA Earth
  Observatory. One cloud-free picture, 500 m a pixel.
- **By night:** `VIIRS_Black_Marble` for 2016, Black Marble (VIIRS, Suomi
  NPP), NASA Earth Observatory. 500 m a pixel.

We acknowledge the use of imagery provided by services from NASA's Global
Imagery Browse Services (GIBS), part of NASA's Earth Science Data and
Information System (ESDIS). NASA imagery is free to use
(https://www.earthdata.nasa.gov/engage/open-data-services-software-policies/data-use-guidance).

## The aurora under the space station: NOAA SWPC

Not in this repository: `src/scripts/aurora-worker.js` fetches
`https://services.swpc.noaa.gov/json/ovation_aurora_latest.json` while the
station's close-up is open, every five minutes at most. The OVATION aurora
forecast, NOAA Space Weather Prediction Center. Work of the US Government,
public domain.

## Moon, Mercury and Mars close in: NASA Solar System Treks

Not in this repository: `src/scripts/body-tiles.js` fetches these as 256-pixel
tiles while a close-up of the body is open, from `https://trek.nasa.gov/tiles/`.

- **Moon:** `LRO_WAC_Mosaic_Global_303ppd_v02`, Lunar Reconnaissance Orbiter
  Wide Angle Camera global mosaic, 100 m a pixel. NASA/GSFC/Arizona State University.
- **Mercury:** `Mercury_MESSENGER_MDIS_Basemap_BDR_Mosaic_Global_166m`, MESSENGER
  MDIS basemap. NASA/Johns Hopkins University Applied Physics Laboratory/Carnegie
  Institution of Washington.
- **Mars:** `Mars_Viking_MDIM21_ClrMosaic_global_232m`, Viking MDIM 2.1 colour
  mosaic. NASA/JPL/USGS.

Served by NASA's Solar System Treks, whose terms page we have not found. Only
the tiles' fine detail is drawn, over the maps above. NASA imagery is free to use.

## Constellation lines and labels: d3-celestial

By Olaf Frohn, https://github.com/ofrohn/d3-celestial (`data/constellations.json`,
`data/constellations.lines.json`). The line vertices were matched to HYG stars
and the label positions copied. Its license:

Copyright (c) 2015, Olaf Frohn
All rights reserved.

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.